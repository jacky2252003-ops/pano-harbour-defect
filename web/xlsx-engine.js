/**
 * Zero-dependency Offline OOXML (.xlsx) Exporter & Importer
 * Generates genuine 2-sheet Excel (.xlsx) files (缺陷總表 + 統計摘要) completely offline,
 * and parses .xlsx files via browser DecompressionStream.
 */
(function () {
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function buildZip(files) {
    const enc = new TextEncoder();
    const entries = files.map(f => {
      const nameBytes = enc.encode(f.name);
      const dataBytes = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      return { nameBytes, dataBytes, crc: crc32(dataBytes) };
    });

    let localSize = 0;
    let centralSize = 0;
    for (const e of entries) {
      localSize += 30 + e.nameBytes.length + e.dataBytes.length;
      centralSize += 46 + e.nameBytes.length;
    }

    const total = localSize + centralSize + 22;
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    let offset = 0;

    for (const e of entries) {
      e.localOffset = offset;
      view.setUint32(offset, 0x04034b50, true);
      view.setUint16(offset + 4, 20, true);
      view.setUint16(offset + 6, 0x0800, true); // UTF-8 flag
      view.setUint16(offset + 8, 0, true);      // STORE (no compression)
      view.setUint16(offset + 10, 0, true);
      view.setUint16(offset + 12, 0x5921, true);
      view.setUint32(offset + 14, e.crc, true);
      view.setUint32(offset + 18, e.dataBytes.length, true);
      view.setUint32(offset + 22, e.dataBytes.length, true);
      view.setUint16(offset + 26, e.nameBytes.length, true);
      view.setUint16(offset + 28, 0, true);
      out.set(e.nameBytes, offset + 30);
      out.set(e.dataBytes, offset + 30 + e.nameBytes.length);
      offset += 30 + e.nameBytes.length + e.dataBytes.length;
    }

    const centralStart = offset;
    for (const e of entries) {
      view.setUint32(offset, 0x02014b50, true);
      view.setUint16(offset + 4, 20, true);
      view.setUint16(offset + 6, 20, true);
      view.setUint16(offset + 8, 0x0800, true);
      view.setUint16(offset + 10, 0, true);
      view.setUint16(offset + 12, 0, true);
      view.setUint16(offset + 14, 0x5921, true);
      view.setUint32(offset + 16, e.crc, true);
      view.setUint32(offset + 20, e.dataBytes.length, true);
      view.setUint32(offset + 24, e.dataBytes.length, true);
      view.setUint16(offset + 28, e.nameBytes.length, true);
      view.setUint16(offset + 30, 0, true);
      view.setUint16(offset + 32, 0, true);
      view.setUint16(offset + 34, 0, true);
      view.setUint16(offset + 36, 0, true);
      view.setUint32(offset + 38, 0, true);
      view.setUint32(offset + 42, e.localOffset, true);
      out.set(e.nameBytes, offset + 46);
      offset += 46 + e.nameBytes.length;
    }

    view.setUint32(offset, 0x06054b50, true);
    view.setUint16(offset + 4, 0, true);
    view.setUint16(offset + 6, 0, true);
    view.setUint16(offset + 8, entries.length, true);
    view.setUint16(offset + 10, entries.length, true);
    view.setUint32(offset + 12, offset - centralStart, true);
    view.setUint32(offset + 16, centralStart, true);
    view.setUint16(offset + 20, 0, true);

    return new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function escXml(val) {
    return String(val == null ? '' : val)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function colName(idx) {
    let s = '';
    let n = idx + 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function cellXml(rowIdx, colIdx, val, styleIdx, isNum) {
    const ref = colName(colIdx) + rowIdx;
    const sAttr = styleIdx != null ? ` s="${styleIdx}"` : '';
    if (isNum && val !== '' && val != null && !Number.isNaN(Number(val))) {
      return `<c r="${ref}"${sAttr}><v>${Number(val)}</v></c>`;
    }
    const text = escXml(val);
    if (!text) return `<c r="${ref}"${sAttr}/>`;
    return `<c r="${ref}" t="inlineStr"${sAttr}><is><t xml:space="preserve">${text}</t></is></c>`;
  }

  // Styles:
  // 0: default
  // 1: header dark navy fill, white bold
  // 2: body normal wrap bordered
  // 3: body center bordered
  // 4: status 已執修 (green)
  // 5: status 需重執 (red)
  // 6: status 需覆核 (amber)
  // 7: status 可接受 (grey-blue)
  // 8: status 待跟進 (light blue)
  // 9: title bold 14pt
  // 10: summary total bold shaded
  function buildStylesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="9">
    <font><sz val="10.5"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="10.5"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF065F46"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF991B1B"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF92400E"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF334155"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF1E40AF"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="13"/><color rgb="FF0F172A"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF3730A3"/><name val="Microsoft JhengHei"/></font>
  </fonts>
  <fills count="10">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDBEAFE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="12">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="8" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;
  }

  function statusStyle(status) {
    if (status === '已執修') return 4;
    if (status === '需重執' || status === '未通過驗收' || status === '物管未收貨') return 5;
    if (status === '待訂料/吊船') return 11;
    if (status === '需覆核') return 6;
    if (status === '可接受') return 7;
    return 8; // 待跟進
  }

  function exportDefectsToXlsx(defects, unitOrder) {
    const headers = [
      '序號', '單位', '驗樓日期', '驗收人員', '位置/房間',
      '物件/項目', '判頭/工種', '缺陷類型', '備註/詳情', '驗收狀態',
      '長週期訂料/吊船限制', '訂貨狀態', '訂貨日期', '預計到貨日期', '實際到貨日期', '供應商/判頭備註',
      '完成日期', '報告來源頁數', '聯合驗收紀錄/要求', '相片數', '最後更新時間'
    ];
    const widths = [8, 12, 13, 18, 18, 16, 16, 22, 32, 14, 28, 20, 13, 13, 13, 28, 13, 14, 34, 9, 19];

    let rowsXml = `<row r="1" ht="26" customHeight="1">` +
      headers.map((h, ci) => cellXml(1, ci, h, 1, false)).join('') +
      `</row>`;

    defects.forEach((d, idx) => {
      const r = idx + 2;
      const normStatus = d.status === '物管未收貨' ? '未通過驗收' : d.status;
      const stStyle = statusStyle(normStatus);
      const pCount = Array.isArray(d.photoIds) ? d.photoIds.length : 0;
      const ordStyle = d.orderStatus
        ? (/^(已到貨|已安裝)/.test(d.orderStatus) ? 4 : (/^待/.test(d.orderStatus) ? 6 : 8))
        : 3;
      rowsXml += `<row r="${r}">` +
        cellXml(r, 0, d.id, 3, true) +
        cellXml(r, 1, d.unit, 3, false) +
        cellXml(r, 2, d.date, 3, false) +
        cellXml(r, 3, d.inspector, 2, false) +
        cellXml(r, 4, d.room, 2, false) +
        cellXml(r, 5, d.item, 2, false) +
        cellXml(r, 6, d.trade || '', 3, false) +
        cellXml(r, 7, d.defect, 2, false) +
        cellXml(r, 8, d.remark, 2, false) +
        cellXml(r, 9, normStatus, stStyle, false) +
        cellXml(r, 10, d.longLead || '', d.longLead ? 11 : 2, false) +
        cellXml(r, 11, d.orderStatus || '', ordStyle, false) +
        cellXml(r, 12, d.orderDate || '', 3, false) +
        cellXml(r, 13, d.etaDate || '', 3, false) +
        cellXml(r, 14, d.actualDate || '', d.actualDate ? 4 : 3, false) +
        cellXml(r, 15, d.supplierNote || '', 2, false) +
        cellXml(r, 16, d.doneDate || '', 3, false) +
        cellXml(r, 17, d.page || '', 3, false) +
        cellXml(r, 18, d.siteNote || '', 2, false) +
        cellXml(r, 19, pCount, 3, true) +
        cellXml(r, 20, d.updatedAt || '', 3, false) +
        `</row>`;
    });

    const lastRow = Math.max(2, defects.length + 1);
    const colsXml = `<cols>` + widths.map((w, i) =>
      `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
    ).join('') + `</cols>`;

    const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
  <autoFilter ref="A1:U${lastRow}"/>
</worksheet>`;

    // Build Sheet 2: 統計摘要
    const statsByUnit = new Map();
    for (const u of unitOrder) {
      statsByUnit.set(u, { total: 0, pending: 0, review: 0, unpassed: 0, longLead: 0, rework: 0, done: 0, accept: 0, photos: 0 });
    }
    for (const d of defects) {
      if (!statsByUnit.has(d.unit)) {
        statsByUnit.set(d.unit, { total: 0, pending: 0, review: 0, unpassed: 0, longLead: 0, rework: 0, done: 0, accept: 0, photos: 0 });
      }
      const s = statsByUnit.get(d.unit);
      const normStatus = d.status === '物管未收貨' ? '未通過驗收' : d.status;
      s.total++;
      if (normStatus === '已執修') s.done++;
      else if (normStatus === '未通過驗收') s.unpassed++;
      else if (normStatus === '待訂料/吊船') s.longLead++;
      else if (normStatus === '需重執') s.rework++;
      else if (normStatus === '需覆核') s.review++;
      else if (normStatus === '可接受') s.accept++;
      else s.pending++;
      if (Array.isArray(d.photoIds)) s.photos += d.photoIds.length;
    }

    const sumHeaders = ['單位', '總項目數', '未通過驗收', '待訂料/吊船', '需重執', '待跟進', '待覆檢', '已執修', '可接受', '相片總數', '驗收完成率'];
    const sumWidths = [14, 12, 13, 14, 12, 12, 12, 12, 12, 12, 13];
    let s2Rows = `<row r="1" ht="28" customHeight="1">${cellXml(1, 0, '啟德澐璟 (Pano Harbour) — 單位交接驗收、長週期訂料及執修進度統計摘要', 9, false)}</row>`;
    s2Rows += `<row r="3" ht="25" customHeight="1">` + sumHeaders.map((h, ci) => cellXml(3, ci, h, 1, false)).join('') + `</row>`;

    let rIdx = 4;
    const grand = { total: 0, pending: 0, review: 0, unpassed: 0, longLead: 0, rework: 0, done: 0, accept: 0, photos: 0 };
    for (const [unit, st] of statsByUnit.entries()) {
      grand.total += st.total;
      grand.pending += st.pending;
      grand.review += st.review;
      grand.unpassed += st.unpassed;
      grand.longLead += st.longLead;
      grand.rework += st.rework;
      grand.done += st.done;
      grand.accept += st.accept;
      grand.photos += st.photos;
      const pct = st.total > 0 ? Math.round(((st.done + st.accept) / st.total) * 100) + '%' : '0%';
      s2Rows += `<row r="${rIdx}">` +
        cellXml(rIdx, 0, unit, 3, false) +
        cellXml(rIdx, 1, st.total, 3, true) +
        cellXml(rIdx, 2, st.unpassed, st.unpassed > 0 ? 5 : 3, true) +
        cellXml(rIdx, 3, st.longLead, st.longLead > 0 ? 11 : 3, true) +
        cellXml(rIdx, 4, st.rework, st.rework > 0 ? 5 : 3, true) +
        cellXml(rIdx, 5, st.pending, 3, true) +
        cellXml(rIdx, 6, st.review, 3, true) +
        cellXml(rIdx, 7, st.done, st.done > 0 ? 4 : 3, true) +
        cellXml(rIdx, 8, st.accept, 3, true) +
        cellXml(rIdx, 9, st.photos, 3, true) +
        cellXml(rIdx, 10, pct, 3, false) +
        `</row>`;
      rIdx++;
    }
    const grandPct = grand.total > 0 ? Math.round(((grand.done + grand.accept) / grand.total) * 100) + '%' : '0%';
    s2Rows += `<row r="${rIdx}" ht="24" customHeight="1">` +
      cellXml(rIdx, 0, '總計', 10, false) +
      cellXml(rIdx, 1, grand.total, 10, true) +
      cellXml(rIdx, 2, grand.unpassed, 10, true) +
      cellXml(rIdx, 3, grand.longLead, 10, true) +
      cellXml(rIdx, 4, grand.rework, 10, true) +
      cellXml(rIdx, 5, grand.pending, 10, true) +
      cellXml(rIdx, 6, grand.review, 10, true) +
      cellXml(rIdx, 7, grand.done, 10, true) +
      cellXml(rIdx, 8, grand.accept, 10, true) +
      cellXml(rIdx, 9, grand.photos, 10, true) +
      cellXml(rIdx, 10, grandPct, 10, false) +
      `</row>`;

    const s2Cols = `<cols>` + sumWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + `</cols>`;
    const sheet2Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${s2Cols}
  <sheetData>${s2Rows}</sheetData>
</worksheet>`;

    const files = [
      {
        name: '[Content_Types].xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
      },
      {
        name: '_rels/.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
      },
      {
        name: 'xl/workbook.xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="缺陷總表" sheetId="1" r:id="rId1"/>
    <sheet name="統計摘要" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
      },
      { name: 'xl/styles.xml', data: buildStylesXml() },
      { name: 'xl/worksheets/sheet1.xml', data: sheet1Xml },
      { name: 'xl/worksheets/sheet2.xml', data: sheet2Xml }
    ];

    return buildZip(files);
  }

  // Parse .xlsx file directly in browser using DecompressionStream
  async function parseXlsxFile(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    const dec = new TextDecoder('utf-8');

    // Locate End of Central Directory (EOCD)
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('無效的 Excel (.xlsx) 檔案');

    const totalEntries = view.getUint16(eocd + 10, true);
    let cdPtr = view.getUint32(eocd + 16, true);
    const entries = new Map();

    for (let i = 0; i < totalEntries; i++) {
      if (view.getUint32(cdPtr, true) !== 0x02014b50) break;
      const method = view.getUint16(cdPtr + 10, true);
      const compSize = view.getUint32(cdPtr + 20, true);
      const nameLen = view.getUint16(cdPtr + 28, true);
      const extraLen = view.getUint16(cdPtr + 30, true);
      const commentLen = view.getUint16(cdPtr + 32, true);
      const localOff = view.getUint32(cdPtr + 42, true);
      const name = dec.decode(bytes.subarray(cdPtr + 46, cdPtr + 46 + nameLen));
      entries.set(name, { method, compSize, localOff });
      cdPtr += 46 + nameLen + extraLen + commentLen;
    }

    async function readEntryText(name) {
      const e = entries.get(name);
      if (!e) return null;
      const lNameLen = view.getUint16(e.localOff + 26, true);
      const lExtraLen = view.getUint16(e.localOff + 28, true);
      const start = e.localOff + 30 + lNameLen + lExtraLen;
      const raw = bytes.subarray(start, start + e.compSize);
      if (e.method === 0) return dec.decode(raw);
      if (e.method === 8) {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(raw);
        writer.close();
        const buf = await new Response(ds.readable).arrayBuffer();
        return dec.decode(buf);
      }
      throw new Error('不支援的壓縮格式');
    }

    const ssText = await readEntryText('xl/sharedStrings.xml');
    const shared = [];
    if (ssText) {
      const doc = new DOMParser().parseFromString(ssText, 'application/xml');
      const sis = doc.getElementsByTagName('si');
      for (let i = 0; i < sis.length; i++) {
        const ts = sis[i].getElementsByTagName('t');
        let s = '';
        for (let j = 0; j < ts.length; j++) s += ts[j].textContent || '';
        shared.push(s);
      }
    }

    const shText = await readEntryText('xl/worksheets/sheet1.xml');
    if (!shText) throw new Error('找不到工作表 sheet1.xml');
    const shDoc = new DOMParser().parseFromString(shText, 'application/xml');
    const rowNodes = shDoc.getElementsByTagName('row');
    const parsed = [];

    for (let i = 1; i < rowNodes.length; i++) {
      const cells = rowNodes[i].getElementsByTagName('c');
      const map = {};
      for (let j = 0; j < cells.length; j++) {
        const c = cells[j];
        const ref = (c.getAttribute('r') || '').replace(/\d+/g, '');
        const t = c.getAttribute('t');
        let val = '';
        if (t === 's') {
          const vNode = c.getElementsByTagName('v')[0];
          if (vNode) val = shared[parseInt(vNode.textContent, 10)] || '';
        } else if (t === 'inlineStr') {
          const tNodes = c.getElementsByTagName('t');
          for (let k = 0; k < tNodes.length; k++) val += tNodes[k].textContent || '';
        } else {
          const vNode = c.getElementsByTagName('v')[0];
          if (vNode) val = vNode.textContent || '';
        }
        map[ref] = val.trim();
      }
      if (!map.B && !map.F) continue;
      // Support 21-column (with 訂貨狀態..供應商備註 at L..P), 16-column (with 長週期訂料/吊船限制 at K), 15-column, and original 11-column v6/v7 formats
      const hdrText = (rowNodes[0] && rowNodes[0].textContent) ? rowNodes[0].textContent : '';
      const hasTradeCol = hdrText.includes('判頭');
      const hasLongLeadCol = hdrText.includes('長週期') || hdrText.includes('吊船');
      const hasOrderCols = hdrText.includes('訂貨狀態') || hdrText.includes('預計到貨');
      if (hasTradeCol && hasLongLeadCol && hasOrderCols) {
        parsed.push({
          id: parseInt(map.A, 10) || i,
          unit: map.B || '',
          date: map.C || '',
          inspector: map.D || '',
          room: map.E || '',
          item: map.F || '',
          trade: map.G || '',
          defect: map.H || '',
          remark: map.I || '',
          status: map.J === '物管未收貨' ? '未通過驗收' : (map.J || '待跟進'),
          longLead: map.K || '',
          orderStatus: map.L || '',
          orderDate: map.M || '',
          etaDate: map.N || '',
          actualDate: map.O || '',
          supplierNote: map.P || '',
          doneDate: map.Q || '',
          page: map.R || '',
          siteNote: map.S || '',
          updatedAt: map.U || ''
        });
      } else if (hasTradeCol && hasLongLeadCol) {
        parsed.push({
          id: parseInt(map.A, 10) || i,
          unit: map.B || '',
          date: map.C || '',
          inspector: map.D || '',
          room: map.E || '',
          item: map.F || '',
          trade: map.G || '',
          defect: map.H || '',
          remark: map.I || '',
          status: map.J === '物管未收貨' ? '未通過驗收' : (map.J || '待跟進'),
          longLead: map.K || '',
          doneDate: map.L || '',
          page: map.M || '',
          siteNote: map.N || '',
          updatedAt: map.P || ''
        });
      } else if (hasTradeCol) {
        parsed.push({
          id: parseInt(map.A, 10) || i,
          unit: map.B || '',
          date: map.C || '',
          inspector: map.D || '',
          room: map.E || '',
          item: map.F || '',
          trade: map.G || '',
          defect: map.H || '',
          remark: map.I || '',
          status: map.J === '物管未收貨' ? '未通過驗收' : (map.J || '待跟進'),
          longLead: '',
          doneDate: map.K || '',
          page: map.L || '',
          siteNote: map.M || '',
          updatedAt: map.O || ''
        });
      } else {
        parsed.push({
          id: parseInt(map.A, 10) || i,
          unit: map.B || '',
          date: map.C || '',
          inspector: map.D || '',
          room: map.E || '',
          item: map.F || '',
          defect: map.G || '',
          remark: map.H || '',
          status: map.I || '待跟進',
          doneDate: map.J || '',
          page: map.K || '',
          siteNote: map.L || '',
          updatedAt: map.M || ''
        });
      }
    }
    return parsed;
  }

  window.XlsxEngine = {
    exportDefectsToXlsx,
    parseXlsxFile
  };
})();
