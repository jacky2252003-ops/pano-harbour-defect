(function () {
  'use strict';

  const STORAGE_KEY = 'pano_harbour_defects_v6_data';
  const SETTINGS_KEY = 'pano_harbour_defects_v6_settings';
  const UNLOCK_KEY = 'pano_harbour_defects_v6_unlocked';
  const DB_NAME = 'PanoHarbourDefectDB';
  const DB_VERSION = 2;
  const STORE_STATE = 'appState';
  const STORE_PHOTOS = 'photos';

  const DATA_SCHEMA_VERSION = 10;

  const TRADES = [
    '油漆',
    '泥水/石材',
    '木門',
    '木地板',
    '廚櫃',
    '木器/門櫃',
    '幕牆',
    '鋁窗/玻璃/金屬',
    '五金/門鎖',
    '五金/浴室五金',
    '機電/水喉/潔具',
    '機電/照明',
    '機電/空調',
    '機電/消防',
    '機電/家電',
    '清潔',
    '其他/待定'
  ];

  const COMMON_ITEMS = [
    '牆身', '天花', '鋁片天花', '油漆天花', '地磚', '木地板', '地腳線',
    '木門', '門框', '門飾面', '門手柄', '門鎖', '廚櫃', '鏡櫃', '浴室櫃',
    '幕牆玻璃', '窗', '鋁框', '欄杆', '座廁', '牆磚', '洗手盤龍頭', '毛巾架',
    '檯面石', '窗台石', '燈/燈制', '冷氣', '消防花灑頭'
  ];

  const COMMON_DEFECTS = [
    '污', '花', '崩', '裂', '色差', '收口欠妥', '不平',
    '不順', '失靈', '漏水', '爛', '氣泡', '扭影', '其他'
  ];

  const URGENT_DEFECT_KEYWORDS = ['漏水', '失靈', '裂', '爛'];

  const LONG_LEAD_CATEGORIES = [
    '外牆幕牆玻璃組件訂製更換',
    '強化／夾層安全玻璃訂製更換',
    '建築玻璃構件訂製更換',
    '鏡面／鏡櫃玻璃訂製更換',
    '受外牆吊船 (BMU) 高空作業排期限制',
    '衛浴潔具及配件訂購更換',
    '嵌入式家電／機電設備訂購更換',
    '木門扇／門框構件訂製更換',
    '木器／櫃體構件訂製更換',
    '建築小五金／門鎖配件訂購更換',
    '石材／飾面專項物料訂購更換'
  ];

  const ORDER_STATUS_OPTIONS = [
    '',
    '待報價／待批核',
    '待落單訂購',
    '已落單／生產中',
    '船運／物流運輸中',
    '已到貨（待安排安裝）',
    '已到貨（待吊船排期）',
    '已安裝（待覆檢）'
  ];

  const QUICK_PHRASES = [
    '未達交接驗收標準',
    '飾面刮花須執修',
    '收口手工欠妥須重執',
    '明顯色差須處理',
    '待長週期訂製物料到場更換',
    '受外牆吊船(BMU)高空作業排期影響',
    '待細清後安排覆檢',
    '已完成執修並通過驗收'
  ];

  function normalizeStatus(st) {
    const s = String(st || '待跟進').trim();
    if (s === '物管未收貨') return '未通過驗收';
    return s || '待跟進';
  }

  function isBmuCategory(tag) {
    return /吊船|BMU/i.test(String(tag || ''));
  }

  function parseLongLeadTags(str) {
    return String(str || '')
      .split(/[、,，]/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  function getAllLongLeadCategories(extraTags) {
    const set = new Set(LONG_LEAD_CATEGORIES);
    if (Array.isArray(extraTags)) {
      for (const t of extraTags) if (t) set.add(t);
    }
    if (state && Array.isArray(state.defects)) {
      for (const d of state.defects) {
        if (!d.longLead) continue;
        for (const t of parseLongLeadTags(d.longLead)) set.add(t);
      }
    }
    return Array.from(set);
  }

  function inferLongLeadCategory(item, room) {
    const s = String(item || '').trim();
    const r = String(room || '').trim();
    if (!s) return '';
    if (/幕牆/.test(s) || /幕牆/.test(r)) return '外牆幕牆玻璃組件訂製更換';
    if (/(鏡|鏡櫃)/.test(s)) return '鏡面／鏡櫃玻璃訂製更換';
    if (/(安全玻璃|欄杆|隔音屏|隔音玻璃|浴屏|淋浴間門|巴士門|樓梯玻璃)/.test(s)) {
      return '強化／夾層安全玻璃訂製更換';
    }
    if (/(外鋁板|外鋁料|AC平台)/.test(s)) {
      return '受外牆吊船 (BMU) 高空作業排期限制';
    }
    if (/(玻璃|窗)/.test(s)) {
      if (isBalconyOrUP(r) || /(外玻璃|平台門玻璃|客廳趟門玻璃)/.test(s)) {
        return '外牆幕牆玻璃組件訂製更換';
      }
      return '建築玻璃構件訂製更換';
    }
    if (/(座廁|龍頭|水龍頭|水塞|浴缸|花灑|洗手盤|洗手盆|鋅盆|鋅盤|潔具)/.test(s) && !/(花灑架|消防)/.test(s)) {
      return '衛浴潔具及配件訂購更換';
    }
    if (/(爐|洗衣機|雪櫃|抽油煙機|浴室寶|冷氣|空調|酒櫃|咖啡機|凍酒杯機|暖杯櫃|洗碗|真空包裝|抽氣扇|對講機)/.test(s) && !/(頂櫃|櫃飾面)/.test(s)) {
      return '嵌入式家電／機電設備訂購更換';
    }
    if (/(木門|^門$|門框|門飾面|廚房門|大門|座廁門|木趟門|趟門框)/.test(s)) {
      return '木門扇／門框構件訂製更換';
    }
    if (/(木器|浴室櫃|廚櫃|鞋櫃|皮櫃|衣櫃|組合櫃|地櫃|抽櫃|頂櫃|櫃飾面|木飾面|牆身飾面|置物位|層架)/.test(s)) {
      return '木器／櫃體構件訂製更換';
    }
    if (/(手柄|門柄|外門柄|門鎖|五金|把手|毛巾架|廁紙架|卷紙架|紙巾架|紙盒|花灑架|掛通|掛件|防塵條)/.test(s)) {
      return '建築小五金／門鎖配件訂購更換';
    }
    if (/(石|地磚|牆磚|木地板|地板)/.test(s)) {
      return '石材／飾面專項物料訂購更換';
    }
    return '';
  }

  function isBalconyOrUP(room) {
    return /(露台|工作平台)/.test(String(room || ''));
  }

  function isBathroom(room) {
    return /(廁|洗手間|浴室)/.test(String(room || ''));
  }

  // Legacy v7 classifier used only to detect unmodified v7 trades during lossless migration
  function inferTradeV7(item) {
    const s = String(item || '').trim();
    if (!s) return '其他/待定';
    if (/(座廁|龍頭|水塞|浴缸|花灑|洗手盤|洗手盆|鋅盆|鋅盤|去水|曲尺掣|曲尺制|Overflow)/i.test(s)) return '水喉/潔具';
    if (/(爐|洗衣機|雪櫃|抽油煙機|浴室寶|電制|插蘇|酒櫃|冷氣|燈|咖啡機|凍酒杯機|MCB|煙霧|網絡|暖杯櫃|對講機|抽氣扇|門鐘|洗碗|真空包裝|煤氣|消防)/i.test(s)) return '機電/家電';
    if (/(手柄|門柄|門鎖|五金|把手|毛巾架|廁紙架|掛通|膠粒|防塵條|垃圾)/i.test(s)) return '五金/門鎖';
    if (/(地磚|牆磚|檯面石|台面石$|窗台石|波打石|門檻石|牆身石)/i.test(s) && !s.includes('鋁料')) return '泥水/石材';
    if (/(鋁|窗|玻璃|欄杆|隔音屏|浴屏|金屬|鋼條|膠條|AC平台)/i.test(s)) return '鋁窗/玻璃/金屬';
    if (/(木|地板|腳線|踢腳板|門框|門飾面|鏡櫃|浴室櫃|廚櫃|鞋櫃|皮櫃|衣櫃|置物位|層架|收納盒|牆身飾面|廚房門|大門|座廁門|趟門|框)/i.test(s)) return '木器/門櫃';
    if (/(天花|牆身|生口)/i.test(s)) return '油漆';
    return '其他/待定';
  }

  function normalizeTradeName(trade) {
    const t = String(trade || '').trim();
    if (t === '機電空調') return '機電/空調';
    if (t === '機電/水喉' || t === '水喉/潔具') return '機電/水喉/潔具';
    return t;
  }

  // Room-aware auto-classifier for 17 HK residential handover subcontractor trades (covering all 30 units in v7)
  function inferTrade(item, room) {
    const s = String(item || '').trim();
    const r = String(room || '').trim();
    if (!s) return '其他/待定';

    // 0. 幕牆玻璃專頁項目
    if (/幕牆玻璃/.test(r)) {
      return '幕牆';
    }

    // 1. 天花 rules (露台/工作平台鋁片天花 -> 幕牆; 廁所鋁片天花 -> 鋁窗/玻璃/金屬; 油漆天花 -> 油漆)
    if (s === '鋁片天花') {
      return isBalconyOrUP(r) ? '幕牆' : '鋁窗/玻璃/金屬';
    }
    if (s === '油漆天花') {
      return '油漆';
    }
    if (s === '天花') {
      return isBalconyOrUP(r) ? '幕牆' : '油漆';
    }

    // 2. 機電細分：消防 / 照明（含插蘇、MCB、對講機、門鐘、家居網絡設備箱）/ 空調
    if (/(消防|煙霧感應器)/i.test(s)) {
      return '機電/消防';
    }
    if (/(^燈$|燈\/燈制|燈制|筒燈|燈帶|插蘇|電制|MCB|對講機|門鐘|家居網絡設備箱|網絡)/i.test(s) &&
        !/(頂櫃|櫃飾面)/.test(s)) {
      return '機電/照明';
    }
    if (/(冷氣|空調|浴室寶|抽氣扇)/i.test(s)) {
      return '機電/空調';
    }

    // 3. 浴室五金（優先於水喉「花灑」如浴缸花灑架）
    if (/(毛巾架|廁紙架|卷紙架|紙巾架|紙盒|花灑架|浴屏門把手|淋浴間手柄|企缸五金)/i.test(s) ||
        (/(掛通|掛件|小五金|水櫃手把)/.test(s) && isBathroom(r))) {
      return '五金/浴室五金';
    }

    // 4. 泥水/石材（優先於「浴缸」以免浴缸石面/浴缸面石/櫃內磚誤判）
    if (/(地磚|牆磚|櫃內磚|檯面石|台面石$|窗台石|波打石|門檻石|牆身石|浴缸石面|浴缸面石|地台石)/i.test(s) && !s.includes('鋁料')) {
      return '泥水/石材';
    }

    // 5. 機電/水喉/潔具（統一涵蓋水喉配件、龍頭、去水、隔氣及潔具瓷器）
    if (/(座廁|龍頭|水龍頭|水塞|浴缸|花灑|洗手盤|洗手盆|鋅盆|鋅盤|去水|地台隔氣|曲尺掣|曲尺制|Overflow|水喉)/i.test(s)) {
      return '機電/水喉/潔具';
    }

    // 6. 廚櫃（含凍酒杯機／凍杯機）vs 其他/待定（地暖、化妝品雪櫃、煤氣指示）vs 機電/家電
    if (/(廚櫃|抽櫃|雪櫃頂櫃|櫃內垃圾桶|垃圾桶底|凍酒杯機|凍杯機)/i.test(s) ||
        (/(地櫃|收納盒|垃圾筒|垃圾桶|掛通|掛件)/.test(s) && /(廚房|水吧|前廳)/.test(r))) {
      return '廚櫃';
    }
    if (/(電暖地板|地暖|化妝品雪櫃|煤氣指示)/i.test(s)) {
      return '其他/待定';
    }
    if (/(爐|洗衣機|雪櫃|抽油煙機|酒櫃|咖啡機|暖杯櫃|洗碗|真空包裝)/i.test(s) &&
        !/(頂櫃|櫃飾面|化妝品雪櫃)/.test(s)) {
      return '機電/家電';
    }

    // 7. 露台/工作平台門框及趟門屬幕牆；室內五金/門鎖
    if (isBalconyOrUP(r) && /(門框|趟門)/.test(s) && !/(門鎖|門柄|外門柄)/.test(s)) {
      return '幕牆';
    }
    if (/(手柄|門柄|外門柄|門鎖|五金|把手|膠粒|防塵條|垃圾)/i.test(s)) {
      return '五金/門鎖';
    }

    // 8. 木地板 vs 木門
    if (/(木地板|^地板$|地腳線|^腳線$|踢腳板)/i.test(s)) {
      return '木地板';
    }
    if (/(木門|^門$|門框|門飾面|廚房門$|大門$|座廁門$|木趟門|趟門框|趟門飾面)/i.test(s) ||
        (isBathroom(r) && /^趟門$/.test(s))) {
      return '木門';
    }

    // 9. 室內鋁窗/玻璃/金屬 vs 幕牆
    if (/(浴屏|淋浴間門|巴士門|擋水條|廚房門玻璃|樓梯玻璃|樓梯扶手|台面石下鋁料|大門鋼條|企缸門膠條|金屬|AC平台)/i.test(s) ||
        (/^玻璃$/.test(s) && !isBalconyOrUP(r))) {
      return '鋁窗/玻璃/金屬';
    }
    if (/(幕牆|窗|外玻璃|玻璃收口|外鋁板|鋁板|外鋁料|鋁框|鋁料|隔音屏|隔音玻璃|欄杆|露台|平台門玻璃|客廳趟門玻璃|安全玻璃|樓梯底玻璃|^趟門$|趟門配件|趟門路軌|^鋁門$|鋁門配件)/i.test(s) ||
        (/^玻璃$/.test(s) && isBalconyOrUP(r))) {
      return '幕牆';
    }

    // 10. 鏡櫃/浴室櫃/衣櫃/組合櫃/木飾面等木器
    if (/(鏡櫃|浴室櫃|鞋櫃|皮櫃|衣櫃|組合櫃|櫃飾面|置物位|層架|收納盒|木飾面|牆身飾面|^框$)/i.test(s)) {
      return '木器/門櫃';
    }

    // 11. 油漆
    if (/(牆身|生口)/i.test(s)) {
      return '油漆';
    }
    return '其他/待定';
  }

  function hashPin(str) {
    const s = String(str || '').trim();
    let h1 = 0xdeadbeef ^ s.length;
    let h2 = 0x41c6ce57 ^ s.length;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }

  const DEFAULT_PIN_HASH = hashPin('2026');

  function todayStr(offsetDays) {
    const d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function nowTimestamp() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${todayStr()} ${hh}:${mm}`;
  }

  const state = {
    defects: [],
    photoCache: new Map(), // photoId -> { id, defectId, dataUrl, rawDataUrl, strokes, caption, width, height, createdAt }
    selectedUnit: 'T1-35A',
    selectedRoom: 'ALL',
    selectedStatus: 'ALL',
    selectedTrade: 'ALL',
    filterExpanded: false,
    searchQuery: '',
    sortMode: 'DEFAULT',
    renderLimit: 80,
    lastUndo: null,
    settings: {
      pinEnabled: true,
      pinHash: DEFAULT_PIN_HASH,
      inspectorName: '',
      memoFrom: '啟德澐璟項目執修組',
      memoRefPrefix: 'PH-SM',
      subconNames: {} // trade -> company name
    },
    editingId: null,
    addSelectedDefects: new Set(),
    addSelectedLongLead: new Set(),
    openLongLeadCardId: null,
    activeCameraDefectId: null,
    // Photo annotation editor state
    pe: {
      defectId: null,
      photoId: null,
      baseImg: null,
      rawDataUrl: '',
      width: 0,
      height: 0,
      tool: 'circle',
      color: '#ef4444',
      strokes: [],
      drawing: false,
      currentStroke: null
    }
  };

  function compareUnits(a, b) {
    const parse = (u) => {
      const m = String(u).match(/^([A-Z0-9]+)-(\d+)([A-Z]*)$/i);
      if (!m) return { tower: u, floor: 999, flat: '' };
      return { tower: m[1].toUpperCase(), floor: parseInt(m[2], 10), flat: m[3].toUpperCase() };
    };
    const pa = parse(a);
    const pb = parse(b);
    if (pa.tower !== pb.tower) return pa.tower.localeCompare(pb.tower, 'en');
    if (pa.floor !== pb.floor) return pa.floor - pb.floor;
    return pa.flat.localeCompare(pb.flat, 'en');
  }

  function getSortedUnits() {
    const set = new Set();
    for (const d of state.defects) {
      if (d.unit) set.add(d.unit);
    }
    return Array.from(set).sort(compareUnits);
  }

  // IndexedDB v2: stores both defects state & large photo blobs cleanly
  let dbPromise = null;
  function openIdb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_STATE)) {
          db.createObjectStore(STORE_STATE);
        }
        if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
          db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function saveStateToIdb(defects, savedAt) {
    try {
      const db = await openIdb();
      const tx = db.transaction(STORE_STATE, 'readwrite');
      const store = tx.objectStore(STORE_STATE);
      store.put(defects, 'defects');
      store.put({ savedAt: savedAt || Date.now(), count: Array.isArray(defects) ? defects.length : 0 }, 'defects_meta');
    } catch (_) {}
  }

  async function loadStateFromIdb() {
    try {
      const db = await openIdb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_STATE, 'readonly');
        const req = tx.objectStore(STORE_STATE).get('defects');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (_) {
      return null;
    }
  }

  async function loadStateMetaFromIdb() {
    try {
      const db = await openIdb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_STATE, 'readonly');
        const req = tx.objectStore(STORE_STATE).get('defects_meta');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (_) {
      return null;
    }
  }

  async function savePhotoToIdb(photoObj) {
    state.photoCache.set(photoObj.id, photoObj);
    try {
      const db = await openIdb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_PHOTOS, 'readwrite');
        tx.objectStore(STORE_PHOTOS).put(photoObj);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      console.warn('IndexedDB photo save error:', e);
    }
  }

  async function deletePhotoFromIdb(photoId) {
    state.photoCache.delete(photoId);
    try {
      const db = await openIdb();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_PHOTOS, 'readwrite');
        tx.objectStore(STORE_PHOTOS).delete(photoId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
  }

  async function clearAllPhotosInIdb() {
    state.photoCache.clear();
    try {
      const db = await openIdb();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_PHOTOS, 'readwrite');
        tx.objectStore(STORE_PHOTOS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
  }

  async function loadAllPhotosFromIdb() {
    try {
      const db = await openIdb();
      const all = await new Promise((resolve) => {
        const tx = db.transaction(STORE_PHOTOS, 'readonly');
        const req = tx.objectStore(STORE_PHOTOS).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
      state.photoCache.clear();
      for (const p of all) {
        if (p && p.id) state.photoCache.set(p.id, p);
      }
    } catch (_) {}
  }

  function normalizeRecord(d, idx) {
    const room = String(d.room || '未分類').trim();
    let item = String(d.item || '').trim();
    if (item === '天花' && isBalconyOrUP(room)) {
      item = '鋁片天花';
    }
    const trade = normalizeTradeName(d.trade) || inferTrade(item, room);
    let inspector = String(d.inspector || '').trim();
    if (inspector === '物管收貨補錄') inspector = '聯合驗收補錄';
    return {
      id: Number(d.id) || (idx + 1),
      unit: String(d.unit || '').trim(),
      date: String(d.date || '').trim(),
      inspector,
      room,
      item,
      trade,
      defect: String(d.defect || '').trim(),
      remark: String(d.remark || '').trim(),
      status: normalizeStatus(d.status),
      longLead: String(d.longLead || '').trim(),
      orderStatus: String(d.orderStatus || '').trim(),
      orderDate: String(d.orderDate || '').trim(),
      etaDate: String(d.etaDate || '').trim(),
      actualDate: String(d.actualDate || '').trim(),
      supplierNote: String(d.supplierNote || '').trim(),
      doneDate: String(d.doneDate || '').trim(),
      page: String(d.page || '').trim(),
      siteNote: String(d.siteNote || '').trim(),
      updatedAt: String(d.updatedAt || '').trim(),
      isAdded: Boolean(d.isAdded || d.page === '現場新增'),
      photoIds: Array.isArray(d.photoIds) ? d.photoIds.filter(Boolean) : []
    };
  }

  /**
   * 100% Lossless Merge & Migration from 20-unit v6 browser records (or v8) into 30-unit v7 master list (2,102 items).
   * Preserves every status, doneDate, siteNote, edited remark, attached photoIds (+ updates IndexedDB defectId),
   * manually changed trades, bathroom ceiling toggles, and on-site added/split defects!
   */
  async function mergeSavedWithV7Master(savedRecords) {
    const masterList = (window.INITIAL_DEFECTS || []).map(normalizeRecord);
    const idMap = window.V6_TO_V7_ID_MAP || {};
    const hasV7NewUnits =
      savedRecords.some(r => r && !r.isAdded && r.page !== '現場新增' && r.unit === 'T2-36B');

    // Case 1: Already on 30-unit v7 numbering — lossless trade normalization & v10 reclassification
    if (hasV7NewUnits) {
      return savedRecords.map((raw, idx) => {
        const origItem = String(raw.item || '').trim();
        const room = String(raw.room || '未分類').trim();
        let nextItem = origItem;
        let forceTrade = false;
        if (origItem === '天花' && isBalconyOrUP(room)) {
          nextItem = '鋁片天花';
          forceTrade = true;
        }
        const rec = normalizeRecord({ ...raw, item: nextItem }, idx);
        const prevNorm = normalizeTradeName(raw.trade);
        const oldDef = normalizeTradeName(inferTradeV7(origItem));
        const wasV9ElectricDefault =
          prevNorm === '機電/家電' && /(電暖地板|地暖)/i.test(origItem);
        if (!prevNorm || prevNorm === oldDef || wasV9ElectricDefault || forceTrade) {
          rec.trade = inferTrade(rec.item, rec.room);
        } else {
          rec.trade = prevNorm;
        }
        return rec;
      });
    }

    // Case 2: Browser holds 20-unit v6 base records + user's recorded statuses, notes, photos, manual trades & added defects!
    const masterById = new Map();
    const masterByUnitAndSeq = new Map();
    for (const m of masterList) {
      masterById.set(m.id, m);
      if (!masterByUnitAndSeq.has(m.unit)) masterByUnitAndSeq.set(m.unit, []);
      masterByUnitAndSeq.get(m.unit).push(m);
    }

    const addedOrSplitRecords = [];
    const perUnitSeenIdx = new Map();

    for (const old of savedRecords) {
      if (!old) continue;
      const isUserAdded = Boolean(
        old.isAdded ||
        old.page === '現場新增' ||
        old.page === '現場拆分' ||
        /\(拆分\)/.test(String(old.page || ''))
      );
      if (isUserAdded) {
        addedOrSplitRecords.push(old);
        continue;
      }

      // Track per-unit base index as secondary fallback verification
      const u = String(old.unit || '').trim();
      const uIdx = perUnitSeenIdx.get(u) || 0;
      perUnitSeenIdx.set(u, uIdx + 1);

      const mappedId = idMap[String(old.id)];
      let target = mappedId != null ? masterById.get(Number(mappedId)) : null;
      if (!target || target.unit !== u) {
        const unitArr = masterByUnitAndSeq.get(u);
        target = (unitArr && unitArr[uIdx]) ? unitArr[uIdx] : null;
      }
      if (!target) continue;

      // 1. Preserve status, longLead, procurement fields, doneDate, siteNote, updatedAt
      if (old.status) target.status = normalizeStatus(old.status);
      if (old.longLead) target.longLead = String(old.longLead).trim();
      if (old.orderStatus) target.orderStatus = String(old.orderStatus).trim();
      if (old.orderDate) target.orderDate = String(old.orderDate).trim();
      if (old.etaDate) target.etaDate = String(old.etaDate).trim();
      if (old.actualDate) target.actualDate = String(old.actualDate).trim();
      if (old.supplierNote) target.supplierNote = String(old.supplierNote).trim();
      if (old.doneDate) target.doneDate = String(old.doneDate).trim();
      if (old.siteNote) target.siteNote = String(old.siteNote).trim();
      if (old.updatedAt) target.updatedAt = String(old.updatedAt).trim();
      if (old.remark && old.remark !== target.remark) {
        target.remark = String(old.remark).trim();
      }

      // 2. Preserve user item customizations (e.g. bathroom 鋁片天花/油漆天花 or edited item name)
      const oldItem = String(old.item || '').trim();
      if (oldItem && oldItem !== '天花') {
        target.item = oldItem;
      }

      // 3. Preserve manually edited trade vs upgrading untouched v7 default trade
      const rawOldTrade = String(old.trade || '').trim();
      const normOldTrade = normalizeTradeName(rawOldTrade);
      const v7DefaultForCeiling = inferTradeV7('天花');
      const v7DefaultForOldItem = inferTradeV7(oldItem);
      const wasUntouchedV7Default =
        !rawOldTrade ||
        rawOldTrade === v7DefaultForOldItem ||
        (oldItem.includes('天花') && rawOldTrade === v7DefaultForCeiling);

      if (wasUntouchedV7Default) {
        target.trade = inferTrade(target.item, target.room);
      } else {
        target.trade = normOldTrade;
      }

      // 4. Preserve 100% of attached photos & update defectId reference in IndexedDB if ID shifted
      if (Array.isArray(old.photoIds) && old.photoIds.length > 0) {
        target.photoIds = old.photoIds.filter(Boolean);
        if (Number(old.id) !== target.id) {
          for (const pid of target.photoIds) {
            const pObj = state.photoCache.get(pid);
            if (pObj) {
              pObj.defectId = target.id;
              await savePhotoToIdb(pObj);
            }
          }
        }
      }
    }

    // Re-attach all user-added & split defects with collision-free IDs (> 2102)
    let nextId = masterList.reduce((mx, d) => Math.max(mx, Number(d.id) || 0), 2102) + 1;
    const migratedAdded = [];
    for (const added of addedOrSplitRecords) {
      const rec = normalizeRecord(added, nextId);
      const newId = rec.id > 2102 && !masterById.has(rec.id) ? rec.id : (nextId++);
      const oldId = rec.id;
      rec.id = newId;
      rec.isAdded = true;
      masterById.set(newId, rec);

      const rawAddedTrade = String(added.trade || '').trim();
      if (rawAddedTrade) {
        rec.trade = normalizeTradeName(rawAddedTrade);
      } else {
        rec.trade = inferTrade(rec.item, rec.room);
      }

      if (rec.photoIds.length > 0 && oldId !== newId) {
        for (const pid of rec.photoIds) {
          const pObj = state.photoCache.get(pid);
          if (pObj) {
            pObj.defectId = newId;
            await savePhotoToIdb(pObj);
          }
        }
      }
      migratedAdded.push(rec);
    }

    return [...migratedAdded, ...masterList];
  }

  function syncBodyScrollLock() {
    const lockOpen = !document.getElementById('lockOverlay').classList.contains('hidden');
    const peOpen = !document.getElementById('photoEditorModal').classList.contains('hidden');
    const anyModalOpen = Array.from(document.querySelectorAll('.modal-backdrop')).some(el => !el.classList.contains('hidden'));
    document.body.classList.toggle('body-locked', lockOpen || peOpen || anyModalOpen);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    const body = el.querySelector('.modal-body');
    if (body) body.scrollTop = 0;
    syncBodyScrollLock();
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('hidden');
    syncBodyScrollLock();
  }

  function getValidPhotoCount(d) {
    if (!d || !Array.isArray(d.photoIds) || !d.photoIds.length) return 0;
    let count = 0;
    for (const pid of d.photoIds) {
      if (state.photoCache.has(pid)) count++;
    }
    return count;
  }

  function persistData(statusMsg) {
    const savedAt = Date.now();
    let lsOk = false;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.defects));
      lsOk = true;
    } catch (e) {
      console.warn('localStorage warning, IndexedDB handles full persistence', e);
    }
    if (lsOk) {
      state.settings.localStorageSavedAt = savedAt;
      saveSettings();
    }
    saveStateToIdb(state.defects, savedAt);
    const el = document.getElementById('saveIndicator');
    if (el) {
      const t = new Date();
      const hh = String(t.getHours()).padStart(2, '0');
      const mm = String(t.getMinutes()).padStart(2, '0');
      const ss = String(t.getSeconds()).padStart(2, '0');
      el.textContent = `✓ 已儲存 (${hh}:${mm}:${ss}) · 相片 ${state.photoCache.size} 張`;
    }
    if (statusMsg) showToast(statusMsg);
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (_) {}
  }

  let toastTimer = null;
  function showToast(msg, allowUndo) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);

    if (allowUndo && state.lastUndo) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '復原';
      btn.className = 'toast-undo-btn';
      btn.onclick = performUndo;
      el.style.pointerEvents = 'auto';
      el.appendChild(btn);
    } else {
      el.style.pointerEvents = 'none';
    }

    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, allowUndo ? 5500 : 2500);
  }

  function performUndo() {
    if (!state.lastUndo) return;
    const undoData = state.lastUndo;
    state.lastUndo = null;

    if (undoData.type === 'batch' && Array.isArray(undoData.items)) {
      const byId = new Map(state.defects.map(d => [d.id, d]));
      let restored = 0;
      for (const entry of undoData.items) {
        const target = byId.get(entry.id);
        if (target) {
          Object.assign(target, entry.prev);
          restored++;
        }
      }
      persistData();
      renderAll();
      showToast(`已復原批量操作（還原 ${restored} 項）`);
      return;
    }

    const { id, prev } = undoData;
    const target = state.defects.find(d => d.id === id);
    if (target) {
      Object.assign(target, prev);
      if (state.openLongLeadCardId === id && target.status !== '待訂料/吊船') {
        state.openLongLeadCardId = null;
      }
      persistData();
      renderAll();
      showToast(`已復原 #${id}`);
    }
  }

  function getUnitDefects() {
    if (state.selectedUnit === 'ALL') return state.defects;
    return state.defects.filter(d => d.unit === state.selectedUnit);
  }

  function hasProcurementInfo(d) {
    return Boolean(d.orderStatus || d.orderDate || d.etaDate || d.actualDate || d.supplierNote);
  }

  function isOrderArrived(d) {
    return Boolean(d.actualDate || /^已到貨/.test(d.orderStatus || ''));
  }

  function isOrderOverdue(d) {
    if (!d.etaDate) return false;
    if (isOrderArrived(d) || d.orderStatus === '已安裝（待覆檢）') return false;
    if (d.status === '已執修' || d.status === '可接受') return false;
    return d.etaDate < todayStr();
  }

  function isLongLeadItem(d) {
    return d.status === '待訂料/吊船' || Boolean(d.longLead && d.longLead.trim()) || hasProcurementInfo(d);
  }

  function isGondolaAffected(d) {
    return /吊船|BMU/i.test(d.longLead || '') || /吊船|BMU/i.test(d.orderStatus || '') || /吊船|BMU/i.test(d.siteNote || '');
  }

  function matchesStatusFilter(d, filter) {
    if (filter === 'ALL') return true;
    if (filter === 'OPEN') return d.status !== '已執修' && d.status !== '可接受';
    if (filter === 'HAS_PHOTO') return getValidPhotoCount(d) > 0;
    if (filter === 'LONG_LEAD') return isLongLeadItem(d);
    if (filter === 'GONDOLA') return isGondolaAffected(d);
    if (filter === 'LL_ARRIVED') return isOrderArrived(d) && d.status !== '已執修' && d.status !== '可接受';
    if (filter === 'LL_OVERDUE') return isOrderOverdue(d);
    return d.status === filter;
  }

  function hasActiveFilters() {
    return (
      state.selectedRoom !== 'ALL' ||
      state.selectedStatus !== 'ALL' ||
      state.selectedTrade !== 'ALL' ||
      state.searchQuery.trim() !== '' ||
      state.sortMode !== 'DEFAULT'
    );
  }

  function statusPriorityRank(st) {
    if (st === '未通過驗收') return 0;
    if (st === '需重執') return 1;
    if (st === '待訂料/吊船') return 2;
    if (st === '需覆核') return 3;
    if (st === '待跟進') return 4;
    if (st === '可接受') return 5;
    if (st === '已執修') return 6;
    return 4;
  }

  function getFilteredDefects() {
    const q = state.searchQuery.trim().toLowerCase();
    const list = getUnitDefects().filter(d => {
      if (state.selectedRoom !== 'ALL' && d.room !== state.selectedRoom) return false;
      if (!matchesStatusFilter(d, state.selectedStatus)) return false;
      if (state.selectedTrade !== 'ALL' && d.trade !== state.selectedTrade) return false;
      if (q) {
        const hay = `${d.id} ${d.unit} ${d.room} ${d.item} ${d.trade} ${d.defect} ${d.longLead || ''} ${d.orderStatus || ''} ${d.orderDate || ''} ${d.etaDate || ''} ${d.actualDate || ''} ${d.supplierNote || ''} ${d.remark} ${d.siteNote} ${d.page}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.sortMode === 'PRIORITY') {
      list.sort((a, b) => statusPriorityRank(a.status) - statusPriorityRank(b.status) || (a.id - b.id));
    } else if (state.sortMode === 'LONG_LEAD') {
      list.sort((a, b) => {
        const ao = isOrderOverdue(a) ? 0 : (isLongLeadItem(a) ? 1 : 2);
        const bo = isOrderOverdue(b) ? 0 : (isLongLeadItem(b) ? 1 : 2);
        return ao - bo || (a.id - b.id);
      });
    } else if (state.sortMode === 'ROOM') {
      list.sort((a, b) => String(a.room || '').localeCompare(String(b.room || ''), 'zh-HK') || (a.id - b.id));
    } else if (state.sortMode === 'PHOTOS') {
      list.sort((a, b) => getValidPhotoCount(b) - getValidPhotoCount(a) || (a.id - b.id));
    }
    return list;
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escAttr(s) {
    return escHtml(s).replace(/'/g, '&#39;');
  }

  function renderUnitMetaBanner(filteredCount) {
    const unitDefects = getUnitDefects();
    const total = unitDefects.length;
    let done = 0, longLead = 0, photos = 0;
    for (const d of unitDefects) {
      if (d.status === '已執修' || d.status === '可接受') done++;
      else if (d.status === '待訂料/吊船') longLead++;
      photos += getValidPhotoCount(d);
    }
    const totalUnitsCount = getSortedUnits().length;
    const banner = document.getElementById('unitMetaBanner');
    if (!banner) return;

    const activeFilter = hasActiveFilters();
    const countVal = filteredCount != null ? filteredCount : getFilteredDefects().length;
    const filterPillHtml = activeFilter
      ? `<span class="active-filter-bar">🔍 符合條件：<strong>${countVal}</strong> / ${total} 項 <button type="button" id="btnResetFilters" class="reset-filter-btn">✕ 清除篩選</button></span>`
      : '';

    if (state.selectedUnit === 'ALL' || unitDefects.length === 0) {
      banner.innerHTML =
        `<span>顯示範圍：<strong>全部 ${totalUnitsCount} 個單位 (${total} 項)</strong> — 點左上角切換指定單位逐間房驗收</span>` +
        filterPillHtml;
    } else {
      const sample = unitDefects.find(d => !d.isAdded && d.date) || unitDefects[0];
      banner.innerHTML =
        `<span>單位：<strong>${escHtml(state.selectedUnit)}</strong> ｜ 原驗樓日期：${escHtml(sample.date || '—')}</span>` +
        `<span>尚待跟進/執修：<strong>${total - done} 項</strong>${longLead ? `（含訂料/吊船 ${longLead} 項）` : ''} · 相片 ${photos} 張</span>` +
        filterPillHtml;
    }
  }

  function renderHeader() {
    const unitDefects = getUnitDefects();
    const total = unitDefects.length;
    let done = 0, unpassed = 0, longLead = 0, rework = 0, photos = 0;
    for (const d of unitDefects) {
      if (d.status === '已執修' || d.status === '可接受') done++;
      else if (d.status === '待訂料/吊船') longLead++;
      else if (d.status === '未通過驗收') unpassed++;
      else if (d.status === '需重執') rework++;
      photos += getValidPhotoCount(d);
    }
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    const unitLabel = document.getElementById('currentUnitLabel');
    const unitSub = document.getElementById('currentUnitSub');
    const totalUnitsCount = getSortedUnits().length;
    if (state.selectedUnit === 'ALL') {
      unitLabel.textContent = `全部 ${totalUnitsCount} 戶`;
      unitSub.textContent = `${done}/${total}`;
    } else {
      unitLabel.textContent = state.selectedUnit;
      unitSub.textContent = `${done}/${total} (${pct}%)`;
    }

    const rejectPart = unpassed > 0 ? ` · ⚠未通過 ${unpassed}` : '';
    const llPart = longLead > 0 ? ` · ⏳訂料/吊船 ${longLead}` : '';
    const reworkPart = rework > 0 ? ` · 重執 ${rework}` : '';
    const photoPart = photos > 0 ? ` · 📷 ${photos}相` : '';
    document.getElementById('progressSummaryText').textContent =
      `已驗收 ${done}/${total} (${pct}%)${rejectPart}${llPart}${reworkPart}${photoPart}`;

    document.getElementById('progressFillDone').style.width = (total ? (done / total) * 100 : 0) + '%';
    const llFill = document.getElementById('progressFillLongLead');
    if (llFill) llFill.style.width = (total ? (longLead / total) * 100 : 0) + '%';
    document.getElementById('progressFillRework').style.width = (total ? ((unpassed + rework) / total) * 100 : 0) + '%';

    renderUnitMetaBanner();
  }

  function renderFilterChips() {
    const unitDefects = getUnitDefects();

    // 1. Room chips
    const roomMap = new Map();
    for (const d of unitDefects) {
      const r = d.room || '未分類';
      if (!roomMap.has(r)) roomMap.set(r, { total: 0, open: 0 });
      const st = roomMap.get(r);
      st.total++;
      if (d.status !== '已執修' && d.status !== '可接受') st.open++;
    }
    if (state.selectedRoom !== 'ALL' && !roomMap.has(state.selectedRoom)) {
      state.selectedRoom = 'ALL';
    }
    const roomRow = document.getElementById('roomChipsRow');
    let roomHtml = `<button type="button" class="chip ${state.selectedRoom === 'ALL' ? 'active' : ''}" aria-pressed="${state.selectedRoom === 'ALL'}" data-room="ALL">全部位置 <span class="cnt">${unitDefects.length}</span></button>`;
    for (const [room, st] of roomMap.entries()) {
      const isDone = st.total > 0 && st.open === 0;
      const isActive = state.selectedRoom === room;
      const active = isActive ? 'active' : '';
      const doneCls = isDone ? 'room-done' : '';
      const badge = isDone ? '✓' : `${st.open}/${st.total}`;
      roomHtml += `<button type="button" class="chip ${doneCls} ${active}" aria-pressed="${isActive}" data-room="${escAttr(room)}">${escHtml(room)} <span class="cnt">${badge}</span></button>`;
    }
    roomRow.innerHTML = roomHtml;

    // Scoped by room for Status & Trade counts
    const roomScoped = state.selectedRoom === 'ALL'
      ? unitDefects
      : unitDefects.filter(d => d.room === state.selectedRoom);

    // 2. Status chips
    const counts = {
      ALL: roomScoped.length,
      OPEN: 0,
      '未通過驗收': 0,
      LONG_LEAD: 0,
      GONDOLA: 0,
      LL_ARRIVED: 0,
      LL_OVERDUE: 0,
      '需重執': 0,
      HAS_PHOTO: 0,
      '待跟進': 0,
      '需覆核': 0,
      '已執修': 0,
      '可接受': 0
    };
    const tradeCounts = new Map();
    for (const d of roomScoped) {
      if (counts[d.status] != null) counts[d.status]++;
      if (d.status !== '已執修' && d.status !== '可接受') counts.OPEN++;
      if (isLongLeadItem(d)) counts.LONG_LEAD++;
      if (isGondolaAffected(d)) counts.GONDOLA++;
      if (isOrderArrived(d) && d.status !== '已執修' && d.status !== '可接受') counts.LL_ARRIVED++;
      if (isOrderOverdue(d)) counts.LL_OVERDUE++;
      if (getValidPhotoCount(d) > 0) counts.HAS_PHOTO++;
      const tr = d.trade || '其他/待定';
      tradeCounts.set(tr, (tradeCounts.get(tr) || 0) + 1);
    }

    const statusDefs = [
      { key: 'ALL', label: '全部狀態' },
      { key: 'OPEN', label: '未完成' },
      { key: '未通過驗收', label: '⚠ 未通過驗收' },
      { key: 'LONG_LEAD', label: '⏳ 長週期/吊船' },
      ...(counts.GONDOLA > 0 || state.selectedStatus === 'GONDOLA'
        ? [{ key: 'GONDOLA', label: '🏗 吊船排期限制' }]
        : []),
      ...(counts.LL_ARRIVED > 0 || state.selectedStatus === 'LL_ARRIVED'
        ? [{ key: 'LL_ARRIVED', label: '📦 已到貨待裝' }]
        : []),
      ...(counts.LL_OVERDUE > 0 || state.selectedStatus === 'LL_OVERDUE'
        ? [{ key: 'LL_OVERDUE', label: '⏰ 預計到貨逾期' }]
        : []),
      { key: 'HAS_PHOTO', label: '📷 已影相' },
      { key: '需重執', label: '需重執' },
      { key: '待跟進', label: '待跟進' },
      { key: '需覆核', label: '待覆檢' },
      { key: '已執修', label: '已執修' },
      { key: '可接受', label: '可接受' }
    ];
    document.getElementById('statusChipsRow').innerHTML = statusDefs.map(s => {
      const isAct = state.selectedStatus === s.key;
      return `<button type="button" class="chip ${isAct ? 'active' : ''}" aria-pressed="${isAct}" data-status-filter="${s.key}">${s.label} <span class="cnt">${counts[s.key] || 0}</span></button>`;
    }).join('');

    // 3. Trade chips
    let tradeHtml = `<button type="button" class="chip ${state.selectedTrade === 'ALL' ? 'active' : ''}" aria-pressed="${state.selectedTrade === 'ALL'}" data-trade-filter="ALL">👷 全部判頭 <span class="cnt">${roomScoped.length}</span></button>`;
    for (const tr of TRADES) {
      const c = tradeCounts.get(tr) || 0;
      if (c === 0 && state.selectedTrade !== tr) continue;
      const isAct = state.selectedTrade === tr;
      tradeHtml += `<button type="button" class="chip ${isAct ? 'active' : ''}" aria-pressed="${isAct}" data-trade-filter="${escAttr(tr)}">${escHtml(tr)} <span class="cnt">${c}</span></button>`;
    }
    document.getElementById('tradeChipsRow').innerHTML = tradeHtml;
    requestAnimationFrame(updateAllChipNavArrows);
  }

  function updateChipRowNavArrows(rowId) {
    const row = document.getElementById(rowId);
    if (!row) return;
    const leftBtn = document.querySelector(`.chip-nav-btn.left[data-chip-nav="${rowId}"]`);
    const rightBtn = document.querySelector(`.chip-nav-btn.right[data-chip-nav="${rowId}"]`);
    if (!leftBtn || !rightBtn) return;

    if (state.filterExpanded) {
      leftBtn.classList.add('hidden');
      rightBtn.classList.add('hidden');
      return;
    }

    const maxScroll = row.scrollWidth - row.clientWidth;
    if (maxScroll <= 4) {
      leftBtn.classList.add('hidden');
      rightBtn.classList.add('hidden');
      return;
    }
    leftBtn.classList.toggle('hidden', row.scrollLeft <= 4);
    rightBtn.classList.toggle('hidden', row.scrollLeft >= maxScroll - 4);
  }

  function updateAllChipNavArrows() {
    updateChipRowNavArrows('roomChipsRow');
    updateChipRowNavArrows('statusChipsRow');
    updateChipRowNavArrows('tradeChipsRow');
  }

  function setupDesktopHorizontalScroll(container, onScrollCb) {
    if (!container) return;

    // 1. Translate vertical mouse wheel into smooth horizontal scroll when overflowing
    container.addEventListener('wheel', (e) => {
      if (container.scrollWidth <= container.clientWidth + 2) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        container.scrollLeft += e.deltaY;
        if (onScrollCb) onScrollCb();
      }
    }, { passive: false });

    // 2. Mouse click-and-drag horizontal grab scrolling (like mobile touch swipe)
    let isDown = false;
    let dragged = false;
    let startX = 0;
    let startScrollLeft = 0;

    container.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (container.scrollWidth <= container.clientWidth + 2) return;
      isDown = true;
      dragged = false;
      startX = e.pageX;
      startScrollLeft = container.scrollLeft;
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDown) return;
      const dx = e.pageX - startX;
      if (!dragged && Math.abs(dx) > 5) {
        dragged = true;
        container.classList.add('is-dragging');
      }
      if (dragged) {
        e.preventDefault();
        container.scrollLeft = startScrollLeft - dx;
        if (onScrollCb) onScrollCb();
      }
    });

    window.addEventListener('mouseup', () => {
      if (!isDown) return;
      isDown = false;
      container.classList.remove('is-dragging');
      if (dragged) {
        setTimeout(() => { dragged = false; }, 40);
      }
    });

    // Suppress accidental button click right after a mouse drag-scroll
    container.addEventListener('click', (e) => {
      if (dragged) {
        e.preventDefault();
        e.stopPropagation();
        dragged = false;
      }
    }, true);

    if (onScrollCb) {
      container.addEventListener('scroll', onScrollCb, { passive: true });
    }
  }

  function isUrgentDefectTag(tag) {
    return URGENT_DEFECT_KEYWORDS.some(k => tag.includes(k));
  }

  function buildCeilingSwitchHtml(d) {
    if (!isBathroom(d.room) || !/天花/.test(d.item)) return '';
    const isAlum = d.item === '鋁片天花';
    const isPaint = d.item === '油漆天花';
    return `<div class="ceiling-switch-bar">
      <span>廁所天花種類：</span>
      <button type="button" class="ceil-btn ${isAlum ? 'active' : ''}" data-action="set-ceiling" data-id="${d.id}" data-ctype="鋁片天花">鋁片天花 (鋁窗/金屬)</button>
      <button type="button" class="ceil-btn ${isPaint ? 'active' : ''}" data-action="set-ceiling" data-id="${d.id}" data-ctype="油漆天花">油漆天花 (油漆)</button>
      <button type="button" class="ceil-btn split-btn" data-action="split-ceiling" data-id="${d.id}" title="將此項拆分為「鋁片天花」及「油漆天花」兩條獨立紀錄">⇄ 拆開兩項</button>
    </div>`;
  }

  function orderStatusPillClass(st) {
    if (!st) return '';
    if (/^(已到貨|已安裝)/.test(st)) return 'arrived';
    if (/^待/.test(st)) return 'pending-order';
    return 'ordered';
  }

  function buildLongLeadSectionHtml(d) {
    const tags = parseLongLeadTags(d.longLead);
    const hasProc = hasProcurementInfo(d);
    const isPickerOpen = state.openLongLeadCardId === d.id || (d.status === '待訂料/吊船' && tags.length === 0 && !hasProc);

    let badgesHtml = '';
    if (tags.length > 0 || hasProc) {
      const overdue = isOrderOverdue(d);
      const procPills = [];
      if (d.orderStatus) {
        procPills.push(`<span class="ll-proc-pill ${orderStatusPillClass(d.orderStatus)}">📦 ${escHtml(d.orderStatus)}</span>`);
      }
      if (d.orderDate) {
        procPills.push(`<span class="ll-proc-pill">訂貨: ${escHtml(d.orderDate)}</span>`);
      }
      if (d.etaDate) {
        procPills.push(`<span class="ll-proc-pill ${overdue ? 'overdue' : ''}">${overdue ? '⏰ 預計到貨(逾期): ' : '預計到貨: '}${escHtml(d.etaDate)}</span>`);
      }
      if (d.actualDate) {
        procPills.push(`<span class="ll-proc-pill arrived">✓ 實際到貨: ${escHtml(d.actualDate)}</span>`);
      }

      badgesHtml = `<div class="longlead-badges">` +
        tags.map(t => {
          const bmu = isBmuCategory(t);
          return `<span class="ll-badge ${bmu ? 'bmu' : ''}">${bmu ? '🏗' : '⏳'} ${escHtml(t)}</span>`;
        }).join('') +
        procPills.join('') +
        `<button type="button" class="phrase-chip" data-action="toggle-ll-picker" data-id="${d.id}" style="color:#4338ca;border-color:#c7d2fe;background:#eef2ff;font-weight:700;">${isPickerOpen ? '收起訂貨及分類 ▲' : '📦 訂貨進度／專項分類'}</button>` +
      `</div>` +
      (!isPickerOpen && d.supplierNote
        ? `<div class="ll-supplier-strip"><strong>供應商／判頭備註：</strong>${escHtml(d.supplierNote)}</div>`
        : '');
    } else if (d.status === '待訂料/吊船' && !isPickerOpen) {
      badgesHtml = `<div class="longlead-badges">
        <button type="button" class="phrase-chip" data-action="toggle-ll-picker" data-id="${d.id}" style="color:#4338ca;border-color:#c7d2fe;background:#eef2ff;font-weight:700;">＋ 設定長週期分類、訂貨狀態及到貨期</button>
      </div>`;
    }

    let pickerHtml = '';
    if (isPickerOpen) {
      const selectedSet = new Set(tags);
      const allCats = getAllLongLeadCategories(tags);
      const orderOptsHtml = ORDER_STATUS_OPTIONS.map(opt =>
        `<option value="${escAttr(opt)}" ${(d.orderStatus || '') === opt ? 'selected' : ''}>${opt ? escHtml(opt) : '— 未設定 —'}</option>`
      ).join('');

      pickerHtml = `<div class="longlead-picker-box">
        <div class="longlead-picker-hdr">
          <span>⏳ 1. 長週期訂料／高空吊船作業分類（可多選或自填）：</span>
          <button type="button" class="phrase-chip" data-action="close-ll-picker" data-id="${d.id}">收起 ✓</button>
        </div>
        <div class="longlead-chips-wrap">
          ${allCats.map(cat => {
            const act = selectedSet.has(cat) ? 'active' : '';
            const bmu = isBmuCategory(cat);
            return `<button type="button" class="ll-chip ${bmu ? 'bmu-chip' : ''} ${act}" data-action="toggle-ll-cat" data-id="${d.id}" data-ll="${escAttr(cat)}">${bmu ? '🏗 ' : ''}${escHtml(cat)}</button>`;
          }).join('')}
          ${tags.length ? `<button type="button" class="ll-chip" data-action="clear-ll-cat" data-id="${d.id}" style="color:#b91c1c;border-color:#fecaca;background:#fff5f5;">✕ 清除分類</button>` : ''}
        </div>
        <div class="ll-custom-row">
          <input type="text" class="ll-custom-input" data-ll-custom-input="${d.id}" placeholder="自填其他專項類別（如：進口燈具更換、訂製門鉸...）" />
          <button type="button" class="ll-custom-add-btn" data-action="add-custom-ll" data-id="${d.id}">＋ 加入自填</button>
        </div>

        <div class="ll-proc-section">
          <div class="ll-proc-hdr">📦 2. 訂貨狀態、交期及供應商／判頭備註：</div>
          <div class="proc-grid-2">
            <div class="proc-field">
              <label>訂貨狀態</label>
              <select class="proc-input" data-proc-field="orderStatus" data-id="${d.id}">${orderOptsHtml}</select>
            </div>
            <div class="proc-field">
              <label>訂貨日期</label>
              <input type="date" class="proc-input" data-proc-field="orderDate" data-id="${d.id}" value="${escAttr(d.orderDate || '')}" />
            </div>
          </div>
          <div class="proc-grid-2">
            <div class="proc-field">
              <label>預計到貨日期</label>
              <input type="date" class="proc-input" data-proc-field="etaDate" data-id="${d.id}" value="${escAttr(d.etaDate || '')}" />
            </div>
            <div class="proc-field">
              <label>實際到貨日期</label>
              <input type="date" class="proc-input" data-proc-field="actualDate" data-id="${d.id}" value="${escAttr(d.actualDate || '')}" />
            </div>
          </div>
          <div class="proc-field">
            <label>供應商／判頭備註</label>
            <input type="text" class="proc-input" data-supplier-id="${d.id}" placeholder="輸入 PO 單號、供應商回覆交期、船期或吊船排期備註..." value="${escAttr(d.supplierNote || '')}" />
          </div>
        </div>
      </div>`;
    }

    return badgesHtml + pickerHtml;
  }

  function buildPhotoStripHtml(d) {
    if (!Array.isArray(d.photoIds) || !d.photoIds.length) return '';
    const thumbs = d.photoIds.map(pid => {
      const p = state.photoCache.get(pid);
      if (!p) return '';
      return `<div class="photo-thumb-wrap" data-action="edit-photo" data-id="${d.id}" data-pid="${escAttr(pid)}" title="點選查看或修改紅圈標記">
        <img src="${p.dataUrl}" alt="現場相片" loading="lazy" />
        ${p.caption ? `<div class="photo-thumb-cap">${escHtml(p.caption)}</div>` : ''}
        <button type="button" class="photo-thumb-del" data-action="del-photo" data-id="${d.id}" data-pid="${escAttr(pid)}" title="刪除此相片">✕</button>
      </div>`;
    }).filter(Boolean).join('');
    if (!thumbs) return '';
    return `<div class="card-photos-strip">${thumbs}</div>`;
  }

  function renderCards() {
    const listEl = document.getElementById('cardsList');
    const loadMoreWrap = document.getElementById('loadMoreWrap');
    const filtered = getFilteredDefects();
    renderUnitMetaBanner(filtered.length);

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state">
        <div style="font-size:30px;margin-bottom:8px;">📋</div>
        <div style="font-weight:700;font-size:16px;color:#0f172a;margin-bottom:4px;">此篩選條件下沒有項目</div>
        <div style="font-size:13.5px;">可點上方「✕ 清除篩選」、切換其他房間／狀態／判頭，或點右下角「＋新增 Defect」補錄</div>
      </div>`;
      loadMoreWrap.innerHTML = '';
      return;
    }

    const slice = filtered.slice(0, state.renderLimit);
    const showUnitBadge = state.selectedUnit === 'ALL';

    listEl.innerHTML = slice.map(d => {
      const tags = (d.defect ? d.defect.split('、') : ['未註明']).filter(Boolean);
      const tagsHtml = tags.map(t =>
        `<span class="d-tag ${isUrgentDefectTag(t) ? 'urgent' : ''}">${escHtml(t)}</span>`
      ).join('');

      const phrasesHtml = QUICK_PHRASES.map(p =>
        `<button type="button" class="phrase-chip" data-action="phrase" data-id="${d.id}" data-phrase="${escAttr(p)}">+${escHtml(p)}</button>`
      ).join('');

      const tradeOptionsHtml = TRADES.map(tr =>
        `<option value="${escAttr(tr)}" ${d.trade === tr ? 'selected' : ''}>👷 ${escHtml(tr)}</option>`
      ).join('');

      const pCount = getValidPhotoCount(d);

      return `<article class="defect-card" data-status="${escAttr(d.status)}" data-card-id="${d.id}">
        <div class="card-top">
          <div class="card-title-wrap">
            <span class="seq-badge">#${d.id}</span>
            ${showUnitBadge ? `<span class="unit-pill">${escHtml(d.unit)}</span>` : ''}
            ${d.isAdded ? `<span class="added-pill">現場新增</span>` : ''}
            <span class="room-item-title"><span class="room-label">${escHtml(d.room)}</span> · ${escHtml(d.item)}</span>
          </div>
          <div class="card-right-meta">
            <select class="trade-select-mini" data-trade-id="${d.id}" title="負責判頭／工種" aria-label="負責判頭工種">${tradeOptionsHtml}</select>
            <div class="card-right-actions">
              <span class="status-pill" data-status="${escAttr(d.status)}">${escHtml(d.status)}</span>
              <button type="button" class="edit-mini-btn" data-action="edit" data-id="${d.id}" title="編輯項目詳情" aria-label="編輯項目 #${d.id}">✎</button>
            </div>
          </div>
        </div>

        <div class="defect-tags">
          ${tagsHtml}
          ${d.page ? `<span class="page-ref">${escHtml(d.page)}</span>` : ''}
        </div>

        ${buildCeilingSwitchHtml(d)}
        ${buildLongLeadSectionHtml(d)}

        ${d.remark ? `<div class="orig-remark">原報告：${escHtml(d.remark)}</div>` : ''}

        <!-- Primary Walkthrough Action Row: Inspection Passed / Not Passed / Camera / Album -->
        <div class="primary-actions">
          <button type="button" class="act-btn act-done ${d.status === '已執修' ? 'selected' : ''}" aria-pressed="${d.status === '已執修'}" data-action="status" data-id="${d.id}" data-st="已執修">✓ 驗收合格</button>
          <button type="button" class="act-btn act-pmreject ${d.status === '未通過驗收' ? 'selected' : ''}" aria-pressed="${d.status === '未通過驗收'}" data-action="status" data-id="${d.id}" data-st="未通過驗收">⚠ 未通過驗收</button>
          <button type="button" class="act-btn act-camera" data-action="camera" data-id="${d.id}">📷 影相${pCount ? ` (${pCount})` : ''}</button>
          <button type="button" class="act-btn act-album" data-action="album" data-id="${d.id}" title="從手機相簿揀選多張相片" aria-label="從相簿加入相片">相簿</button>
        </div>

        <!-- Secondary Status Row (including Long Lead / External Gondola Scheduling) -->
        <div class="status-actions">
          <button type="button" class="act-btn sub-act act-longlead ${d.status === '待訂料/吊船' ? 'selected' : ''}" aria-pressed="${d.status === '待訂料/吊船'}" data-action="status" data-id="${d.id}" data-st="待訂料/吊船" title="長週期物料訂購或受外牆吊船 (BMU) 排期限制">⏳ 訂料/吊船</button>
          <button type="button" class="act-btn sub-act act-rework ${d.status === '需重執' ? 'selected' : ''}" aria-pressed="${d.status === '需重執'}" data-action="status" data-id="${d.id}" data-st="需重執">✗ 需重執</button>
          <button type="button" class="act-btn sub-act act-review ${d.status === '需覆核' ? 'selected' : ''}" aria-pressed="${d.status === '需覆核'}" data-action="status" data-id="${d.id}" data-st="需覆核">? 待覆檢</button>
          <button type="button" class="act-btn sub-act act-accept ${d.status === '可接受' ? 'selected' : ''}" aria-pressed="${d.status === '可接受'}" data-action="status" data-id="${d.id}" data-st="可接受">— 可接受</button>
          <button type="button" class="act-btn sub-act act-pending ${d.status === '待跟進' ? 'selected' : ''}" aria-pressed="${d.status === '待跟進'}" data-action="status" data-id="${d.id}" data-st="待跟進">↺ 待跟進</button>
        </div>

        ${buildPhotoStripHtml(d)}

        <div class="note-area">
          <div class="note-input-row">
            <input type="text" class="note-input" data-note-id="${d.id}" placeholder="輸入聯合驗收紀錄／工程執修要求（自動印入 Word Site Memo）..." value="${escAttr(d.siteNote || '')}" />
            ${d.doneDate ? `<span class="done-date-badge">完成: ${escHtml(d.doneDate)}</span>` : ''}
          </div>
          <div class="quick-phrases-wrap"><div class="quick-phrases">${phrasesHtml}</div></div>
        </div>
      </article>`;
    }).join('');

    if (filtered.length > state.renderLimit) {
      const remain = filtered.length - state.renderLimit;
      loadMoreWrap.innerHTML = `<button type="button" id="btnLoadMore" class="load-more-btn">載入更多項目（尚有 ${remain} 項）</button>`;
      document.getElementById('btnLoadMore').onclick = () => {
        state.renderLimit += 100;
        renderCards();
      };
    } else {
      loadMoreWrap.innerHTML = '';
    }
  }

  function renderAll() {
    renderHeader();
    renderFilterChips();
    renderCards();
  }

  function updateDefectStatus(id, newStatus) {
    const d = state.defects.find(x => x.id === id);
    if (!d) return;

    const prevStatus = d.status;
    const wasPickerOpen = state.openLongLeadCardId === d.id || (prevStatus === '待訂料/吊船' && !d.longLead && !hasProcurementInfo(d));

    state.lastUndo = {
      type: 'single',
      id: d.id,
      prev: { status: d.status, longLead: d.longLead || '', doneDate: d.doneDate, updatedAt: d.updatedAt }
    };

    d.status = newStatus;
    if (newStatus === '已執修' || newStatus === '可接受') {
      d.doneDate = todayStr();
      if (state.openLongLeadCardId === d.id) state.openLongLeadCardId = null;
    } else {
      d.doneDate = '';
    }

    // When marking as 待訂料/吊船, auto-suggest matching professional category & expand inline picker
    if (newStatus === '待訂料/吊船') {
      state.openLongLeadCardId = d.id;
      if (!d.longLead) {
        const suggested = inferLongLeadCategory(d.item, d.room);
        if (suggested) d.longLead = suggested;
      }
    } else if (state.openLongLeadCardId === d.id) {
      state.openLongLeadCardId = null;
    }

    d.updatedAt = nowTimestamp();

    persistData();
    renderHeader();
    renderFilterChips();

    const needsCardRerender =
      newStatus === '待訂料/吊船' ||
      prevStatus === '待訂料/吊船' ||
      wasPickerOpen ||
      state.sortMode === 'PRIORITY' ||
      state.sortMode === 'LONG_LEAD' ||
      !matchesStatusFilter(d, state.selectedStatus);

    if (needsCardRerender) {
      renderCards();
      if (newStatus === '待訂料/吊船') {
        showToast(`#${d.id} ${d.item} → ${newStatus}${d.longLead ? '（' + d.longLead + '）' : ''}`, true);
      } else if (prevStatus === '待訂料/吊船' && (d.longLead || hasProcurementInfo(d))) {
        showToast(`#${d.id} 已改為「${newStatus}」（長週期分類仍保留，可於卡片內清除）`, true);
      } else {
        showToast(`#${d.id} 已標記「${newStatus}」`, true);
      }
    } else {
      const card = document.querySelector(`.defect-card[data-card-id="${id}"]`);
      if (card) {
        card.setAttribute('data-status', newStatus);
        const pill = card.querySelector('.status-pill');
        if (pill) {
          pill.setAttribute('data-status', newStatus);
          pill.textContent = newStatus;
        }
        card.querySelectorAll('.act-btn[data-st]').forEach(b => {
          const isSel = b.getAttribute('data-st') === newStatus;
          b.classList.toggle('selected', isSel);
          b.setAttribute('aria-pressed', String(isSel));
        });
        const row = card.querySelector('.note-input-row');
        const oldBadge = row.querySelector('.done-date-badge');
        if (oldBadge) oldBadge.remove();
        if (d.doneDate) {
          const span = document.createElement('span');
          span.className = 'done-date-badge';
          span.textContent = `完成: ${d.doneDate}`;
          row.appendChild(span);
        }
      } else {
        renderCards();
      }
      showToast(`#${d.id} 已標記「${newStatus}」`, true);
    }
  }

  // ================= PHOTO CAPTURE, COMPRESSION & MARKUP CANVAS =================

  function compressImageFile(file, maxEdge = 1280, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('讀取相片失敗'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('載入相片失敗'));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxEdge || h > maxEdge) {
            if (w >= h) {
              h = Math.round((h * maxEdge) / w);
              w = maxEdge;
            } else {
              w = Math.round((w * maxEdge) / h);
              h = maxEdge;
            }
          }
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = c.toDataURL('image/jpeg', quality);
          resolve({ dataUrl, width: w, height: h });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleCapturedFiles(defectId, fileList) {
    if (!fileList || !fileList.length) return;
    const d = state.defects.find(x => x.id === defectId);
    if (!d) return;

    const files = Array.from(fileList);
    if (files.length === 1) {
      try {
        showToast('處理相片中...');
        const compressed = await compressImageFile(files[0]);
        openPhotoEditor({
          defectId: d.id,
          photoId: null,
          rawDataUrl: compressed.dataUrl,
          width: compressed.width,
          height: compressed.height,
          strokes: [],
          caption: ''
        });
      } catch (err) {
        alert('讀取相片失敗：' + (err.message || err));
      }
      return;
    }

    // Multiple files chosen from Album: compress & attach all immediately
    showToast(`正在壓縮及儲存 ${files.length} 張相片...`);
    for (const f of files) {
      try {
        const compressed = await compressImageFile(f);
        const pid = 'ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        const photoObj = {
          id: pid,
          defectId: d.id,
          dataUrl: compressed.dataUrl,
          rawDataUrl: null,
          strokes: [],
          caption: '',
          width: compressed.width,
          height: compressed.height,
          createdAt: nowTimestamp()
        };
        await savePhotoToIdb(photoObj);
        d.photoIds.push(pid);
      } catch (_) {}
    }
    d.updatedAt = nowTimestamp();
    persistData(`已附加 ${files.length} 張相片（點縮圖可畫紅圈）`);
    renderAll();
  }

  function openPhotoEditor(opts) {
    const d = state.defects.find(x => x.id === opts.defectId);
    const pe = state.pe;
    pe.defectId = opts.defectId;
    pe.photoId = opts.photoId || null;
    pe.rawDataUrl = opts.rawDataUrl;
    pe.width = opts.width;
    pe.height = opts.height;
    pe.strokes = Array.isArray(opts.strokes) ? JSON.parse(JSON.stringify(opts.strokes)) : [];
    pe.drawing = false;
    pe.currentStroke = null;

    document.getElementById('peTitle').textContent = d
      ? `#${d.id} ${d.unit} ${d.room} · ${d.item}（手指拖拉標示瑕疵）`
      : '標記瑕疵位置';
    document.getElementById('peCaptionInput').value = opts.caption || '';

    const img = new Image();
    img.onload = () => {
      pe.baseImg = img;
      pe.width = img.naturalWidth || img.width;
      pe.height = img.naturalHeight || img.height;
      const canvas = document.getElementById('annotCanvas');
      canvas.width = pe.width;
      canvas.height = pe.height;
      redrawAnnotCanvas();
      document.getElementById('photoEditorModal').classList.remove('hidden');
      syncBodyScrollLock();
    };
    img.src = pe.rawDataUrl;
  }

  function drawSingleStroke(ctx, st, baseScale) {
    const lw = Math.max(4, Math.round(6 * baseScale));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawShape = (strokeColor, width) => {
      ctx.strokeStyle = strokeColor;
      ctx.fillStyle = strokeColor;
      ctx.lineWidth = width;

      if (st.type === 'circle') {
        const cx = (st.x1 + st.x2) / 2;
        const cy = (st.y1 + st.y2) / 2;
        const rx = Math.max(8, Math.abs(st.x2 - st.x1) / 2);
        const ry = Math.max(8, Math.abs(st.y2 - st.y1) / 2);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (st.type === 'arrow') {
        const dx = st.x2 - st.x1;
        const dy = st.y2 - st.y1;
        const len = Math.hypot(dx, dy);
        if (len < 4) return;
        const headLen = Math.max(18, Math.min(44, lw * 4.5));
        const angle = Math.atan2(dy, dx);
        ctx.beginPath();
        ctx.moveTo(st.x1, st.y1);
        ctx.lineTo(st.x2 - headLen * 0.55 * Math.cos(angle), st.y2 - headLen * 0.55 * Math.sin(angle));
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(st.x2, st.y2);
        ctx.lineTo(st.x2 - headLen * Math.cos(angle - Math.PI / 6.5), st.y2 - headLen * Math.sin(angle - Math.PI / 6.5));
        ctx.lineTo(st.x2 - headLen * Math.cos(angle + Math.PI / 6.5), st.y2 - headLen * Math.sin(angle + Math.PI / 6.5));
        ctx.closePath();
        ctx.fill();
      } else if (st.type === 'pen' && st.points && st.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(st.points[0].x, st.points[0].y);
        for (let i = 1; i < st.points.length; i++) {
          ctx.lineTo(st.points[i].x, st.points[i].y);
        }
        ctx.stroke();
      }
    };

    // Thin white contrast halo underneath so red/yellow pops on any dark surface
    drawShape('rgba(255,255,255,0.85)', lw + 3);
    drawShape(st.color || '#ef4444', lw);
    ctx.restore();
  }

  function redrawAnnotCanvas() {
    const pe = state.pe;
    if (!pe.baseImg) return;
    const canvas = document.getElementById('annotCanvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(pe.baseImg, 0, 0, canvas.width, canvas.height);

    const scale = Math.max(canvas.width, canvas.height) / 1000;
    for (const st of pe.strokes) {
      drawSingleStroke(ctx, st, scale);
    }
    if (pe.currentStroke) {
      drawSingleStroke(ctx, pe.currentStroke, scale);
    }
  }

  function canvasCoordsFromEvent(canvas, e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  }

  async function saveAnnotatedPhoto() {
    const pe = state.pe;
    const d = state.defects.find(x => x.id === pe.defectId);
    if (!d || !pe.baseImg) return;

    pe.currentStroke = null;
    redrawAnnotCanvas();
    const canvas = document.getElementById('annotCanvas');
    const finalDataUrl = pe.strokes.length > 0
      ? canvas.toDataURL('image/jpeg', 0.85)
      : pe.rawDataUrl;

    const pid = pe.photoId || ('ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
    const caption = document.getElementById('peCaptionInput').value.trim();

    const photoObj = {
      id: pid,
      defectId: d.id,
      dataUrl: finalDataUrl,
      rawDataUrl: pe.strokes.length > 0 ? pe.rawDataUrl : null,
      strokes: pe.strokes,
      caption,
      width: canvas.width,
      height: canvas.height,
      createdAt: nowTimestamp()
    };

    await savePhotoToIdb(photoObj);
    if (!d.photoIds.includes(pid)) {
      d.photoIds.push(pid);
    }
    // Helpful default during handover: if still 待跟進 when snapping a defect photo, prompt/keep or mark?
    // Keep status untouched if already set, or let user tap 物管未收貨 explicitly; we show helpful toast!
    d.updatedAt = nowTimestamp();
    document.getElementById('photoEditorModal').classList.add('hidden');
    syncBodyScrollLock();
    persistData(`已儲存相片至 #${d.id}（共 ${getValidPhotoCount(d)} 張）`);
    renderAll();
  }

  // ================= SITE MEMO WORD (.DOCX) GENERATOR =================

  function getMemoCandidateItems() {
    const unitScope = document.getElementById('memoUnitScope').value;
    const statusScope = document.getElementById('memoStatusScope').value;
    const tradeScope = document.getElementById('memoTradeScope').value;

    return state.defects.filter(d => {
      if (unitScope === 'CURRENT' && state.selectedUnit !== 'ALL' && d.unit !== state.selectedUnit) {
        return false;
      }
      if (statusScope === 'PM_REJECT') {
        if (d.status !== '未通過驗收') return false;
      } else if (statusScope === 'PM_OR_REWORK') {
        if (d.status !== '未通過驗收' && d.status !== '需重執') return false;
      } else if (statusScope === 'OPEN_WITH_LL') {
        const isTarget =
          d.status === '未通過驗收' ||
          d.status === '需重執' ||
          d.status === '待訂料/吊船' ||
          (Boolean(d.longLead) && d.status !== '已執修' && d.status !== '可接受');
        if (!isTarget) return false;
      } else if (statusScope === 'LONG_LEAD_ONLY') {
        if (!isLongLeadItem(d) || d.status === '已執修' || d.status === '可接受') return false;
      } else if (statusScope === 'GONDOLA_ONLY') {
        if (!isGondolaAffected(d) || d.status === '已執修' || d.status === '可接受') return false;
      } else if (statusScope === 'HAS_PHOTO_OPEN') {
        const hasP = getValidPhotoCount(d) > 0;
        if (!hasP || d.status === '已執修' || d.status === '可接受') return false;
      } else if (statusScope === 'ALL_OPEN') {
        if (d.status === '已執修' || d.status === '可接受') return false;
      }

      if (tradeScope !== 'ALL' && d.trade !== tradeScope) return false;
      return true;
    }).sort((a, b) => compareUnits(a.unit, b.unit) || (a.id - b.id));
  }

  function updateMemoPreviewStats() {
    const items = getMemoCandidateItems();
    let photoCount = 0;
    const byTrade = new Map();
    const units = new Set();

    for (const d of items) {
      if (d.unit) units.add(d.unit);
      const pc = getValidPhotoCount(d);
      photoCount += pc;
      const tr = d.trade || '其他/待定';
      byTrade.set(tr, (byTrade.get(tr) || 0) + 1);
    }

    const box = document.getElementById('memoStatBox');
    const splitBtn = document.getElementById('btnExportSplitZip');
    const tradeScope = document.getElementById('memoTradeScope').value;

    if (items.length === 0) {
      box.innerHTML = '⚠️ 目前篩選條件下沒有符合的項目（請先將待辦項目標記為「⚠ 未通過驗收」或「⏳ 訂料/吊船」，或切換上方狀態條件）。';
      splitBtn.style.display = 'none';
      return;
    }

    const breakdown = Array.from(byTrade.entries()).map(([t, c]) => `${t} (${c}項)`).join(' · ');
    box.innerHTML =
      `<div>✓ 符合條件：<strong>共 ${items.length} 項 Defect</strong> ｜ 內嵌現場相片：<strong>${photoCount} 張</strong> ｜ 涉及 <strong>${units.size} 個單位</strong></div>` +
      `<div style="font-size:12px;color:#334155;margin-top:4px;font-weight:500;">工種分佈：${escHtml(breakdown)}</div>`;

    splitBtn.style.display = (tradeScope === 'ALL' && byTrade.size > 1) ? 'inline-block' : 'none';
  }

  function openMemoModal() {
    const unitSel = document.getElementById('memoUnitScope');
    if (state.selectedUnit === 'ALL') {
      unitSel.value = 'ALL';
      unitSel.options[0].textContent = '只限目前所選單位（目前為全部）';
    } else {
      unitSel.options[0].textContent = `只限目前單位 (${state.selectedUnit})`;
      unitSel.value = 'CURRENT';
    }

    // Smart default status scope based on active filter or recorded items
    const hasUnpassed = state.defects.some(d => d.status === '未通過驗收');
    const hasLongLead = state.defects.some(d => isLongLeadItem(d) && d.status !== '已執修' && d.status !== '可接受');
    const hasRework = state.defects.some(d => d.status === '需重執');
    const hasPhotos = state.defects.some(d => getValidPhotoCount(d) > 0 && d.status !== '已執修');
    const stSel = document.getElementById('memoStatusScope');
    if (state.selectedStatus === 'LONG_LEAD') stSel.value = 'LONG_LEAD_ONLY';
    else if (state.selectedStatus === 'GONDOLA') stSel.value = 'GONDOLA_ONLY';
    else if (hasUnpassed && hasLongLead) stSel.value = 'OPEN_WITH_LL';
    else if (hasUnpassed) stSel.value = 'PM_REJECT';
    else if (hasLongLead) stSel.value = 'LONG_LEAD_ONLY';
    else if (hasPhotos) stSel.value = 'HAS_PHOTO_OPEN';
    else if (hasRework) stSel.value = 'PM_OR_REWORK';
    else stSel.value = 'ALL_OPEN';

    // Populate trade selector
    const trSel = document.getElementById('memoTradeScope');
    trSel.innerHTML = `<option value="ALL">全部判頭／工種（可分拆或合併）</option>` +
      TRADES.map(tr => `<option value="${escAttr(tr)}">${escHtml(tr)}</option>`).join('');
    if (state.selectedTrade !== 'ALL') trSel.value = state.selectedTrade;

    const stamp = todayStr().replace(/-/g, '');
    document.getElementById('memoRefInput').value = `${state.settings.memoRefPrefix || 'PH-SM'}-${stamp}`;
    document.getElementById('memoDueInput').value = todayStr(7);
    document.getElementById('memoFromInput').value = state.settings.memoFrom || state.settings.inspectorName || '啟德澐璟項目執修組';

    const subconDetails = document.getElementById('subconMapDetails');
    if (subconDetails) subconDetails.open = false;

    // Subcontractor company mapping inputs
    const grid = document.getElementById('subconMapGrid');
    grid.innerHTML = TRADES.map(tr =>
      `<label style="font-weight:700;color:#334155;">${escHtml(tr)}</label>
       <input type="text" class="form-control" style="padding:6px 9px;font-size:13px;" data-subcon-trade="${escAttr(tr)}" placeholder="輸入判頭公司名（選填）" value="${escAttr((state.settings.subconNames && state.settings.subconNames[tr]) || '')}" />`
    ).join('');

    updateMemoPreviewStats();
    openModal('memoModal');
  }

  function syncMemoSettingsFromInputs() {
    state.settings.memoFrom = document.getElementById('memoFromInput').value.trim();
    if (!state.settings.subconNames) state.settings.subconNames = {};
    document.querySelectorAll('[data-subcon-trade]').forEach(inp => {
      const tr = inp.getAttribute('data-subcon-trade');
      state.settings.subconNames[tr] = inp.value.trim();
    });
    saveSettings();
  }

  function buildPhotosMapForItems(items) {
    const map = new Map();
    for (const d of items) {
      const arr = (d.photoIds || []).map(pid => state.photoCache.get(pid)).filter(Boolean);
      if (arr.length) map.set(d.id, arr);
    }
    return map;
  }

  function formatSubconRecipient(trade) {
    const company = state.settings.subconNames && state.settings.subconNames[trade];
    if (company) return `${company}（${trade}）`;
    return `${trade}判頭`;
  }

  function isStandaloneApp() {
    return Boolean(
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true
    );
  }

  function isIosDevice() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function triggerAnchorDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 60000);
  }

  function downloadBlob(blob, filename) {
    // In iOS Home Screen Standalone App mode, native Share Sheet allows 1-tap AirDrop / WhatsApp / Save to Files
    if (isIosDevice() && isStandaloneApp() && navigator.canShare && navigator.share) {
      try {
        const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: filename }).catch((err) => {
            if (err && err.name !== 'AbortError') {
              triggerAnchorDownload(blob, filename);
            }
          });
          return;
        }
      } catch (_) {}
    }
    triggerAnchorDownload(blob, filename);
  }

  function buildMemoTitleAndIntro(statusScope, items) {
    if (statusScope === 'LONG_LEAD_ONLY' || statusScope === 'GONDOLA_ONLY') {
      return {
        projectTitle: '項目 Project：啟德 澐璟 (Pano Harbour) — 長週期物料訂購及外牆吊船工序跟進通知',
        introNote: '茲通知貴司，經現場聯合驗收核實，下列項目涉及長週期訂製物料更換（Long Lead Items）或受外牆吊船（BMU / Gondola）高空作業排期限制而尚待完成。請貴司盡快跟進相關物料採購進度，提交預計到場日期及吊船施工排期表，並於具備施工條件後即時安排人員進場更換及通知覆檢：'
      };
    }
    const anyLL = items.some(d => isLongLeadItem(d));
    return {
      projectTitle: '項目 Project：啟德 澐璟 (Pano Harbour) — 單位交接驗收及執修工程通知',
      introNote: anyLL
        ? '茲通知貴司，經現場聯合驗收檢查後，下列項目未達交接驗收標準或尚待專項物料／外牆吊船排期跟進。請貴司按以下清單、專項分類及現場相片標示位置盡快安排執修（如涉及長週期訂料或外牆吊船工序，請同步提交物料到場期及施工排期表），並於完成後通知本組安排覆檢：'
        : '茲通知貴司，經現場聯合驗收檢查後，下列項目仍未達交接驗收標準或尚待執修處理。請貴司按以下清單、工程要求及現場相片標示位置盡快安排技術人員進場執修，並於完成後通知本組安排覆檢：'
    };
  }

  function exportSingleMemoDocx() {
    try {
      syncMemoSettingsFromInputs();
      const items = getMemoCandidateItems();
      if (!items.length) {
        alert('目前篩選條件下沒有符合的項目，請調整篩選條件。');
        return;
      }

      const statusScope = document.getElementById('memoStatusScope').value;
      const tradeScope = document.getElementById('memoTradeScope').value;
      const toName = tradeScope === 'ALL'
        ? Array.from(new Set(items.map(d => formatSubconRecipient(d.trade || '其他/待定')))).join('、')
        : formatSubconRecipient(tradeScope);

      const memoRef = document.getElementById('memoRefInput').value.trim() || `PH-SM-${todayStr().replace(/-/g, '')}`;
      const dueDate = document.getElementById('memoDueInput').value;
      const fromName = document.getElementById('memoFromInput').value.trim();
      const { projectTitle, introNote } = buildMemoTitleAndIntro(statusScope, items);

      const blob = window.DocxEngine.createDocxBlob({
        projectTitle,
        introNote,
        memoRef,
        toName,
        fromName,
        issueDate: todayStr(),
        dueDate,
        items,
        photosByDefectId: buildPhotosMapForItems(items)
      });

      const safeTrade = (tradeScope === 'ALL' ? '綜合判頭' : tradeScope).replace(/[\\/:*?"<>|]/g, '-');
      const unitTag = document.getElementById('memoUnitScope').value === 'CURRENT' && state.selectedUnit !== 'ALL'
        ? `_${state.selectedUnit}`
        : '_多戶';
      const scopeTag = statusScope === 'LONG_LEAD_ONLY' ? '_長週期及吊船專項' : (statusScope === 'GONDOLA_ONLY' ? '_外牆吊船專項' : '');
      const fname = `SiteMemo_${safeTrade}${unitTag}${scopeTag}_${todayStr().replace(/-/g, '')}.docx`;
      downloadBlob(blob, fname);
      showToast(`已生成 Word：${fname}`);
    } catch (err) {
      alert('生成 Word Site Memo 失敗：' + (err.message || err));
    }
  }

  function exportSplitTradesZip() {
    try {
      syncMemoSettingsFromInputs();
      const items = getMemoCandidateItems();
      if (!items.length) {
        alert('目前篩選條件下沒有符合的項目。');
        return;
      }

      const statusScope = document.getElementById('memoStatusScope').value;
      const byTrade = new Map();
      for (const d of items) {
        const tr = d.trade || '其他/待定';
        if (!byTrade.has(tr)) byTrade.set(tr, []);
        byTrade.get(tr).push(d);
      }

      const baseRef = document.getElementById('memoRefInput').value.trim() || `PH-SM-${todayStr().replace(/-/g, '')}`;
      const dueDate = document.getElementById('memoDueInput').value;
      const fromName = document.getElementById('memoFromInput').value.trim();
      const photosMap = buildPhotosMapForItems(items);

      const zipEntries = [];
      let idx = 1;
      for (const [trade, tradeItems] of byTrade.entries()) {
        const subRef = `${baseRef}-${String(idx).padStart(2, '0')}`;
        const { projectTitle, introNote } = buildMemoTitleAndIntro(statusScope, tradeItems);
        const docxBytes = window.DocxEngine.buildSiteMemoDocxBytes({
          projectTitle,
          introNote,
          memoRef: subRef,
          toName: formatSubconRecipient(trade),
          fromName,
          issueDate: todayStr(),
          dueDate,
          items: tradeItems,
          photosByDefectId: photosMap
        });
        const safeTrade = trade.replace(/[\\/:*?"<>|]/g, '-');
        zipEntries.push({
          name: `SiteMemo_${String(idx).padStart(2, '0')}_${safeTrade}_${tradeItems.length}項.docx`,
          data: docxBytes
        });
        idx++;
      }

      const zipBlob = window.DocxEngine.createMultiFileZipBlob(zipEntries);
      const zipName = `澐璟_各判頭分拆SiteMemo_${todayStr().replace(/-/g, '')}.zip`;
      downloadBlob(zipBlob, zipName);
      showToast(`已打包 ${zipEntries.length} 份判頭 Word 檔 (.zip)`);
    } catch (err) {
      alert('打包分拆 Site Memo 失敗：' + (err.message || err));
    }
  }

  // ================= FULL PROJECT + PHOTOS BACKUP (.ZIP) =================

  function exportFullProjectZip() {
    try {
      showToast('正在打包清單及所有高清相片...');
      const entries = [];
      const photoMetaList = [];

      for (const p of state.photoCache.values()) {
        const { bytes, ext } = window.DocxEngine.dataUrlToBytes(p.dataUrl);
        if (!bytes.length) continue;
        const binPath = `internal_photos/${p.id}.${ext}`;
        entries.push({ name: binPath, data: bytes });

        let rawPath = null;
        if (p.rawDataUrl) {
          const rawDecoded = window.DocxEngine.dataUrlToBytes(p.rawDataUrl);
          if (rawDecoded.bytes.length) {
            rawPath = `internal_photos/${p.id}_raw.${rawDecoded.ext}`;
            entries.push({ name: rawPath, data: rawDecoded.bytes });
          }
        }

        photoMetaList.push({
          id: p.id,
          defectId: p.defectId,
          binPath,
          rawPath,
          strokes: p.strokes || [],
          caption: p.caption || '',
          width: p.width,
          height: p.height,
          createdAt: p.createdAt
        });
      }

      // Also output human-readable named JPEGs folder for direct viewing on Windows
      for (const d of state.defects) {
        if (!Array.isArray(d.photoIds) || !d.photoIds.length) continue;
        d.photoIds.forEach((pid, idx) => {
          const p = state.photoCache.get(pid);
          if (!p) return;
          const { bytes, ext } = window.DocxEngine.dataUrlToBytes(p.dataUrl);
          if (!bytes.length) return;
          const safeRoom = (d.room || '位置').replace(/[\\/:*?"<>|\s]/g, '-');
          const safeItem = (d.item || '物件').replace(/[\\/:*?"<>|\s]/g, '-');
          const readableName = `現場相片/${d.unit}_${safeRoom}_${safeItem}_#${d.id}_${idx + 1}.${ext}`;
          entries.push({ name: readableName, data: bytes });
        });
      }

      const manifest = {
        exportedAt: nowTimestamp(),
        version: 7,
        settings: {
          inspectorName: state.settings.inspectorName,
          memoFrom: state.settings.memoFrom,
          memoRefPrefix: state.settings.memoRefPrefix,
          subconNames: state.settings.subconNames
        },
        defects: state.defects,
        photos: photoMetaList
      };

      entries.push({
        name: 'project-backup.json',
        data: JSON.stringify(manifest, null, 2)
      });

      const blob = window.DocxEngine.createMultiFileZipBlob(entries);
      const fname = `澐璟_連相片完整備份_${todayStr().replace(/-/g, '')}.zip`;
      downloadBlob(blob, fname);
      showToast(`已匯出完整包（含 ${photoMetaList.length} 張相片）`);
    } catch (err) {
      alert('匯出完整備份包失敗：' + (err.message || err));
    }
  }

  async function handleFileImport(file) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.zip')) {
        showToast('正在讀取連相片壓縮包...');
        const buf = await file.arrayBuffer();
        const zipMap = await window.DocxEngine.readZipEntries(buf);
        const manifestBytes = zipMap.get('project-backup.json');
        if (!manifestBytes) {
          throw new Error('此 ZIP 並非系統匯出的連相片備份包（找不到 project-backup.json）');
        }
        const manifest = JSON.parse(new TextDecoder('utf-8').decode(manifestBytes));
        if (!Array.isArray(manifest.defects)) throw new Error('備份檔格式不正確');

        if (!confirm(`讀取到 ${manifest.defects.length} 項 Defect 及 ${(manifest.photos || []).length} 張現場相片。\n確定要載入並覆蓋目前本機資料嗎？`)) {
          return;
        }

        await clearAllPhotosInIdb();
        for (const pm of (manifest.photos || [])) {
          const imgBytes = zipMap.get(pm.binPath);
          if (!imgBytes) continue;
          const mime = pm.binPath.endsWith('.png') ? 'image/png' : 'image/jpeg';
          const dataUrl = `data:${mime};base64,` + window.DocxEngine.bytesToBase64(imgBytes);
          let rawDataUrl = null;
          if (pm.rawPath && zipMap.has(pm.rawPath)) {
            const rBytes = zipMap.get(pm.rawPath);
            const rMime = pm.rawPath.endsWith('.png') ? 'image/png' : 'image/jpeg';
            rawDataUrl = `data:${rMime};base64,` + window.DocxEngine.bytesToBase64(rBytes);
          }
          await savePhotoToIdb({
            id: pm.id,
            defectId: pm.defectId,
            dataUrl,
            rawDataUrl,
            strokes: pm.strokes || [],
            caption: pm.caption || '',
            width: pm.width,
            height: pm.height,
            createdAt: pm.createdAt || ''
          });
        }

        if (manifest.settings) {
          Object.assign(state.settings, manifest.settings);
          if (state.settings.subconNames) {
            const sn = state.settings.subconNames;
            if (!sn['機電/水喉/潔具'] && (sn['機電/水喉'] || sn['水喉/潔具'])) {
              sn['機電/水喉/潔具'] = sn['機電/水喉'] || sn['水喉/潔具'];
            }
          }
          saveSettings();
        }
        state.defects = await mergeSavedWithV7Master(manifest.defects);
        state.settings.schemaVersion = DATA_SCHEMA_VERSION;
        saveSettings();
        persistData(`成功還原並同步至 ${state.defects.length} 項資料及 ${state.photoCache.size} 張相片`);
        renderAll();
        closeModal('menuModal');
        return;
      }

      let imported = null;
      if (lower.endsWith('.json')) {
        const text = await file.text();
        const data = JSON.parse(text);
        const arr = Array.isArray(data) ? data : data.defects;
        if (!Array.isArray(arr)) throw new Error('JSON 格式不正確');
        imported = arr.map(normalizeRecord);
      } else if (lower.endsWith('.xlsx')) {
        const buf = await file.arrayBuffer();
        const arr = await window.XlsxEngine.parseXlsxFile(buf);
        imported = arr.map(normalizeRecord);
      } else {
        alert('請選擇 .zip、.xlsx 或 .json 檔案');
        return;
      }

      if (!imported || !imported.length) {
        alert('檔案內沒有找到任何 Defect 資料');
        return;
      }
      if (!confirm(`讀取到 ${imported.length} 項 Defect 資料。\n如為舊版 20 戶備份，系統會自動合併新增的 10 戶並保留你所有已紀錄狀態。\n確定要載入嗎？`)) {
        return;
      }
      state.defects = await mergeSavedWithV7Master(imported);
      state.settings.schemaVersion = DATA_SCHEMA_VERSION;
      saveSettings();
      persistData(`成功匯入並同步共 ${state.defects.length} 項資料`);
      renderAll();
      closeModal('menuModal');
    } catch (err) {
      alert('匯入失敗：' + (err.message || err));
    }
  }

  // ================= MODALS: UNIT PICKER, DEFECT FORM, SUMMARY =================

  function openUnitModal() {
    const units = getSortedUnits();
    const byUnit = new Map();
    for (const u of units) byUnit.set(u, { total: 0, done: 0, ll: 0, bad: 0, photos: 0 });
    for (const d of state.defects) {
      if (!byUnit.has(d.unit)) continue;
      const s = byUnit.get(d.unit);
      s.total++;
      if (d.status === '已執修' || d.status === '可接受') s.done++;
      else if (d.status === '待訂料/吊船') s.ll++;
      else if (d.status === '未通過驗收' || d.status === '需重執') s.bad++;
      s.photos += getValidPhotoCount(d);
    }

    const t1 = units.filter(u => u.startsWith('T1-'));
    const t2 = units.filter(u => u.startsWith('T2-'));
    const t3a = units.filter(u => u.startsWith('T3A-'));
    const others = units.filter(u => !u.startsWith('T1-') && !u.startsWith('T2-') && !u.startsWith('T3A-'));

    const totalAll = state.defects.length;
    const doneAll = state.defects.filter(d => d.status === '已執修' || d.status === '可接受').length;
    const pctAll = totalAll ? Math.round((doneAll / totalAll) * 100) : 0;

    function renderGroup(title, arr) {
      if (!arr.length) return '';
      return `<div class="tower-heading">${escHtml(title)} (${arr.length} 戶)</div>
      <div class="unit-grid">
        ${arr.map(u => {
          const s = byUnit.get(u);
          const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
          const llPct = s.total ? (s.ll / s.total) * 100 : 0;
          const badPct = s.total ? (s.bad / s.total) * 100 : 0;
          return `<button type="button" class="unit-tile ${state.selectedUnit === u ? 'active' : ''}" data-pick-unit="${escAttr(u)}">
            <div class="unit-tile-top">
              <span>${escHtml(u)}</span>
              <span style="font-size:12px;color:${pct === 100 ? '#059669' : '#475569'};">${pct}%</span>
            </div>
            <div class="unit-tile-sub">
              <span>已驗收 ${s.done}/${s.total}</span>
              ${s.bad > 0 ? `<span style="color:#be123c;font-weight:700;">未過 ${s.bad}</span>` : (s.ll > 0 ? `<span style="color:#4338ca;font-weight:700;">⏳${s.ll}</span>` : (s.photos > 0 ? `<span>📷${s.photos}</span>` : ''))}
            </div>
            <div class="mini-bar">
              <div class="mini-bar-done" style="width:${pct}%"></div>
              <div class="mini-bar-longlead" style="width:${llPct}%"></div>
              <div class="mini-bar-rework" style="width:${badPct}%"></div>
            </div>
          </button>`;
        }).join('')}
      </div>`;
    }

    document.getElementById('unitModalBody').innerHTML = `
      <button type="button" class="unit-tile ${state.selectedUnit === 'ALL' ? 'active' : ''}" data-pick-unit="ALL" style="width:100%;margin-bottom:10px;">
        <div class="unit-tile-top">
          <span>🏢 全部單位總覽 (${units.length} 戶)</span>
          <span>${doneAll}/${totalAll} (${pctAll}%)</span>
        </div>
      </button>
      ${renderGroup('Tower 1 (第 1 座)', t1)}
      ${renderGroup('Tower 2 (第 2 座)', t2)}
      ${renderGroup('Tower 3A (第 3A 座)', t3a)}
      ${renderGroup('其他單位', others)}
    `;
    openModal('unitModal');
  }

  function openDefectFormModal(editId) {
    state.editingId = editId || null;
    const isEdit = state.editingId != null;
    const existing = isEdit ? state.defects.find(d => d.id === state.editingId) : null;

    document.getElementById('defectModalTitle').textContent = isEdit
      ? `編輯 Defect #${existing.id}`
      : '現場新增聯合驗收／Defect 項目';

    const units = getSortedUnits();
    const defaultUnit = isEdit
      ? existing.unit
      : (state.selectedUnit !== 'ALL' ? state.selectedUnit : (units[0] || 'T1-35A'));

    const unitRooms = Array.from(new Set(
      state.defects.filter(d => d.unit === defaultUnit).map(d => d.room).filter(Boolean)
    ));
    const defaultRoom = isEdit
      ? existing.room
      : (state.selectedRoom !== 'ALL' ? state.selectedRoom : (unitRooms[0] || '客廳'));

    state.addSelectedDefects = new Set(
      isEdit && existing.defect
        ? existing.defect.split('、').map(s => s.trim()).filter(Boolean)
        : []
    );
    state.addSelectedLongLead = new Set(
      isEdit && existing.longLead
        ? parseLongLeadTags(existing.longLead)
        : []
    );

    document.getElementById('fTrade').innerHTML = TRADES.map(tr =>
      `<option value="${escAttr(tr)}">${escHtml(tr)}</option>`
    ).join('');

    document.getElementById('fUnit').value = defaultUnit;
    document.getElementById('fRoom').value = defaultRoom;
    document.getElementById('fItem').value = isEdit ? existing.item : '';
    document.getElementById('fTrade').value = isEdit ? (existing.trade || inferTrade(existing.item, existing.room)) : (state.selectedTrade !== 'ALL' ? state.selectedTrade : '油漆');
    document.getElementById('fDefect').value = isEdit ? existing.defect : '';
    document.getElementById('fStatus').value = isEdit ? existing.status : (state.selectedStatus === 'LONG_LEAD' || state.selectedStatus === 'GONDOLA' ? '待訂料/吊船' : '未通過驗收');
    document.getElementById('fLongLead').value = isEdit ? (existing.longLead || '') : '';
    document.getElementById('fCustomLongLead').value = '';
    document.getElementById('fOrderStatus').value = isEdit ? (existing.orderStatus || '') : '';
    document.getElementById('fOrderDate').value = isEdit ? (existing.orderDate || '') : '';
    document.getElementById('fEtaDate').value = isEdit ? (existing.etaDate || '') : '';
    document.getElementById('fActualDate').value = isEdit ? (existing.actualDate || '') : '';
    document.getElementById('fSupplierNote').value = isEdit ? (existing.supplierNote || '') : '';
    document.getElementById('fRemark').value = isEdit ? existing.remark : '';
    document.getElementById('fSiteNote').value = isEdit ? (existing.siteNote || '') : '';

    document.getElementById('unitDatalist').innerHTML = units.map(u => `<option value="${escAttr(u)}"></option>`).join('');
    renderRoomQuickChips(defaultUnit);
    renderItemQuickChips();
    renderDefectQuickChips();
    renderLongLeadQuickChips();

    document.getElementById('btnSaveAndPhoto').style.display = isEdit ? 'none' : 'inline-block';
    document.getElementById('btnDeleteDefect').style.display = (isEdit && existing.isAdded) ? 'inline-block' : 'none';

    openModal('defectModal');
  }

  function renderRoomQuickChips(unitName) {
    const rooms = Array.from(new Set(
      state.defects.filter(d => d.unit === unitName).map(d => d.room).filter(Boolean)
    ));
    const fallback = ['客廳', '廚房/開放式廚房', '客廁/洗手間', '主人房', '主人浴室', '房間', '露台', '工作平台'];
    const list = rooms.length ? rooms : fallback;
    const cur = document.getElementById('fRoom').value.trim();
    document.getElementById('roomPickChips').innerHTML = list.map(r =>
      `<button type="button" class="pick-chip ${cur === r ? 'selected' : ''}" data-pick-froom="${escAttr(r)}">${escHtml(r)}</button>`
    ).join('');
  }

  function renderItemQuickChips() {
    const cur = document.getElementById('fItem').value.trim();
    document.getElementById('itemPickChips').innerHTML = COMMON_ITEMS.map(it =>
      `<button type="button" class="pick-chip ${cur === it ? 'selected' : ''}" data-pick-fitem="${escAttr(it)}">${escHtml(it)}</button>`
    ).join('');
  }

  function renderDefectQuickChips() {
    document.getElementById('defectPickChips').innerHTML = COMMON_DEFECTS.map(df =>
      `<button type="button" class="pick-chip ${state.addSelectedDefects.has(df) ? 'selected' : ''}" data-pick-fdefect="${escAttr(df)}">${escHtml(df)}</button>`
    ).join('');
  }

  function renderLongLeadQuickChips() {
    const el = document.getElementById('longLeadPickChips');
    if (!el) return;
    const allCats = getAllLongLeadCategories(Array.from(state.addSelectedLongLead));
    el.innerHTML = allCats.map(cat =>
      `<button type="button" class="pick-chip ${state.addSelectedLongLead.has(cat) ? 'selected' : ''}" data-pick-flonglead="${escAttr(cat)}">${isBmuCategory(cat) ? '🏗 ' : '⏳ '}${escHtml(cat)}</button>`
    ).join('');
    const clearBtn = document.getElementById('btnClearModalLongLead');
    if (clearBtn) {
      clearBtn.style.display = state.addSelectedLongLead.size > 0 ? 'inline-flex' : 'none';
    }
  }

  function saveDefectForm(openCameraImmediately) {
    const unit = document.getElementById('fUnit').value.trim().toUpperCase();
    const room = document.getElementById('fRoom').value.trim() || '未分類';
    let item = document.getElementById('fItem').value.trim();
    if (item === '天花' && isBalconyOrUP(room)) {
      item = '鋁片天花';
    }
    const trade = document.getElementById('fTrade').value || inferTrade(item, room);
    const defect = document.getElementById('fDefect').value.trim() || '其他';
    const status = document.getElementById('fStatus').value;

    // Also absorb any un-added text remaining in fCustomLongLead
    const pendingCustom = document.getElementById('fCustomLongLead').value.trim();
    let llTags = parseLongLeadTags(document.getElementById('fLongLead').value);
    if (pendingCustom) {
      for (const ct of parseLongLeadTags(pendingCustom)) {
        if (!llTags.includes(ct)) llTags.push(ct);
      }
    }
    let longLead = llTags.join('、');
    if (status === '待訂料/吊船' && !longLead) {
      longLead = inferLongLeadCategory(item, room);
    }

    let orderStatus = document.getElementById('fOrderStatus').value;
    const orderDate = document.getElementById('fOrderDate').value;
    const etaDate = document.getElementById('fEtaDate').value;
    const actualDate = document.getElementById('fActualDate').value;
    const supplierNote = document.getElementById('fSupplierNote').value.trim();
    if (actualDate && (!orderStatus || /^(待|已落單|船運)/.test(orderStatus))) {
      orderStatus = /吊船|BMU/i.test(longLead) ? '已到貨（待吊船排期）' : '已到貨（待安排安裝）';
    }

    const remark = document.getElementById('fRemark').value.trim();
    const siteNote = document.getElementById('fSiteNote').value.trim();

    if (!unit) {
      alert('請輸入或選擇「單位」（例如 T1-35A）');
      return;
    }
    if (!item) {
      alert('請輸入或點選「物件／項目」（例如 牆身、地磚、門鎖）');
      return;
    }

    if (state.editingId != null) {
      const target = state.defects.find(d => d.id === state.editingId);
      if (target) {
        target.unit = unit;
        target.room = room;
        target.item = item;
        target.trade = trade;
        target.defect = defect;
        target.status = status;
        target.longLead = longLead;
        target.orderStatus = orderStatus;
        target.orderDate = orderDate;
        target.etaDate = etaDate;
        target.actualDate = actualDate;
        target.supplierNote = supplierNote;
        target.remark = remark;
        target.siteNote = siteNote;
        target.doneDate = (status === '已執修' || status === '可接受') ? (target.doneDate || todayStr()) : '';
        target.updatedAt = nowTimestamp();
        persistData(`已更新 #${target.id}`);
      }
      closeModal('defectModal');
      renderAll();
      return;
    }

    const maxId = state.defects.reduce((m, d) => Math.max(m, Number(d.id) || 0), 0);
    const newId = maxId + 1;
    const newRec = {
      id: newId,
      unit,
      date: todayStr(),
      inspector: state.settings.inspectorName || '聯合驗收補錄',
      room,
      item,
      trade,
      defect,
      remark,
      status,
      longLead,
      orderStatus,
      orderDate,
      etaDate,
      actualDate,
      supplierNote,
      doneDate: (status === '已執修' || status === '可接受') ? todayStr() : '',
      page: '現場新增',
      siteNote,
      updatedAt: nowTimestamp(),
      isAdded: true,
      photoIds: []
    };

    state.defects.unshift(newRec);
    state.selectedUnit = unit;
    if (state.selectedRoom !== 'ALL' && state.selectedRoom !== room) {
      state.selectedRoom = room;
    }
    closeModal('defectModal');
    persistData(`已新增 #${newId} (${unit} ${room} · ${item})`);
    renderAll();

    if (openCameraImmediately) {
      state.activeCameraDefectId = newId;
      document.getElementById('hiddenCameraInput').click();
    }
  }

  function triggerXlsxDownload(onlyCurrentUnit) {
    try {
      const units = getSortedUnits();
      const rowsToExport = onlyCurrentUnit && state.selectedUnit !== 'ALL'
        ? state.defects.filter(d => d.unit === state.selectedUnit)
        : [...state.defects].sort((a, b) => (a.id - b.id));

      const unitList = onlyCurrentUnit && state.selectedUnit !== 'ALL'
        ? [state.selectedUnit]
        : units;

      const blob = window.XlsxEngine.exportDefectsToXlsx(rowsToExport, unitList);
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
      const scope = (onlyCurrentUnit && state.selectedUnit !== 'ALL') ? `_${state.selectedUnit}` : `_全${units.length}戶`;
      const filename = `澐璟_交接驗收Defect清單${scope}_${stamp}.xlsx`;
      downloadBlob(blob, filename);
      showToast(`已匯出 ${filename}`);
    } catch (err) {
      alert('匯出 Excel 失敗：' + (err.message || err));
    }
  }

  function openSummaryModal() {
    const units = getSortedUnits();
    const map = new Map();
    for (const u of units) map.set(u, { total: 0, unpassed: 0, longLead: 0, rework: 0, open: 0, done: 0, photos: 0 });
    for (const d of state.defects) {
      if (!map.has(d.unit)) map.set(d.unit, { total: 0, unpassed: 0, longLead: 0, rework: 0, open: 0, done: 0, photos: 0 });
      const s = map.get(d.unit);
      s.total++;
      if (d.status === '已執修' || d.status === '可接受') s.done++;
      else if (d.status === '待訂料/吊船') s.longLead++;
      else if (d.status === '未通過驗收') s.unpassed++;
      else if (d.status === '需重執') s.rework++;
      else s.open++;
      s.photos += getValidPhotoCount(d);
    }

    let gTotal = 0, gUn = 0, gLl = 0, gRw = 0, gDone = 0, gPh = 0;
    let rowsHtml = '';
    for (const [u, s] of map.entries()) {
      gTotal += s.total; gUn += s.unpassed; gLl += s.longLead; gRw += s.rework; gDone += s.done; gPh += s.photos;
      const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
      rowsHtml += `<tr data-jump-unit="${escAttr(u)}" style="cursor:pointer;">
        <td class="col-unit"><span style="color:#1e40af;text-decoration:underline;">${escHtml(u)}</span></td>
        <td>${s.total}</td>
        <td style="color:${s.unpassed ? '#be123c' : 'inherit'};font-weight:${s.unpassed ? '700' : '400'};">${s.unpassed}</td>
        <td style="color:${s.longLead ? '#4338ca' : 'inherit'};font-weight:${s.longLead ? '700' : '400'};">${s.longLead}</td>
        <td style="color:${s.rework ? '#c2410c' : 'inherit'};font-weight:${s.rework ? '700' : '400'};">${s.rework}</td>
        <td>${s.photos || 0}</td>
        <td style="color:#047857;font-weight:700;">${s.done}</td>
        <td><strong>${pct}%</strong></td>
      </tr>`;
    }
    const gPct = gTotal ? Math.round((gDone / gTotal) * 100) : 0;

    document.getElementById('summaryModalBody').innerHTML = `
      <div style="margin-bottom:10px;font-size:12.5px;color:#475569;">點選任何單位名稱可直接跳至該單位：</div>
      <div class="summary-table-wrap">
        <table class="summary-table">
          <thead>
            <tr>
              <th>單位</th><th>總數</th><th>未過</th><th>訂料/吊船</th><th>重執</th><th>📷相</th><th>已驗</th><th>進度</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot>
            <tr style="background:#f8fafc;font-weight:700;">
              <td class="col-unit">總計(${map.size}戶)</td>
              <td>${gTotal}</td>
              <td style="color:#be123c;">${gUn}</td>
              <td style="color:#4338ca;">${gLl}</td>
              <td>${gRw}</td>
              <td>${gPh}</td>
              <td>${gDone}</td>
              <td>${gPct}%</td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
    openModal('summaryModal');
  }

  function batchMarkCurrentFilterDone() {
    const filtered = getFilteredDefects().filter(d => d.status !== '已執修' && d.status !== '可接受');
    if (!filtered.length) {
      showToast('目前篩選範圍沒有未完成項目');
      return;
    }
    const scopeParts = [state.selectedUnit === 'ALL' ? '全部單位' : state.selectedUnit];
    if (state.selectedRoom !== 'ALL') scopeParts.push(state.selectedRoom);
    if (state.selectedTrade !== 'ALL') scopeParts.push(state.selectedTrade);
    if (state.searchQuery.trim()) scopeParts.push(`搜尋「${state.searchQuery.trim()}」`);
    const scopeText = scopeParts.join(' · ');

    if (!confirm(`確定要將目前篩選範圍（${scopeText}）共 ${filtered.length} 項全部標記為「✓ 已執修」嗎？\n（操作後可點頂部提示列的「復原」鍵一鍵撤銷）`)) {
      return;
    }
    state.lastUndo = {
      type: 'batch',
      items: filtered.map(d => ({
        id: d.id,
        prev: { status: d.status, doneDate: d.doneDate, updatedAt: d.updatedAt }
      }))
    };
    const td = todayStr();
    const ts = nowTimestamp();
    for (const d of filtered) {
      d.status = '已執修';
      d.doneDate = td;
      d.updatedAt = ts;
    }
    persistData();
    renderAll();
    showToast(`已批量標記驗收完成 ${filtered.length} 項`, true);
  }

  function isAppLocked() {
    if (!state.settings.pinEnabled) return false;
    return localStorage.getItem(UNLOCK_KEY) !== state.settings.pinHash;
  }

  function checkLockScreen() {
    const overlay = document.getElementById('lockOverlay');
    if (!isAppLocked()) {
      overlay.classList.add('hidden');
      syncBodyScrollLock();
      return false;
    }
    // Avoid rendering sensitive defect list behind the lock screen
    const cardsList = document.getElementById('cardsList');
    if (cardsList) cardsList.innerHTML = '';
    const loadMoreWrap = document.getElementById('loadMoreWrap');
    if (loadMoreWrap) loadMoreWrap.innerHTML = '';
    overlay.classList.remove('hidden');
    syncBodyScrollLock();
    setTimeout(() => {
      const inp = document.getElementById('pinInput');
      if (inp) inp.focus();
    }, 80);
    return true;
  }

  function bindEvents() {
    // Lock form
    document.getElementById('lockForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = document.getElementById('pinInput').value;
      if (hashPin(val) === state.settings.pinHash) {
        localStorage.setItem(UNLOCK_KEY, state.settings.pinHash);
        document.getElementById('pinInput').value = '';
        document.getElementById('lockErr').textContent = '';
        document.getElementById('lockOverlay').classList.add('hidden');
        syncBodyScrollLock();
        renderAll();
      } else {
        document.getElementById('lockErr').textContent = '密碼不正確，請重試';
        document.getElementById('pinInput').select();
      }
    });

    // Header actions
    document.getElementById('btnPickUnit').addEventListener('click', openUnitModal);
    document.getElementById('btnOpenMemo').addEventListener('click', openMemoModal);
    document.getElementById('btnQuickExport').addEventListener('click', () => triggerXlsxDownload(false));
    document.getElementById('btnOpenSummary').addEventListener('click', openSummaryModal);
    document.getElementById('btnOpenMenu').addEventListener('click', () => {
      document.getElementById('inspectorNameInput').value = state.settings.inspectorName || '';
      document.getElementById('togglePinCheck').checked = Boolean(state.settings.pinEnabled);
      document.getElementById('shareUrlBox').value = window.location.href;
      updateStandaloneAppUi();
      openModal('menuModal');
    });

    // Standalone PWA / iOS Home Screen App Install & Update bindings
    const btnInstallApp = document.getElementById('btnInstallApp');
    if (btnInstallApp) {
      btnInstallApp.addEventListener('click', () => {
        openModal('installAppModal');
      });
    }
    const btnMenuOpenInstall = document.getElementById('btnMenuOpenInstall');
    if (btnMenuOpenInstall) {
      btnMenuOpenInstall.addEventListener('click', () => {
        closeModal('menuModal');
        openModal('installAppModal');
      });
    }
    const btnBackupBeforeInstall = document.getElementById('btnBackupBeforeInstall');
    if (btnBackupBeforeInstall) {
      btnBackupBeforeInstall.addEventListener('click', exportFullProjectZip);
    }
    const btnNativeInstallPrompt = document.getElementById('btnNativeInstallPrompt');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (btnNativeInstallPrompt) btnNativeInstallPrompt.style.display = 'block';
    });
    if (btnNativeInstallPrompt) {
      btnNativeInstallPrompt.addEventListener('click', async () => {
        if (!state.deferredInstallPrompt) return;
        state.deferredInstallPrompt.prompt();
        try {
          const choice = await state.deferredInstallPrompt.userChoice;
          if (choice && choice.outcome === 'accepted') {
            closeModal('installAppModal');
            showToast('已開始安裝「澐璟執修」App');
          }
        } catch (_) {}
        state.deferredInstallPrompt = null;
        btnNativeInstallPrompt.style.display = 'none';
      });
    }
    window.addEventListener('appinstalled', () => {
      state.deferredInstallPrompt = null;
      updateStandaloneAppUi();
      showToast('✓ 已安裝至主畫面');
    });
    const btnCheckAppUpdate = document.getElementById('btnCheckAppUpdate');
    if (btnCheckAppUpdate) {
      btnCheckAppUpdate.addEventListener('click', async () => {
        if (!navigator.onLine) {
          showToast('目前處於離線狀態，請連線後再檢查更新');
          return;
        }
        showToast('正在向伺服器同步最新版本（你的驗收紀錄與相片會 100% 保留）...');
        try {
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            for (const r of regs) {
              await r.update();
              if (r.waiting) r.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
          }
        } catch (_) {}
        setTimeout(() => window.location.reload(), 450);
      });
    }

    // Filter chips + horizontal scroll arrows, mouse-wheel, mouse-drag & wrap toggle
    ['roomChipsRow', 'statusChipsRow', 'tradeChipsRow'].forEach((rid) => {
      const rowEl = document.getElementById(rid);
      setupDesktopHorizontalScroll(rowEl, () => updateChipRowNavArrows(rid));
    });
    document.querySelectorAll('[data-chip-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-chip-nav');
        const dir = Number(btn.getAttribute('data-dir')) || 1;
        const row = document.getElementById(targetId);
        if (!row) return;
        const step = Math.max(180, Math.round(row.clientWidth * 0.65));
        row.scrollBy({ left: dir * step, behavior: 'smooth' });
        setTimeout(() => updateChipRowNavArrows(targetId), 260);
      });
    });
    window.addEventListener('resize', updateAllChipNavArrows);

    const btnToggleFilterWrap = document.getElementById('btnToggleFilterWrap');
    if (btnToggleFilterWrap) {
      btnToggleFilterWrap.addEventListener('click', () => {
        state.filterExpanded = !state.filterExpanded;
        const shell = document.getElementById('filterShell');
        if (shell) shell.classList.toggle('is-expanded', state.filterExpanded);
        const fi = document.getElementById('filterInner');
        if (fi) fi.classList.toggle('expanded-wrap', state.filterExpanded);
        btnToggleFilterWrap.textContent = state.filterExpanded ? '⤡ 收起單行' : '⤢ 展開選項';
        btnToggleFilterWrap.setAttribute('aria-expanded', String(state.filterExpanded));
        updateAllChipNavArrows();
      });
    }

    const sortSelect = document.getElementById('sortSelect');
    if (sortSelect) {
      sortSelect.addEventListener('change', (e) => {
        state.sortMode = e.target.value || 'DEFAULT';
        state.renderLimit = 80;
        renderCards();
      });
    }

    const unitMetaBanner = document.getElementById('unitMetaBanner');
    if (unitMetaBanner) {
      unitMetaBanner.addEventListener('click', (e) => {
        if (!e.target.closest('#btnResetFilters')) return;
        state.selectedRoom = 'ALL';
        state.selectedStatus = 'ALL';
        state.selectedTrade = 'ALL';
        state.searchQuery = '';
        state.sortMode = 'DEFAULT';
        state.renderLimit = 80;
        const sInp = document.getElementById('searchInput');
        if (sInp) sInp.value = '';
        const sClr = document.getElementById('searchClear');
        if (sClr) sClr.style.display = 'none';
        const sSel = document.getElementById('sortSelect');
        if (sSel) sSel.value = 'DEFAULT';
        renderAll();
        showToast('已清除全部篩選條件');
      });
    }

    document.getElementById('roomChipsRow').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-room]');
      if (!btn) return;
      state.selectedRoom = btn.getAttribute('data-room');
      state.renderLimit = 80;
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.getElementById('statusChipsRow').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-status-filter]');
      if (!btn) return;
      state.selectedStatus = btn.getAttribute('data-status-filter');
      state.renderLimit = 80;
      renderAll();
    });
    document.getElementById('tradeChipsRow').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-trade-filter]');
      if (!btn) return;
      state.selectedTrade = btn.getAttribute('data-trade-filter');
      state.renderLimit = 80;
      renderAll();
    });

    // Search
    const searchInput = document.getElementById('searchInput');
    const searchClear = document.getElementById('searchClear');
    searchInput.addEventListener('input', () => {
      state.searchQuery = searchInput.value;
      state.renderLimit = 80;
      searchClear.style.display = state.searchQuery ? 'block' : 'none';
      renderCards();
    });
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      state.searchQuery = '';
      searchClear.style.display = 'none';
      renderCards();
    });

    document.getElementById('btnBatchDone').addEventListener('click', batchMarkCurrentFilterDone);

    // Camera & Album hidden inputs
    const camInp = document.getElementById('hiddenCameraInput');
    const albInp = document.getElementById('hiddenAlbumInput');
    camInp.addEventListener('change', (e) => {
      if (state.activeCameraDefectId != null && e.target.files && e.target.files.length) {
        handleCapturedFiles(state.activeCameraDefectId, e.target.files);
      }
      e.target.value = '';
    });
    albInp.addEventListener('change', (e) => {
      if (state.activeCameraDefectId != null && e.target.files && e.target.files.length) {
        handleCapturedFiles(state.activeCameraDefectId, e.target.files);
      }
      e.target.value = '';
    });

    // Card actions delegation + desktop wheel horizontal scroll on quick-phrases
    const cardsList = document.getElementById('cardsList');
    cardsList.addEventListener('wheel', (e) => {
      const qp = e.target.closest('.quick-phrases');
      if (!qp || qp.scrollWidth <= qp.clientWidth + 2) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        qp.scrollLeft += e.deltaY;
      }
    }, { passive: false });
    cardsList.addEventListener('click', async (e) => {
      const actEl = e.target.closest('[data-action]');
      if (!actEl) return;
      const action = actEl.getAttribute('data-action');
      const id = Number(actEl.getAttribute('data-id'));

      if (action === 'status') {
        updateDefectStatus(id, actEl.getAttribute('data-st'));
      } else if (action === 'camera') {
        state.activeCameraDefectId = id;
        camInp.click();
      } else if (action === 'album') {
        state.activeCameraDefectId = id;
        albInp.click();
      } else if (action === 'edit') {
        openDefectFormModal(id);
      } else if (action === 'edit-photo') {
        const pid = actEl.getAttribute('data-pid');
        const p = state.photoCache.get(pid);
        if (!p) return;
        openPhotoEditor({
          defectId: id,
          photoId: p.id,
          rawDataUrl: p.rawDataUrl || p.dataUrl,
          width: p.width,
          height: p.height,
          strokes: p.rawDataUrl ? (p.strokes || []) : [],
          caption: p.caption || ''
        });
      } else if (action === 'del-photo') {
        e.stopPropagation();
        const pid = actEl.getAttribute('data-pid');
        if (!confirm('確定要刪除此張相片嗎？')) return;
        const d = state.defects.find(x => x.id === id);
        if (d) {
          d.photoIds = (d.photoIds || []).filter(x => x !== pid);
          d.updatedAt = nowTimestamp();
        }
        await deletePhotoFromIdb(pid);
        persistData('已刪除相片');
        renderAll();
      } else if (action === 'set-ceiling') {
        const ctype = actEl.getAttribute('data-ctype');
        const d = state.defects.find(x => x.id === id);
        if (!d || !ctype) return;
        d.item = ctype;
        d.trade = inferTrade(ctype, d.room);
        d.updatedAt = nowTimestamp();
        persistData(`#${d.id} 已設為「${ctype}」（${d.trade}）`);
        renderAll();
      } else if (action === 'split-ceiling') {
        const idx = state.defects.findIndex(x => x.id === id);
        if (idx < 0) return;
        const d = state.defects[idx];
        d.item = '鋁片天花';
        d.trade = inferTrade('鋁片天花', d.room);
        d.updatedAt = nowTimestamp();

        const maxId = state.defects.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0);
        const clone = {
          ...d,
          id: maxId + 1,
          item: '油漆天花',
          trade: '油漆',
          page: d.page ? `${d.page} (拆分)` : '現場拆分',
          isAdded: true,
          photoIds: [],
          updatedAt: nowTimestamp()
        };
        state.defects.splice(idx + 1, 0, clone);
        persistData(`已拆分為 #${d.id} 鋁片天花 及 #${clone.id} 油漆天花`);
        renderAll();
      } else if (action === 'toggle-ll-picker') {
        state.openLongLeadCardId = (state.openLongLeadCardId === id) ? null : id;
        renderCards();
      } else if (action === 'close-ll-picker') {
        state.openLongLeadCardId = null;
        renderCards();
      } else if (action === 'toggle-ll-cat') {
        const cat = actEl.getAttribute('data-ll');
        const d = state.defects.find(x => x.id === id);
        if (!d || !cat) return;
        const set = new Set(parseLongLeadTags(d.longLead));
        if (set.has(cat)) set.delete(cat);
        else set.add(cat);
        d.longLead = Array.from(set).join('、');
        d.updatedAt = nowTimestamp();
        persistData(d.longLead ? `#${d.id} 已設定：${d.longLead}` : `#${d.id} 已清除專項分類`);
        renderHeader();
        renderFilterChips();
        renderCards();
      } else if (action === 'add-custom-ll') {
        const d = state.defects.find(x => x.id === id);
        const inp = cardsList.querySelector(`input[data-ll-custom-input="${id}"]`);
        if (!d || !inp) return;
        const customTags = parseLongLeadTags(inp.value);
        if (!customTags.length) {
          inp.focus();
          return;
        }
        const set = new Set(parseLongLeadTags(d.longLead));
        for (const ct of customTags) set.add(ct);
        d.longLead = Array.from(set).join('、');
        d.updatedAt = nowTimestamp();
        persistData(`#${d.id} 已加入自填類別：${customTags.join('、')}`);
        renderHeader();
        renderFilterChips();
        renderCards();
      } else if (action === 'clear-ll-cat') {
        const d = state.defects.find(x => x.id === id);
        if (!d) return;
        d.longLead = '';
        d.updatedAt = nowTimestamp();
        persistData(`#${d.id} 已清除長週期／吊船分類`);
        renderHeader();
        renderFilterChips();
        renderCards();
      } else if (action === 'phrase') {
        const phrase = actEl.getAttribute('data-phrase');
        const d = state.defects.find(x => x.id === id);
        if (!d || !phrase) return;
        const existingParts = String(d.siteNote || '').split(/[；;]/).map(s => s.trim()).filter(Boolean);
        if (existingParts.includes(phrase)) {
          showToast('備註已包含此短語');
          return;
        }
        d.siteNote = d.siteNote ? `${d.siteNote}；${phrase}` : phrase;
        d.updatedAt = nowTimestamp();
        const inp = cardsList.querySelector(`input[data-note-id="${id}"]`);
        if (inp) inp.value = d.siteNote;
        persistData();
      }
    });

    // Inline Trade & Procurement fields change on card
    cardsList.addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-trade-id]');
      if (sel) {
        const id = Number(sel.getAttribute('data-trade-id'));
        const d = state.defects.find(x => x.id === id);
        if (!d) return;
        d.trade = sel.value;
        d.updatedAt = nowTimestamp();
        persistData(`#${id} 已改派「${d.trade}」`);
        renderFilterChips();
        return;
      }

      const procEl = e.target.closest('[data-proc-field]');
      if (procEl) {
        const id = Number(procEl.getAttribute('data-id'));
        const field = procEl.getAttribute('data-proc-field');
        const d = state.defects.find(x => x.id === id);
        if (!d || !field) return;
        d[field] = procEl.value;
        if (field === 'actualDate' && procEl.value && (!d.orderStatus || /^(待|已落單|船運)/.test(d.orderStatus))) {
          d.orderStatus = isGondolaAffected(d) ? '已到貨（待吊船排期）' : '已到貨（待安排安裝）';
        }
        d.updatedAt = nowTimestamp();
        persistData(`#${id} 已更新訂貨及交期資料`);
        renderFilterChips();
        renderCards();
      }
    });

    // Press Enter inside card custom Long-Lead input to add immediately
    cardsList.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const customInp = e.target.closest('input[data-ll-custom-input]');
      if (!customInp) return;
      e.preventDefault();
      const id = Number(customInp.getAttribute('data-ll-custom-input'));
      const d = state.defects.find(x => x.id === id);
      if (!d) return;
      const customTags = parseLongLeadTags(customInp.value);
      if (!customTags.length) return;
      const set = new Set(parseLongLeadTags(d.longLead));
      for (const ct of customTags) set.add(ct);
      d.longLead = Array.from(set).join('、');
      d.updatedAt = nowTimestamp();
      persistData(`#${d.id} 已加入自填類別：${customTags.join('、')}`);
      renderHeader();
      renderFilterChips();
      renderCards();
    });

    // Live siteNote & supplierNote save (debounced, preserves input focus & IME composition)
    let noteTimer = null;
    cardsList.addEventListener('input', (e) => {
      const inp = e.target.closest('input[data-note-id]');
      if (inp) {
        const id = Number(inp.getAttribute('data-note-id'));
        const d = state.defects.find(x => x.id === id);
        if (!d) return;
        d.siteNote = inp.value;
        d.updatedAt = nowTimestamp();
        clearTimeout(noteTimer);
        noteTimer = setTimeout(() => persistData(), 350);
        return;
      }

      const supInp = e.target.closest('input[data-supplier-id]');
      if (supInp) {
        const id = Number(supInp.getAttribute('data-supplier-id'));
        const d = state.defects.find(x => x.id === id);
        if (!d) return;
        d.supplierNote = supInp.value;
        d.updatedAt = nowTimestamp();
        clearTimeout(noteTimer);
        noteTimer = setTimeout(() => persistData(), 350);
      }
    });

    // Photo Annotation Canvas Pointer Events (works seamlessly on iPhone Touch, iPad Pencil & PC Mouse)
    const canvas = document.getElementById('annotCanvas');
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const pt = canvasCoordsFromEvent(canvas, e);
      const pe = state.pe;
      pe.drawing = true;
      if (pe.tool === 'pen') {
        pe.currentStroke = { type: 'pen', color: pe.color, points: [pt] };
      } else {
        pe.currentStroke = { type: pe.tool, color: pe.color, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!state.pe.drawing || !state.pe.currentStroke) return;
      e.preventDefault();
      const pt = canvasCoordsFromEvent(canvas, e);
      const cs = state.pe.currentStroke;
      if (cs.type === 'pen') {
        cs.points.push(pt);
      } else {
        cs.x2 = pt.x;
        cs.y2 = pt.y;
      }
      redrawAnnotCanvas();
    });
    const finishStroke = (e) => {
      if (!state.pe.drawing || !state.pe.currentStroke) return;
      const cs = state.pe.currentStroke;
      state.pe.drawing = false;
      if (cs.type === 'pen') {
        if (cs.points.length > 1) state.pe.strokes.push(cs);
      } else if (Math.hypot(cs.x2 - cs.x1, cs.y2 - cs.y1) > 8) {
        state.pe.strokes.push(cs);
      }
      state.pe.currentStroke = null;
      redrawAnnotCanvas();
    };
    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);

    // Photo Editor Toolbar buttons
    document.querySelectorAll('[data-pe-tool]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.pe.tool = btn.getAttribute('data-pe-tool');
        document.querySelectorAll('[data-pe-tool]').forEach(b => b.classList.toggle('active', b === btn));
      });
    });
    document.querySelectorAll('[data-pe-color]').forEach(dot => {
      dot.addEventListener('click', () => {
        state.pe.color = dot.getAttribute('data-pe-color');
        document.querySelectorAll('[data-pe-color]').forEach(d => d.classList.toggle('active', d === dot));
      });
    });
    document.getElementById('peUndoBtn').addEventListener('click', () => {
      state.pe.strokes.pop();
      redrawAnnotCanvas();
    });
    document.getElementById('peClearBtn').addEventListener('click', () => {
      state.pe.strokes = [];
      redrawAnnotCanvas();
    });
    document.getElementById('peCancelBtn').addEventListener('click', () => {
      document.getElementById('photoEditorModal').classList.add('hidden');
      syncBodyScrollLock();
    });
    document.getElementById('peSaveBtn').addEventListener('click', saveAnnotatedPhoto);

    // Floating Add button
    document.getElementById('fabAddDefect').addEventListener('click', () => openDefectFormModal(null));

    // Unit picker & Summary jump
    document.getElementById('unitModalBody').addEventListener('click', (e) => {
      const tile = e.target.closest('[data-pick-unit]');
      if (!tile) return;
      state.selectedUnit = tile.getAttribute('data-pick-unit');
      state.selectedRoom = 'ALL';
      state.renderLimit = 80;
      closeModal('unitModal');
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.getElementById('summaryModalBody').addEventListener('click', (e) => {
      const tr = e.target.closest('[data-jump-unit]');
      if (!tr) return;
      state.selectedUnit = tr.getAttribute('data-jump-unit');
      state.selectedRoom = 'ALL';
      closeModal('summaryModal');
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Add / Edit defect form events
    document.getElementById('fUnit').addEventListener('change', (e) => {
      renderRoomQuickChips(e.target.value.trim().toUpperCase());
    });
    document.getElementById('fRoom').addEventListener('input', (e) => {
      const rm = e.target.value.trim();
      const curItem = document.getElementById('fItem').value.trim();
      if (curItem === '天花' && isBalconyOrUP(rm)) {
        document.getElementById('fItem').value = '鋁片天花';
      }
      if (curItem) {
        document.getElementById('fTrade').value = inferTrade(document.getElementById('fItem').value.trim(), rm);
      }
    });
    document.getElementById('fItem').addEventListener('input', (e) => {
      if (state.editingId == null) {
        const rm = document.getElementById('fRoom').value.trim();
        document.getElementById('fTrade').value = inferTrade(e.target.value, rm);
      }
    });
    document.getElementById('roomPickChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick-froom]');
      if (!b) return;
      const rm = b.getAttribute('data-pick-froom');
      document.getElementById('fRoom').value = rm;
      const curItem = document.getElementById('fItem').value.trim();
      if (curItem === '天花' && isBalconyOrUP(rm)) {
        document.getElementById('fItem').value = '鋁片天花';
        renderItemQuickChips();
      }
      if (document.getElementById('fItem').value.trim()) {
        document.getElementById('fTrade').value = inferTrade(document.getElementById('fItem').value.trim(), rm);
      }
      renderRoomQuickChips(document.getElementById('fUnit').value.trim().toUpperCase());
    });
    document.getElementById('itemPickChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick-fitem]');
      if (!b) return;
      let it = b.getAttribute('data-pick-fitem');
      const rm = document.getElementById('fRoom').value.trim();
      if (it === '天花' && isBalconyOrUP(rm)) {
        it = '鋁片天花';
      }
      document.getElementById('fItem').value = it;
      document.getElementById('fTrade').value = inferTrade(it, rm);
      renderItemQuickChips();
    });
    document.getElementById('defectPickChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick-fdefect]');
      if (!b) return;
      const val = b.getAttribute('data-pick-fdefect');
      if (state.addSelectedDefects.has(val)) state.addSelectedDefects.delete(val);
      else state.addSelectedDefects.add(val);
      document.getElementById('fDefect').value = Array.from(state.addSelectedDefects).join('、');
      renderDefectQuickChips();
    });
    document.getElementById('longLeadPickChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick-flonglead]');
      if (!b) return;
      const val = b.getAttribute('data-pick-flonglead');
      if (state.addSelectedLongLead.has(val)) state.addSelectedLongLead.delete(val);
      else state.addSelectedLongLead.add(val);
      document.getElementById('fLongLead').value = Array.from(state.addSelectedLongLead).join('、');
      if (state.addSelectedLongLead.size > 0) {
        const stEl = document.getElementById('fStatus');
        if (stEl.value === '待跟進' || stEl.value === '未通過驗收') {
          stEl.value = '待訂料/吊船';
        }
      }
      renderLongLeadQuickChips();
    });
    const btnClearModalLongLead = document.getElementById('btnClearModalLongLead');
    if (btnClearModalLongLead) {
      btnClearModalLongLead.addEventListener('click', () => {
        state.addSelectedLongLead.clear();
        document.getElementById('fLongLead').value = '';
        document.getElementById('fCustomLongLead').value = '';
        renderLongLeadQuickChips();
      });
    }
    const addModalCustomLongLead = () => {
      const inp = document.getElementById('fCustomLongLead');
      if (!inp) return;
      const tags = parseLongLeadTags(inp.value);
      if (!tags.length) {
        inp.focus();
        return;
      }
      for (const t of tags) state.addSelectedLongLead.add(t);
      inp.value = '';
      document.getElementById('fLongLead').value = Array.from(state.addSelectedLongLead).join('、');
      const stEl = document.getElementById('fStatus');
      if (stEl.value === '待跟進' || stEl.value === '未通過驗收') {
        stEl.value = '待訂料/吊船';
      }
      renderLongLeadQuickChips();
    };
    document.getElementById('btnAddCustomLongLead').addEventListener('click', addModalCustomLongLead);
    document.getElementById('fCustomLongLead').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addModalCustomLongLead();
      }
    });
    document.getElementById('fLongLead').addEventListener('input', (e) => {
      state.addSelectedLongLead = new Set(parseLongLeadTags(e.target.value));
      renderLongLeadQuickChips();
    });
    document.getElementById('fActualDate').addEventListener('change', (e) => {
      const osEl = document.getElementById('fOrderStatus');
      if (e.target.value && (!osEl.value || /^(待|已落單|船運)/.test(osEl.value))) {
        const ll = document.getElementById('fLongLead').value;
        osEl.value = /吊船|BMU/i.test(ll) ? '已到貨（待吊船排期）' : '已到貨（待安排安裝）';
      }
    });
    document.getElementById('fStatus').addEventListener('change', (e) => {
      if (e.target.value === '待訂料/吊船' && !document.getElementById('fLongLead').value.trim()) {
        const suggested = inferLongLeadCategory(
          document.getElementById('fItem').value.trim(),
          document.getElementById('fRoom').value.trim()
        );
        if (suggested) {
          state.addSelectedLongLead = new Set([suggested]);
          document.getElementById('fLongLead').value = suggested;
          renderLongLeadQuickChips();
        }
      }
    });

    document.getElementById('defectForm').addEventListener('submit', (e) => {
      e.preventDefault();
      saveDefectForm(false);
    });
    document.getElementById('btnSaveAndPhoto').addEventListener('click', () => saveDefectForm(true));
    document.getElementById('btnDeleteDefect').addEventListener('click', async () => {
      if (state.editingId == null) return;
      if (!confirm(`確定要刪除此現場新增項目 #${state.editingId} 嗎？`)) return;
      const target = state.defects.find(d => d.id === state.editingId);
      if (target && Array.isArray(target.photoIds)) {
        for (const pid of target.photoIds) await deletePhotoFromIdb(pid);
      }
      state.defects = state.defects.filter(d => d.id !== state.editingId);
      persistData(`已刪除 #${state.editingId}`);
      closeModal('defectModal');
      renderAll();
    });

    // Site Memo Modal events
    ['memoUnitScope', 'memoStatusScope', 'memoTradeScope'].forEach(id => {
      document.getElementById(id).addEventListener('change', updateMemoPreviewStats);
    });
    document.getElementById('btnExportSingleDocx').addEventListener('click', exportSingleMemoDocx);
    document.getElementById('btnExportSplitZip').addEventListener('click', exportSplitTradesZip);

    // Menu Modal events
    document.getElementById('btnExportFullZip').addEventListener('click', exportFullProjectZip);
    document.getElementById('btnExportAllXlsx').addEventListener('click', () => triggerXlsxDownload(false));
    document.getElementById('btnExportUnitXlsx').addEventListener('click', () => triggerXlsxDownload(true));
    document.getElementById('fileImportInput').addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleFileImport(e.target.files[0]);
        e.target.value = '';
      }
    });

    document.getElementById('inspectorNameInput').addEventListener('change', (e) => {
      state.settings.inspectorName = e.target.value.trim();
      saveSettings();
      showToast('已儲存檢查人員名稱');
    });
    document.getElementById('togglePinCheck').addEventListener('change', (e) => {
      state.settings.pinEnabled = e.target.checked;
      saveSettings();
      showToast(state.settings.pinEnabled ? '已啟用密碼鎖' : '已停用密碼鎖');
    });
    document.getElementById('btnChangePin').addEventListener('click', () => {
      const next = prompt('請輸入新的訪問密碼（例如 4-8 位數字或英文）：');
      if (!next || !next.trim()) return;
      state.settings.pinHash = hashPin(next.trim());
      state.settings.pinEnabled = true;
      localStorage.setItem(UNLOCK_KEY, state.settings.pinHash);
      document.getElementById('togglePinCheck').checked = true;
      saveSettings();
      showToast('密碼已更新');
    });
    document.getElementById('btnLockNow').addEventListener('click', () => {
      state.settings.pinEnabled = true;
      saveSettings();
      localStorage.removeItem(UNLOCK_KEY);
      closeModal('menuModal');
      checkLockScreen();
    });
    document.getElementById('btnResetInitial').addEventListener('click', async () => {
      if (!confirm('警告：這會清除本機所有修改紀錄及已拍攝的相片，還原至初始 v7 清單（全 30 戶共 2,102 項）。\n請確認已先匯出「連相片完整包 (.zip)」備份！\n\n確定要重置嗎？')) return;
      await clearAllPhotosInIdb();
      state.defects = (window.INITIAL_DEFECTS || []).map(normalizeRecord);
      persistData('已清空相片並還原至初始 v7 清單（30 戶）');
      renderAll();
      closeModal('menuModal');
    });
    document.getElementById('btnCopyUrl').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast('已複製網址');
      } catch (_) {
        document.getElementById('shareUrlBox').select();
        document.execCommand('copy');
        showToast('已複製網址');
      }
    });

    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-close-modal');
        closeModal(id);
      });
    });
    document.querySelectorAll('.modal-backdrop').forEach(bd => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd) closeModal(bd.id);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const peModal = document.getElementById('photoEditorModal');
      if (peModal && !peModal.classList.contains('hidden')) {
        peModal.classList.add('hidden');
        syncBodyScrollLock();
        return;
      }
      const openModals = Array.from(document.querySelectorAll('.modal-backdrop:not(.hidden)'));
      if (openModals.length) {
        closeModal(openModals[openModals.length - 1].id);
      }
    });
  }

  function syncStickyHeaderOffset() {
    const header = document.querySelector('.app-header');
    if (!header) return;
    const sync = () => {
      const h = header.getBoundingClientRect().height;
      if (h > 0) {
        document.documentElement.style.setProperty('--header-h', `${Math.round(h)}px`);
      }
    };
    sync();
    if (window.ResizeObserver) {
      new ResizeObserver(sync).observe(header);
    }
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', () => setTimeout(sync, 120));
  }

  function updateStandaloneAppUi() {
    const standalone = isStandaloneApp();
    const btnInstall = document.getElementById('btnInstallApp');
    if (btnInstall) {
      btnInstall.style.display = standalone ? 'none' : 'inline-flex';
    }
    const statusText = document.getElementById('menuAppStatusText');
    const menuInstallBtn = document.getElementById('btnMenuOpenInstall');
    if (statusText) {
      if (standalone) {
        statusText.innerHTML = '<strong style="color:#047857;">✓ 目前正以「全螢幕獨立 App 模式」運行</strong>（已啟用 100% 離線驗收、影相標記及本機防清除儲存保護）。';
        if (menuInstallBtn) menuInstallBtn.textContent = '📲 查看其他 iPhone / iPad 安裝步驟';
      } else {
        statusText.textContent = '可將此系統直接加至 iPhone / iPad 主畫面，免上架審批、永不過期、地盤無訊號亦可 100% 離線驗收影相。';
        if (menuInstallBtn) menuInstallBtn.textContent = '📲 查看加至主畫面步驟';
      }
    }
  }

  async function init() {
    try {
      const savedSettings = localStorage.getItem(SETTINGS_KEY);
      if (savedSettings) {
        Object.assign(state.settings, JSON.parse(savedSettings));
      }
      if (state.settings.subconNames) {
        const sn = state.settings.subconNames;
        if (!sn['機電/水喉/潔具'] && (sn['機電/水喉'] || sn['水喉/潔具'])) {
          sn['機電/水喉/潔具'] = sn['機電/水喉'] || sn['水喉/潔具'];
        }
      }
    } catch (_) {}

    await loadAllPhotosFromIdb();

    let loaded = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) loaded = JSON.parse(raw);
    } catch (_) {}

    // Prefer IndexedDB when localStorage is empty OR when IndexedDB holds a newer save (e.g. after localStorage QuotaExceeded)
    const idbMeta = await loadStateMetaFromIdb();
    const lsSavedAt = Number(state.settings.localStorageSavedAt) || 0;
    const idbIsNewer = Boolean(idbMeta && Number(idbMeta.savedAt) > lsSavedAt);

    if (!Array.isArray(loaded) || !loaded.length || idbIsNewer) {
      const idbData = await loadStateFromIdb();
      if (Array.isArray(idbData) && idbData.length) loaded = idbData;
    }

    if (Array.isArray(loaded) && loaded.length) {
      const alreadyHasV7Units = loaded.some(r => r && !r.isAdded && r.unit === 'T2-36B');
      const needsSchemaUpgrade =
        (state.settings.schemaVersion || 0) < DATA_SCHEMA_VERSION ||
        !alreadyHasV7Units;
      if (needsSchemaUpgrade) {
        state.defects = await mergeSavedWithV7Master(loaded);
        state.settings.schemaVersion = DATA_SCHEMA_VERSION;
        saveSettings();
        persistData(alreadyHasV7Units
          ? '已無損同步最新判頭工種分類（原有驗收紀錄及相片 100% 保留）'
          : '已無損同步至 v7 全 30 戶清單（原有驗收紀錄及相片 100% 保留）');
      } else {
        const hadLegacyWording = loaded.some(r => r && r.status === '物管未收貨');
        state.defects = loaded.map(normalizeRecord);
        if (hadLegacyWording) {
          persistData();
        }
      }
    } else {
      state.defects = (window.INITIAL_DEFECTS || []).map(normalizeRecord);
      state.settings.schemaVersion = DATA_SCHEMA_VERSION;
      saveSettings();
    }

    const units = getSortedUnits();
    if (units.length && !units.includes(state.selectedUnit)) {
      state.selectedUnit = units[0];
    }

    bindEvents();
    syncStickyHeaderOffset();
    updateStandaloneAppUi();
    if (window.matchMedia) {
      const mq = window.matchMedia('(display-mode: standalone)');
      if (mq.addEventListener) mq.addEventListener('change', updateStandaloneAppUi);
    }
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
    const locked = checkLockScreen();
    if (!locked) {
      renderAll();
    }

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
