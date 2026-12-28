/**
 * Zero-dependency Offline Microsoft Word (.docx) Site Memo Generator & Project Photo ZIP Engine
 * Produces native OOXML .docx documents with embedded annotated site photos, formatted A4 tables,
 * subcontractor headers, and sign-off blocks, plus multi-trade .zip bundles & full photo backups.
 */
(function () {
  'use strict';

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

  function buildZipBytes(files) {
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
      view.setUint16(offset + 6, 0x0800, true);
      view.setUint16(offset + 8, 0, true);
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

    return out;
  }

  async function readZipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    const dec = new TextDecoder('utf-8');

    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('無效的 ZIP 壓縮檔');

    const totalEntries = view.getUint16(eocd + 10, true);
    let cdPtr = view.getUint32(eocd + 16, true);
    const result = new Map();

    for (let i = 0; i < totalEntries; i++) {
      if (view.getUint32(cdPtr, true) !== 0x02014b50) break;
      const method = view.getUint16(cdPtr + 10, true);
      const compSize = view.getUint32(cdPtr + 20, true);
      const nameLen = view.getUint16(cdPtr + 28, true);
      const extraLen = view.getUint16(cdPtr + 30, true);
      const commentLen = view.getUint16(cdPtr + 32, true);
      const localOff = view.getUint32(cdPtr + 42, true);
      const name = dec.decode(bytes.subarray(cdPtr + 46, cdPtr + 46 + nameLen));

      const lNameLen = view.getUint16(localOff + 26, true);
      const lExtraLen = view.getUint16(localOff + 28, true);
      const start = localOff + 30 + lNameLen + lExtraLen;
      const raw = bytes.subarray(start, start + compSize);

      let dataBytes;
      if (method === 0) {
        dataBytes = raw;
      } else if (method === 8) {
        const ds = new DecompressionStream('deflate-raw');
        const buf = await new Response(new Blob([raw]).stream().pipeThrough(ds)).arrayBuffer();
        dataBytes = new Uint8Array(buf);
      } else {
        throw new Error('不支援的 ZIP 壓縮算法');
      }
      result.set(name, dataBytes);
      cdPtr += 46 + nameLen + extraLen + commentLen;
    }
    return result;
  }

  function escXml(val) {
    return String(val == null ? '' : val)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function dataUrlToBytes(dataUrl) {
    const str = String(dataUrl || '');
    const idx = str.indexOf(',');
    if (idx < 0) {
      return { bytes: new Uint8Array(0), ext: 'jpg' };
    }
    const meta = str.slice(0, idx);
    const b64 = str.slice(idx + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ext = meta.includes('image/png') ? 'png' : 'jpg';
    return { bytes, ext };
  }

  function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  // Word XML paragraph helper
  function wPara(runsXml, opts = {}) {
    const align = opts.align ? `<w:jc w:val="${opts.align}"/>` : '';
    const before = opts.before != null ? opts.before : 40;
    const after = opts.after != null ? opts.after : 40;
    const spacing = `<w:spacing w:before="${before}" w:after="${after}" w:line="276" w:lineRule="auto"/>`;
    return `<w:p><w:pPr>${spacing}${align}</w:pPr>${runsXml}</w:p>`;
  }

  function wRun(text, opts = {}) {
    const sz = (opts.pt || 10) * 2;
    const bold = opts.bold ? '<w:b/><w:bCs/>' : '';
    const color = opts.color ? `<w:color w:val="${opts.color}"/>` : '';
    const lines = String(text == null ? '' : text).split(/\r?\n/);
    const inner = lines.map((ln, idx) =>
      (idx > 0 ? '<w:br/>' : '') + `<w:t xml:space="preserve">${escXml(ln)}</w:t>`
    ).join('');
    return `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft JhengHei" w:cs="Calibri"/>${bold}${color}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr>${inner}</w:r>`;
  }

  function wDrawingInline(rId, docPrId, fileName, widthPx, heightPx, maxWidthCm) {
    // 1 cm = 360000 EMUs
    const maxCx = Math.round((maxWidthCm || 6.3) * 360000);
    const maxCy = Math.round(6.0 * 360000);
    const w = Number(widthPx) || 800;
    const h = Number(heightPx) || 600;
    let cx = maxCx;
    let cy = Math.round(maxCx * (h / w));
    if (cy > maxCy) {
      cy = maxCy;
      cx = Math.round(maxCy * (w / h));
    }
    return `<w:r><w:drawing><wp:inline distT="0" distB="45720" distL="0" distR="0">
      <wp:extent cx="${cx}" cy="${cy}"/>
      <wp:effectExtent l="0" t="0" r="0" b="0"/>
      <wp:docPr id="${docPrId}" name="Picture ${docPrId}"/>
      <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
      <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
          <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:nvPicPr>
              <pic:cNvPr id="${docPrId}" name="${escXml(fileName)}"/>
              <pic:cNvPicPr/>
            </pic:nvPicPr>
            <pic:blipFill>
              <a:blip r:embed="${rId}"/>
              <a:stretch><a:fillRect/></a:stretch>
            </pic:blipFill>
            <pic:spPr>
              <a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
              <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
            </pic:spPr>
          </pic:pic>
        </a:graphicData>
      </a:graphic>
    </wp:inline></w:drawing></w:r>`;
  }

  function wCell(widthDxa, contentParasXml, opts = {}) {
    const shd = opts.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.fill}"/>` : '';
    const vAlign = `<w:vAlign w:val="${opts.vAlign || 'top'}"/>`;
    const span = opts.gridSpan ? `<w:gridSpan w:val="${opts.gridSpan}"/>` : '';
    return `<w:tc><w:tcPr><w:tcW w:w="${widthDxa}" w:type="dxa"/>${span}${shd}${vAlign}</w:tcPr>${contentParasXml}</w:tc>`;
  }

  /**
   * Build a native Word (.docx) Uint8Array for a Site Memo
   * @param {Object} options
   *   - projectTitle: string
   *   - memoRef: string
   *   - toName: string (Subcontractor / Trade)
   *   - fromName: string
   *   - issueDate: string
   *   - dueDate: string
   *   - introNote: string
   *   - items: Array of defect records
   *   - photosByDefectId: Map<number, Array<{ id, dataUrl, caption, width, height }>>
   */
  function buildSiteMemoDocxBytes(options) {
    const mediaFiles = [];
    const relEntries = [
      `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
    ];
    let imgCounter = 0;

    const unitsInvolved = Array.from(new Set(options.items.map(d => d.unit).filter(Boolean))).join(', ') || '—';

    // Header Info Table (Total width = 10206 dxa)
    const tblBordersXml = `<w:tblBorders>
      <w:top w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:left w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:right w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>
      <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
    </w:tblBorders>`;

    const cellMarXml = `<w:tblCellMar>
      <w:top w:w="90" w:type="dxa"/>
      <w:left w:w="120" w:type="dxa"/>
      <w:bottom w:w="90" w:type="dxa"/>
      <w:right w:w="120" w:type="dxa"/>
    </w:tblCellMar>`;

    const metaTableXml = `<w:tbl>
      <w:tblPr>
        <w:tblW w:w="10206" w:type="dxa"/>
        ${tblBordersXml}
        <w:tblLayout w:type="fixed"/>
        ${cellMarXml}
      </w:tblPr>
      <w:tblGrid>
        <w:gridCol w:w="1700"/><w:gridCol w:w="3606"/><w:gridCol w:w="1700"/><w:gridCol w:w="3200"/>
      </w:tblGrid>
      <w:tr>
        ${wCell(1700, wPara(wRun('致 To (判頭/工種)：', { bold: true, pt: 10 })), { fill: 'F1F5F9', vAlign: 'center' })}
        ${wCell(3606, wPara(wRun(options.toName || '相關負責判頭', { bold: true, pt: 10.5, color: '1E3A8A' })), { vAlign: 'center' })}
        ${wCell(1700, wPara(wRun('檔案編號 Ref No.：', { bold: true, pt: 10 })), { fill: 'F1F5F9', vAlign: 'center' })}
        ${wCell(3200, wPara(wRun(options.memoRef || '—', { bold: true, pt: 10 })), { vAlign: 'center' })}
      </w:tr>
      <w:tr>
        ${wCell(1700, wPara(wRun('由 From：', { bold: true, pt: 10 })), { fill: 'F1F5F9', vAlign: 'center' })}
        ${wCell(3606, wPara(wRun(options.fromName || '項目執修組', { pt: 10 })), { vAlign: 'center' })}
        ${wCell(1700, wPara(wRun('發出日期 Date：', { bold: true, pt: 10 })), { fill: 'F1F5F9', vAlign: 'center' })}
        ${wCell(3200, wPara(wRun(options.issueDate || '', { pt: 10 })), { vAlign: 'center' })}
      </w:tr>
      <w:tr>
        ${wCell(1700, wPara(wRun('涉及單位 Unit(s)：', { bold: true, pt: 10 })), { fill: 'F1F5F9', vAlign: 'center' })}
        ${wCell(3606, wPara(wRun(`${unitsInvolved}（共 ${options.items.length} 項）`, { bold: true, pt: 10 })), { vAlign: 'center' })}
        ${wCell(1700, wPara(wRun('限期完成 Due Date：', { bold: true, pt: 10 })), { fill: 'F1F5F9', vAlign: 'center' })}
        ${wCell(3200, wPara(wRun(options.dueDate || '請盡快完成並通知覆檢', { bold: true, pt: 10, color: 'B91C1C' })), { vAlign: 'center' })}
      </w:tr>
    </w:tbl>`;

    // Main Defect Items Table (Cols: 800 + 1800 + 3606 + 4000 = 10206 dxa)
    let itemRowsXml = `<w:tr>
      <w:trPr><w:tblHeader/></w:trPr>
      ${wCell(800, wPara(wRun('項次', { bold: true, pt: 10, color: 'FFFFFF' }), { align: 'center' }), { fill: '1E293B', vAlign: 'center' })}
      ${wCell(1800, wPara(wRun('單位 / 位置', { bold: true, pt: 10, color: 'FFFFFF' }), { align: 'center' }), { fill: '1E293B', vAlign: 'center' })}
      ${wCell(3606, wPara(wRun('物件、缺陷詳情及現場要求', { bold: true, pt: 10, color: 'FFFFFF' })), { fill: '1E293B', vAlign: 'center' })}
      ${wCell(4000, wPara(wRun('現場紀錄相片（紅圈／箭嘴標示處）', { bold: true, pt: 10, color: 'FFFFFF' }), { align: 'center' }), { fill: '1E293B', vAlign: 'center' })}
    </w:tr>`;

    options.items.forEach((d, idx) => {
      const photos = (options.photosByDefectId && options.photosByDefectId.get(d.id)) || [];

      const col1Xml =
        wPara(wRun(`${idx + 1}`, { bold: true, pt: 10.5 }), { align: 'center', before: 20, after: 20 }) +
        wPara(wRun(`(#${d.id})`, { pt: 8.5, color: '64748B' }), { align: 'center', before: 0, after: 20 });

      const col2Xml =
        wPara(wRun(d.unit || '—', { bold: true, pt: 10.5, color: '1E3A8A' }), { before: 20, after: 20 }) +
        wPara(wRun(d.room || '—', { bold: true, pt: 10 }), { before: 10, after: 20 }) +
        (d.trade ? wPara(wRun(`[${d.trade}]`, { pt: 8.5, color: '475569' }), { before: 10, after: 20 }) : '');

      const formalStatus = d.status === '待訂料/吊船'
        ? '待長週期物料／外牆吊船排期'
        : (d.status === '物管未收貨' ? '未通過驗收' : d.status);
      const statusColor = (formalStatus === '未通過驗收' || formalStatus === '需重執')
        ? 'B91C1C'
        : (d.status === '待訂料/吊船' ? '3730A3' : '334155');

      let detailParas =
        wPara(wRun(`物件：${d.item || '—'}`, { bold: true, pt: 10.5 }), { before: 20, after: 30 }) +
        wPara(wRun('缺陷：', { bold: true, pt: 9.5 }) + wRun(d.defect || '—', { bold: true, pt: 9.5, color: 'B91C1C' }), { before: 10, after: 30 }) +
        wPara(wRun(`驗收狀態：${formalStatus}`, { bold: true, pt: 9.5, color: statusColor }), { before: 10, after: 30 });

      if (d.longLead) {
        detailParas += wPara(
          wRun('專項類別／施工限制：', { bold: true, pt: 9.5, color: '3730A3' }) +
          wRun(d.longLead, { bold: true, pt: 9.5, color: '3730A3' }),
          { before: 15, after: 25 }
        );
      }

      const procParts = [];
      if (d.orderStatus) procParts.push(`訂貨狀態：${d.orderStatus}`);
      if (d.orderDate) procParts.push(`訂貨日：${d.orderDate}`);
      if (d.etaDate) procParts.push(`預計到貨：${d.etaDate}`);
      if (d.actualDate) procParts.push(`實際到貨：${d.actualDate}`);
      if (procParts.length > 0) {
        detailParas += wPara(
          wRun('訂貨及到貨進度：', { bold: true, pt: 9, color: '1E3A8A' }) +
          wRun(procParts.join(' ｜ '), { pt: 9, color: '1E3A8A' }),
          { before: 10, after: 25 }
        );
      }

      if (d.supplierNote) {
        detailParas += wPara(
          wRun('供應商／判頭備註：', { bold: true, pt: 9, color: '334155' }) +
          wRun(d.supplierNote, { pt: 9, color: '334155' }),
          { before: 10, after: 25 }
        );
      }

      if (d.siteNote) {
        detailParas += wPara(
          wRun('驗收紀錄／執修要求：', { bold: true, pt: 9.5, color: '0F172A' }) +
          wRun(d.siteNote, { pt: 9.5, color: '0F172A' }),
          { before: 20, after: 30 }
        );
      }
      if (d.remark) {
        detailParas += wPara(
          wRun(`原報告備註：${d.remark}`, { pt: 8.5, color: '64748B' }),
          { before: 10, after: 20 }
        );
      }

      let photoParas = '';
      if (!photos.length) {
        photoParas = wPara(wRun('（無附加相片）', { pt: 9, color: '94A3B8' }), { align: 'center', before: 120, after: 120 });
      } else {
        for (const p of photos) {
          imgCounter++;
          const { bytes, ext } = dataUrlToBytes(p.dataUrl);
          const fileName = `image${imgCounter}.${ext}`;
          const rId = `rIdImg${imgCounter}`;
          mediaFiles.push({ name: `word/media/${fileName}`, data: bytes });
          relEntries.push(
            `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fileName}"/>`
          );
          const maxCm = photos.length > 1 ? 5.6 : 6.4;
          photoParas += wPara(
            wDrawingInline(rId, imgCounter, fileName, p.width, p.height, maxCm),
            { align: 'center', before: 30, after: p.caption ? 10 : 30 }
          );
          if (p.caption) {
            photoParas += wPara(wRun(p.caption, { pt: 8.5, color: '475569' }), { align: 'center', before: 0, after: 40 });
          }
        }
      }

      itemRowsXml += `<w:tr>
        <w:trPr><w:cantSplit/></w:trPr>
        ${wCell(800, col1Xml)}
        ${wCell(1800, col2Xml)}
        ${wCell(3606, detailParas)}
        ${wCell(4000, photoParas)}
      </w:tr>`;
    });

    const defectsTableXml = `<w:tbl>
      <w:tblPr>
        <w:tblW w:w="10206" w:type="dxa"/>
        ${tblBordersXml}
        <w:tblLayout w:type="fixed"/>
        ${cellMarXml}
      </w:tblPr>
      <w:tblGrid>
        <w:gridCol w:w="800"/><w:gridCol w:w="1800"/><w:gridCol w:w="3606"/><w:gridCol w:w="4000"/>
      </w:tblGrid>
      ${itemRowsXml}
    </w:tbl>`;

    // Sign-off table
    const signOffTableXml = `<w:tbl>
      <w:tblPr>
        <w:tblW w:w="10206" w:type="dxa"/>
        ${tblBordersXml}
        <w:tblLayout w:type="fixed"/>
        ${cellMarXml}
      </w:tblPr>
      <w:tblGrid>
        <w:gridCol w:w="3402"/><w:gridCol w:w="3402"/><w:gridCol w:w="3402"/>
      </w:tblGrid>
      <w:tr>
        ${wCell(3402,
          wPara(wRun('發出代表 Issued By：', { bold: true, pt: 9.5 })) +
          wPara(wRun('\n\n_________________________', { pt: 9.5 })) +
          wPara(wRun('姓名 / 日期：' + (options.fromName || '') + '  ' + (options.issueDate || ''), { pt: 8.5, color: '475569' }))
        )}
        ${wCell(3402,
          wPara(wRun('判頭簽收 Received By：', { bold: true, pt: 9.5 })) +
          wPara(wRun('\n\n_________________________', { pt: 9.5 })) +
          wPara(wRun('簽署及公司印鑑 / 日期：', { pt: 8.5, color: '475569' }))
        )}
        ${wCell(3402,
          wPara(wRun('完成覆檢 Verified By：', { bold: true, pt: 9.5 })) +
          wPara(wRun('\n\n_________________________', { pt: 9.5 })) +
          wPara(wRun('覆檢確認驗收日期：', { pt: 8.5, color: '475569' }))
        )}
      </w:tr>
    </w:tbl>`;

    const introText = options.introNote ||
      '茲通知貴司，經現場聯合驗收檢查後，下列項目仍未達交接驗收標準或尚待執修跟進。請貴司按以下清單、工程要求及現場相片標示位置盡快安排技術人員進場執修，並於完成後通知本組安排覆檢：';

    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    ${wPara(wRun('SITE MEMO / 現場驗收及執修工程通知單', { bold: true, pt: 16, color: '0F172A' }), { align: 'center', before: 0, after: 40 })}
    ${wPara(wRun(options.projectTitle || '項目 Project：啟德 澐璟 (Pano Harbour) — 單位交接驗收及執修工程通知', { bold: true, pt: 11, color: '334155' }), { align: 'center', before: 0, after: 140 })}
    ${metaTableXml}
    ${wPara(wRun(introText, { pt: 10 }), { before: 140, after: 120 })}
    ${defectsTableXml}
    ${wPara(wRun('執修完成簽認紀錄 Sign-off & Verification：', { bold: true, pt: 10 }), { before: 200, after: 80 })}
    ${signOffTableXml}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="450" w:footer="450" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft JhengHei" w:cs="Calibri"/>
        <w:sz w:val="20"/>
        <w:szCs w:val="20"/>
        <w:lang w:val="en-US" w:eastAsia="zh-HK" w:bidi="ar-SA"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
</w:styles>`;

    const zipFiles = [
      {
        name: '[Content_Types].xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
      },
      {
        name: '_rels/.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
      },
      {
        name: 'word/_rels/document.xml.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${relEntries.join('\n  ')}
</Relationships>`
      },
      { name: 'word/styles.xml', data: stylesXml },
      { name: 'word/document.xml', data: documentXml },
      ...mediaFiles
    ];

    return buildZipBytes(zipFiles);
  }

  function createDocxBlob(options) {
    const bytes = buildSiteMemoDocxBytes(options);
    return new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    });
  }

  function createMultiFileZipBlob(namedFiles) {
    const bytes = buildZipBytes(namedFiles);
    return new Blob([bytes], { type: 'application/zip' });
  }

  window.DocxEngine = {
    buildSiteMemoDocxBytes,
    createDocxBlob,
    createMultiFileZipBlob,
    readZipEntries,
    dataUrlToBytes,
    bytesToBase64
  };
})();
