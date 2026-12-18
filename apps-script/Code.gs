/**
 * LINE OA "Billing" — ร้านขายยา (หลายสาขา)
 *   พนักงานส่งรูปรายงานปิดร้านประจำวัน (ใบส่งของ / ใบกำกับภาษีอย่างย่อ / ชำระด้วยบัตร) + พิมพ์ยอดนับมือ
 *   → Gemini อ่าน → ตรวจยอด → Google Sheets ไฟล์ละเดือน (ตารางสรุปตามฟอร์ม A4 ของร้าน)
 *   ใบเสร็จ/บิลทั่วไป → ชีต bills ในไฟล์หลัก
 *
 * Script properties ที่ผู้ใช้ต้องใส่เอง: LINE_TOKEN, GEMINI_API_KEY
 * setup() สร้างให้: SHEET_ID (ไฟล์หลัก), FOLDER_ID, GEMINI_MODEL, RICHMENU_ID, REG_CODE, ADMIN_CODE, MS_yyyy-MM (ไฟล์รายเดือน)
 * ตั้งค่าเสริม (ไม่ใส่ก็ได้): RETENTION_DAYS (เก็บรูปกี่วัน, ค่าเริ่ม 90), REMIND_HOUR (22), MORNING_HOUR (8)
 *
 * หลังแก้โค้ดทุกครั้ง: Deploy > Manage deployments > edit > New version
 */

const CFG = {
  TZ: 'Asia/Bangkok',
  SESSION_HOURS: 6,
  RETENTION_DAYS: 90,
  REMIND_HOUR: 22,
  MORNING_HOUR: 8,
  MODEL_PREFS: [
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.8-flash',
    'gemini-flash-latest',
    'gemini-2.5-flash',
  ],
  CATEGORIES: [
    'ขายสินค้า (รายรับ)',
    'ซื้อยา/เวชภัณฑ์เข้าร้าน',
    'อุปกรณ์/วัสดุสิ้นเปลือง',
    'ค่าน้ำ/ค่าไฟ/ค่าโทรศัพท์/อินเทอร์เน็ต',
    'ค่าเช่า',
    'ค่าขนส่ง',
    'ค่าซ่อมบำรุง',
    'ค่าอาหาร/เครื่องดื่ม',
    'อื่นๆ',
  ],
};

const BILL_HEADERS = [
  'เวลาที่ส่ง', 'รอบส่ง', 'รูปที่', 'ผู้ส่ง', 'LINE userId',
  'วันที่บิล', 'ประเภทเอกสาร', 'ใบกำกับภาษี', 'ซื้อ/ขาย', 'เลขที่บิล',
  'ผู้ขาย', 'ใบอนุญาตผู้ขาย', 'เลขผู้เสียภาษีผู้ขาย', 'โทรผู้ขาย',
  'ลูกค้า/ผู้ซื้อ', 'รหัสลูกค้า/สมาชิก', 'ใบอนุญาตผู้ซื้อ', 'โทรผู้ซื้อ',
  'จำนวนรายการ', 'รวมเงิน', 'ส่วนลด', 'VAT', 'ยอดสุทธิ', 'รับเงิน', 'เงินทอน',
  'ชำระโดย', 'เครดิต (วัน)', 'พนักงานขาย', 'แต้มสะสม',
  'หมวดบัญชี', 'ความมั่นใจ AI', 'ผลตรวจตัวเลข', 'รายการ (สรุป)', 'ลิงก์รูป', 'สถานะ', 'หมายเหตุ',
];

const ITEM_HEADERS = [
  'เวลาที่ส่ง', 'รอบส่ง', 'รูปที่', 'วันที่บิล', 'เลขที่บิล', 'ผู้ขาย', 'ลูกค้า/ผู้ซื้อ', 'ซื้อ/ขาย',
  'ลำดับ', 'รายการ', 'ที่เก็บ', 'จำนวน', 'หน่วย', 'ราคาต่อหน่วย', 'จำนวนเงิน', 'ตรวจบรรทัด',
];

/* ---- ไฟล์หลัก (ควบคุม) ---- */
const MAIN = { STAFF: 'พนักงาน', MONTHS: 'ไฟล์รายเดือน', BILLS: 'bills', ITEMS: 'items', ERRORS: 'errors', HASH: 'รูปที่รับแล้ว' };
const HASH_H = ['รหัสรูป (SHA-256)', 'บันทึกเมื่อ', 'ผู้ส่ง', 'รอบส่ง', 'รูปที่', 'ผล', 'ลิงก์รูป'];
const STAFF_H = ['LINE userId', 'ชื่อ LINE', 'สาขา', 'บทบาท', 'สถานะ', 'ลงทะเบียนเมื่อ'];
const MONTHS_H = ['เดือน', 'ชื่อไฟล์', 'ลิงก์', 'สร้างเมื่อ'];
const LEGACY_SHEETS = ['ขายส่ง', 'ขายปลีก', 'ขายปลีก_โอน', 'เงินสด', 'เงินโอน', 'ยอดท้ายรายงาน'];

/* ---- ไฟล์รายเดือน ---- */
const SH = {
  SUMMARY: 'สรุปยอด', CASH: 'เงินสด', TRANSFER: 'เงินโอน', MANUAL: 'ยอดนับมือ',
  RTV: 'บิลขายปลีก', WSV: 'ใบส่งของขายส่ง', AR: 'ค้างรับ', ADJ: 'ปรับยอด',
  WS: 'ขายส่ง', RT: 'ขายปลีก', CD: 'ขายปลีก_โอน', TOT: 'ยอดท้ายรายงาน', IMG: 'ประวัติรูป',
};
const WS_H = ['วันที่ขาย', 'สาขา', 'ลำดับ', 'ชื่อลูกค้า', 'เลขที่ใบส่งของ', 'จำนวนเงิน', 'จ่ายแล้ว', 'ค้างรับ',
  'วิธีชำระ', 'ลายมือ', 'สถานะ', 'ตรวจแถว', 'หน้า', 'รอบส่ง', 'รูป', 'คีย์'];
const RT_H = ['วันที่ขาย', 'สาขา', 'ลำดับ', 'เลขที่บิล', 'เลขที่ Suspend', 'เวลา', 'จำนวนเงิน', 'หลังลด', 'ก่อนภาษี', 'ภาษี',
  'พนักงาน', 'ตรวจแถว', 'หน้า', 'รอบส่ง', 'รูป', 'คีย์'];
const CD_H = ['วันที่ขาย', 'สาขา', 'ลำดับ', 'เลขที่บิล', 'เวลา', 'จำนวนเงิน', 'ชื่อลูกค้า', 'ประเภทบัตร', 'เลขที่บัตร/อ้างอิง',
  'เงินทอน', 'รวมทั้งหมด', 'ตรวจแถว', 'หน้า', 'รอบส่ง', 'รูป', 'คีย์'];
const TOT_H = ['วันที่ขาย', 'สาขา', 'ประเภทรายงาน', 'จำนวนเงิน', 'จ่ายแล้ว', 'ค้างรับ', 'หลังลด', 'ก่อนภาษี', 'ภาษี',
  'รวมทั้งหมด', 'รอบส่ง', 'รูป', 'คีย์'];
const MAN_H = ['วันที่', 'สาขา', 'โอน K SHOP (จริง)', 'คชจ.ปลีก', 'เงินสดเก๊ะปลีก (รวม พนง.)', 'คูปอง (ใบ)', 'คชจ.ขายส่ง',
  'ผู้บันทึก', 'บันทึกเมื่อ', 'คีย์'];
const IMG_H = ['บันทึกเมื่อ', 'รอบส่ง', 'รูปที่', 'ผู้ส่ง', 'สาขา', 'ประเภท', 'วันที่รายงาน', 'หน้า', 'จำนวนแถว', 'ตรวจ', 'ลิงก์รูป'];
const PAY_H = ['วันที่ขาย', 'สาขา', 'แผนก', 'เลขที่', 'ลูกค้า', 'ช่องทาง', 'จำนวนเงิน', 'เวลา', 'หมายเหตุ'];
const TEXT_COLS = ['เลขที่ใบส่งของ', 'เลขที่บิล', 'เลขที่ Suspend', 'เวลา', 'เลขที่บัตร/อ้างอิง', 'รอบส่ง', 'หน้า'];

const ALL_BRANCHES = 'ทุกสาขา';
const UNKNOWN_BRANCH = 'ไม่ระบุสาขา';
const PAY_METHODS = ['โอน BBL', 'โอน ออมสิน', 'โอน K SHOP', 'โอน (ไม่ระบุธนาคาร)', 'เงินสด', 'ไม่ระบุ'];
const KIND_LABEL = {
  wholesale_delivery_report: 'รายงานใบส่งของ (ขายส่ง)',
  retail_tax_invoice_report: 'รายงานใบกำกับภาษีอย่างย่อ (ขายปลีก)',
  retail_card_report: 'รายงานขายหน้าร้านชำระด้วยบัตร/พร้อมเพย์',
};
const KIND_SHORT = {
  wholesale_delivery_report: 'ใบส่งของ',
  retail_tax_invoice_report: 'ใบกำกับภาษีอย่างย่อ',
  retail_card_report: 'ชำระด้วยบัตร/พร้อมเพย์',
};
const MAN_FIELDS = [
  { f: 'kshop', col: 'โอน K SHOP (จริง)', label: 'kshop' },
  { f: 'expR', col: 'คชจ.ปลีก', label: 'คชจปลีก' },
  { f: 'drawer', col: 'เงินสดเก๊ะปลีก (รวม พนง.)', label: 'เก๊ะ' },
  { f: 'coupon', col: 'คูปอง (ใบ)', label: 'คูปอง' },
  { f: 'expW', col: 'คชจ.ขายส่ง', label: 'คชจส่ง' },
];
/** ชีต "ปรับยอด": แอดมินพิมพ์เองเมื่อยอดในรายงานต้องหักรายการที่ไม่ใช่ยอดขาย (ค่าเช่า, จ่ายสดซ้อนในรายงาน PP, ลูกค้าโอนแล้ว ฯลฯ)
 *  วันที่ใส่เป็นเลขวัน 1–31 ของเดือนในไฟล์นั้น (กันปัญหาพิมพ์ปี พ.ศ./ค.ศ. สลับกัน) จำนวนเงินใส่เป็นเลขบวกที่ "หักออก" */
const ADJ_H = ['วันที่ (1-31)', 'สาขา', 'ประเภทการปรับ', 'จำนวนเงินที่หัก', 'หมายเหตุ / อ้างอิง'];
const ADJ_PP = 'PP หักจ่ายสด', ADJ_BBL = 'BBL หักรายการอื่น', ADJ_AR = 'ค้างรับหักที่โอนแล้ว';
const ADJ_TYPES = [ADJ_PP, ADJ_BBL, ADJ_AR];
const MANUAL_EXAMPLE = 'เก๊ะ 16221 kshop 17240 คชจปลีก 0 คชจส่ง 0 คูปอง 0';

/* =========================  ตั้งค่า  ========================= */

/** กันคนอื่นเรียกฟังก์ชันอันตรายผ่านหน้าเว็บ (google.script.run ทำงานในนามเจ้าของ): ให้รันได้เฉพาะจากหน้าแก้ไขโค้ด */
function ownerOnly_() {
  const a = Session.getActiveUser().getEmail(), e = Session.getEffectiveUser().getEmail();
  if (!a || a !== e) throw new Error('ฟังก์ชันนี้รันได้เฉพาะเจ้าของโปรเจกต์จากหน้าแก้ไขโค้ด');
}
/** งานตามเวลา: ยอมให้รันจากตัวตั้งเวลาของโปรเจกต์นี้ (มี triggerUid ที่ตรง) หรือเจ้าของกด Run เท่านั้น
 *  กันคนนอกเรียกผ่าน google.script.run จากหน้าเว็บ (เช่น สั่งส่งข้อความ LINE รัวๆ) */
function triggerOrOwner_(e) {
  const uid = e && e.triggerUid;
  if (uid && ScriptApp.getProjectTriggers().some(t => t.getUniqueId() === String(uid))) return;
  ownerOnly_();
}
/** ทดสอบว่ากันเจ้าของถูกต้อง: กด Run ในหน้าแก้ไขโค้ดควรขึ้น "เจ้าของ OK" */
function ownerCheck() { ownerOnly_(); Logger.log('เจ้าของ OK'); }

function setup() {
  ownerOnly_();
  const p = PropertiesService.getScriptProperties();
  const log = [];
  // LINE ไม่บังคับ: ใช้แค่หน้าเว็บอัปโหลด/อนุมัติ/แดชบอร์ด ก็ไม่ต้องใส่ LINE_TOKEN
  const hasLine = !!p.getProperty('LINE_TOKEN');
  if (!p.getProperty('GEMINI_API_KEY')) throw new Error('ยังไม่ได้ใส่ GEMINI_API_KEY ใน Script properties');

  // 1) ไฟล์หลัก
  let ss = null;
  const sid = p.getProperty('SHEET_ID');
  if (sid) { try { ss = SpreadsheetApp.openById(sid); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('LINE billing - ไฟล์หลัก');
    p.setProperty('SHEET_ID', ss.getId());
  }
  ss.setSpreadsheetTimeZone(CFG.TZ);
  ensureSheet_(ss, MAIN.STAFF, STAFF_H);
  ensureSheet_(ss, MAIN.MONTHS, MONTHS_H);
  ensureSheet_(ss, MAIN.BILLS, BILL_HEADERS);
  ensureSheet_(ss, MAIN.ITEMS, ITEM_HEADERS);
  ensureSheet_(ss, MAIN.ERRORS, ['เวลา', 'ข้อผิดพลาด', 'รายละเอียด']);
  ensureSheet_(ss, MAIN.HASH, HASH_H);
  ss.getSheets().forEach(sh => {
    const n = sh.getName();
    if (LEGACY_SHEETS.indexOf(n) >= 0 || /^สรุป|_old_|^(Sheet1|แผ่น1|ชีต1)$/.test(n)) { ss.deleteSheet(sh); log.push('ลบชีตแบบเก่า: ' + n); }
  });
  layoutMain_(ss);
  log.push('ไฟล์หลัก: ' + ss.getUrl());

  // 2) Drive
  let folder = null;
  const fid = p.getProperty('FOLDER_ID');
  if (fid) { try { folder = DriveApp.getFolderById(fid); } catch (e) { folder = null; } }
  if (!folder) {
    folder = DriveApp.createFolder('LINE billing - รูปบิล');
    p.setProperty('FOLDER_ID', folder.getId());
  }
  log.push('Drive: ' + folder.getUrl());

  // 3) LINE (ถ้ามี) / Gemini / Rich menu
  if (hasLine) {
    const info = lineApi_('get', 'https://api.line.me/v2/bot/info');
    log.push('LINE OA: ' + info.displayName + ' (' + info.basicId + ')');
  } else log.push('LINE OA: ไม่ได้ใช้ (ไม่มี LINE_TOKEN) — ใช้หน้าเว็บ ?p=upload / ?p=admin แทน');
  const model = p.getProperty('GEMINI_MODEL') || pickModel_();
  p.setProperty('GEMINI_MODEL', model);
  log.push('Gemini model: ' + model);
  if (hasLine) log.push('Rich menu: ' + (p.getProperty('RICHMENU_ID') || setupRichMenu()));

  // 4) รหัสลงทะเบียน
  const chk = checkSettings_();
  if (chk.length) throw new Error('ไฟล์ตั้งค่ามีปัญหา: ' + chk.join(' / '));
  log.push('รหัสลงทะเบียน (แก้ได้ในไฟล์ ตั้งค่า.gs):\n' + codeListText_());

  // 5) ไฟล์เดือนนี้ + ตัวตั้งเวลา
  const now = new Date();
  const mss = monthSS_(+fmt_(now, 'yyyy'), +fmt_(now, 'M'));
  log.push('ไฟล์เดือนนี้: ' + mss.getUrl());
  installTriggers_();
  log.push('ตั้งเวลา: เตือนส่งรายงาน ' + hour_('REMIND_HOUR') + ':00 / สรุปให้แอดมิน ' + hour_('MORNING_HOUR') + ':00 / ลบรูปเก่ากว่า ' + retentionDays_() + ' วัน');
  log.push('Web app URL: ' + (ScriptApp.getService().getUrl() || '(ยังไม่ได้ Deploy)'));
  Logger.log('ตั้งค่าเสร็จ\n' + log.join('\n'));
  return log;
}

function layoutMain_(ss) {
  const order = [MAIN.STAFF, MAIN.MONTHS, MAIN.BILLS];
  order.forEach((n, i) => { const sh = ss.getSheetByName(n); sh.showSheet(); ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); });
  [MAIN.ITEMS, MAIN.ERRORS, MAIN.HASH].forEach(n => { const sh = ss.getSheetByName(n); if (sh) sh.hideSheet(); });
  ss.setActiveSheet(ss.getSheetByName(MAIN.STAFF));
}

function installTriggers_() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (['nightlyJob', 'morningJob'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('nightlyJob').timeBased().atHour(hour_('REMIND_HOUR')).everyDays(1).inTimezone(CFG.TZ).create();
  ScriptApp.newTrigger('morningJob').timeBased().atHour(hour_('MORNING_HOUR')).everyDays(1).inTimezone(CFG.TZ).create();
}

function hour_(k) { const v = parseInt(prop_(k), 10); return isNaN(v) ? CFG[k] : v; }
function retentionDays_() { const v = parseInt(prop_('RETENTION_DAYS'), 10); return isNaN(v) ? CFG.RETENTION_DAYS : v; }

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  const cur = sh.getLastRow() ? sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0] : [];
  if (cur.join('|') !== headers.join('|')) {
    // หัวตารางเปลี่ยน: ถ้ามีข้อมูลเก่า ย้ายไปแท็บสำรองก่อน แล้วเริ่มแท็บใหม่
    if (sh.getLastRow() > 1) {
      sh.setName(name + '_old_' + Utilities.formatDate(new Date(), CFG.TZ, 'yyMMdd-HHmm'));
      sh = ss.insertSheet(name);
    } else {
      sh.clear();
    }
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#e8f0fe');
    sh.setFrozenRows(1);
  }
  return sh;
}

function pickModel_() {
  const key = prop_('GEMINI_API_KEY');
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&key=' + encodeURIComponent(key),
    { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('เรียก Gemini ไม่ได้ (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
  const names = (JSON.parse(res.getContentText()).models || [])
    .filter(m => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0)
    .map(m => m.name.replace('models/', ''));
  for (const want of CFG.MODEL_PREFS) if (names.indexOf(want) >= 0) return want;
  const lite = names.find(n => /flash-lite/.test(n) && !/preview|tts|image|live|audio/.test(n));
  if (lite) return lite;
  const flash = names.find(n => /flash/.test(n) && !/preview|tts|image|live|audio/.test(n));
  if (flash) return flash;
  throw new Error('ไม่พบรุ่น Gemini Flash ที่ใช้ได้: ' + names.join(', '));
}

function setupRichMenu() {
  ownerOnly_();
  const old = prop_('RICHMENU_ID');
  if (old) { try { lineApi_('delete', 'https://api.line.me/v2/bot/richmenu/' + old); } catch (e) { /* ignore */ } }
  const menu = {
    size: { width: 1200, height: 405 },
    selected: true,
    name: 'billing-main',
    chatBarText: 'เมนู',
    areas: [{
      bounds: { x: 0, y: 0, width: 1200, height: 405 },
      action: { type: 'message', label: 'ส่งรูปบิล', text: 'ส่งรูปบิล' },
    }],
  };
  const created = lineApi_('post', 'https://api.line.me/v2/bot/richmenu', menu);
  const id = created.richMenuId;
  const png = Utilities.newBlob(Utilities.base64Decode(RICHMENU_PNG), 'image/png', 'menu.png');
  const up = UrlFetchApp.fetch('https://api-data.line.me/v2/bot/richmenu/' + id + '/content', {
    method: 'post', contentType: 'image/png', payload: png.getBytes(),
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') }, muteHttpExceptions: true,
  });
  if (up.getResponseCode() !== 200) throw new Error('อัปโหลดรูปเมนูไม่ได้: ' + up.getContentText());
  lineApi_('post', 'https://api.line.me/v2/bot/user/all/richmenu/' + id);
  PropertiesService.getScriptProperties().setProperty('RICHMENU_ID', id);
  return id;
}

/* =========================  Webhook  ========================= */

/** เปิดลิงก์ /exec?p=dash = หน้าแดชบอร์ด (ไฟล์ แดชบอร์ด.gs + dashboard.html) */
function doGet(e) {
  const p = (e && e.parameter && e.parameter.p) || '';
  if (p === 'dash' && typeof dashPage_ === 'function') return dashPage_();
  if ((p === 'upload' || p === 'admin') && typeof appPage_ === 'function') return appPage_(p);
  if (typeof homePage_ === 'function') return homePage_();
  return ContentService.createTextOutput('LINE billing bot is running');
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    (body.events || []).forEach(ev => {
      try { handleEvent_(ev); } catch (err) { logError_(err, ev); }
    });
  } catch (err) { logError_(err, e && e.postData && e.postData.contents); }
  return ContentService.createTextOutput('{"ok":true}').setMimeType(ContentService.MimeType.JSON);
}

function handleEvent_(ev) {
  const userId = ev.source && ev.source.userId;
  if (!userId) return;
  if (ev.type === 'follow') return reply_(ev, [welcomeMsg_(getUser_(userId))]);
  if (ev.type === 'postback') return handleText_(ev, String(ev.postback.data || ''));
  if (ev.type !== 'message') return;
  const m = ev.message;
  if (m.type === 'text') return handleText_(ev, m.text.trim());
  const user = getUser_(userId);
  if (!user) return reply_(ev, [txt_(registerHelp_(), 'idle')]);
  if (m.type === 'image') return handleImage_(ev, user);
  return reply_(ev, [txt_('ระบบรับเฉพาะรูปรายงาน/บิลครับ กดปุ่ม "ส่งรูปบิล" ด้านล่างเพื่อเริ่ม', 'idle')]);
}

function handleText_(ev, t) {
  const userId = ev.source.userId;

  // --- ลงทะเบียน (ทำได้ก่อนเป็นสมาชิก) ---
  const rg = t.match(/^ลงทะเบียน\s*(.*)$/);
  if (rg) {
    const tok = rg[1].trim().split(/\s+/).filter(Boolean);
    if (!tok.length) return reply_(ev, [txt_(registerHelp_(), 'idle')]);
    const r = resolveCode_(tok);
    if (!r) return reply_(ev, [txt_('❌ รหัสลงทะเบียนไม่ถูกต้อง\nพิมพ์: ลงทะเบียน <รหัส>  (ขอรหัสจากแอดมิน)', 'idle')]);
    registerUser_(userId, r.branch, r.role);
    if (r.role === 'แอดมิน') return reply_(ev, [txt_('✅ ลงทะเบียนเป็นแอดมินแล้ว\nแอดมินส่งรายงานได้ทุกสาขา (รายงานที่ไม่มีชื่อสาขา พิมพ์ "สาขา 2" ก่อนส่ง)\nทุกเช้าจะได้รับสรุปยอดทุกสาขา\nพิมพ์ "รหัส" เพื่อดูรหัสลงทะเบียนของแต่ละสาขา', 'idle')]);
    return reply_(ev, [txt_('✅ ลงทะเบียนแล้ว: ' + r.branch + '\n\n' + howTo_(), 'idle')]);
  }

  const user = getUser_(userId);
  if (!user) return reply_(ev, [txt_(registerHelp_(), 'idle')]);

  if (/^(วิธีใช้|ช่วยเหลือ|help)/i.test(t)) return reply_(ev, [txt_(howTo_(), 'idle')]);

  if (/^รหัส(ลงทะเบียน)?\s*$/.test(t)) {
    if (user.role !== 'แอดมิน') return reply_(ev, [txt_('ดูรหัสได้เฉพาะแอดมินครับ', 'idle')]);
    return reply_(ev, [txt_('🔑 รหัสลงทะเบียน (พิมพ์ "ลงทะเบียน <รหัส>")\n' + codeListText_() + '\n\nแก้รหัส/เพิ่มสาขาได้ในไฟล์ ตั้งค่า.gs', 'idle')]);
  }

  if (/^ส่งรูปบิล/.test(t) || t === 'action=start') {
    const s = newSession_(userId, user);
    return reply_(ev, [txt_(
      '📸 เริ่มรอบส่งแล้ว (รอบ ' + s.id + ' · ' + (s.branch || 'แอดมิน') + ')\n' +
      'ส่งรูปรายงานปิดร้านได้เลย ทุกหน้า ทั้ง 3 แบบ\n' +
      '• รายงานใบส่งของ\n• รายงานใบกำกับภาษีอย่างย่อ\n• รายงานชำระด้วยบัตร/พร้อมเพย์\n\n' +
      'แล้วพิมพ์ยอดนับมือ เช่น\n' + MANUAL_EXAMPLE + '\n\nเสร็จแล้วกด "✅ ส่งครบแล้ว"', 'active')]);
  }

  if (/^(✅\s*)?ส่งครบแล้ว|^เสร็จ|^จบ/.test(t) || t === 'action=finish') {
    const s = getSession_(userId);
    if (!s) return reply_(ev, [txt_('ยังไม่มีรอบส่งที่เปิดอยู่ กด "ส่งรูปบิล" เพื่อเริ่มครับ', 'idle')]);
    endSession_(userId);
    const head = ['🧾 สรุปรอบ ' + s.id, 'จำนวนรูป: ' + s.count + ' รูป'];
    if (s.reports) head.push('หน้ารายงาน: ' + s.reports + ' หน้า');
    if (s.ok) head.push('บิล: ' + s.ok + ' ใบ' + (s.check ? ' (ควรตรวจซ้ำ ' + s.check + ' ใบ)' : '') + ' ยอดรวม ' + baht_(s.total) + ' บาท');
    if (s.dup) head.push('บิลที่น่าจะส่งซ้ำ: ' + s.dup + ' ใบ (ไม่นับรวมยอด)');
    if (s.fail) head.push('อ่านไม่ได้: ' + s.fail + ' รูป');
    const msgs = [head.join('\n')];
    if (s.reports || Object.keys(s.manual || {}).length) {
      try { msgs.push.apply(msgs, finishReports_(s)); }
      catch (x) { logError_(x, 'finishReports'); msgs.push('⚠️ สรุปยอดรายวันไม่สำเร็จ: ' + String(x.message || x).slice(0, 200)); }
    }
    msgs[msgs.length - 1] += '\n\nบันทึกเรียบร้อย ขอบคุณครับ 🙏';
    return reply_(ev, msgs.slice(0, 5).map(m => txt_(m.slice(0, 4900), 'idle')));
  }

  if (/^สถานะ/.test(t)) {
    const s = getSession_(userId);
    return reply_(ev, [txt_(s
      ? 'รอบ ' + s.id + ' (' + (s.branch || '-') + ') รับแล้ว ' + s.count + ' รูป'
      : 'ยังไม่มีรอบส่งที่เปิดอยู่', s ? 'active' : 'idle')]);
  }

  const mb = t.match(/^สาขา\s*(?:ที่)?\s*(\d+)\s*$/);
  if (mb) {
    if (user.role !== 'แอดมิน') return reply_(ev, [txt_('คุณลงทะเบียนเป็น ' + user.branch + ' ถ้าย้ายสาขา พิมพ์ "ลงทะเบียน <รหัสของสาขาใหม่>" ครับ', 'idle')]);
    const b = 'สาขา ' + mb[1];
    const s = getSession_(userId) || newSession_(userId, user);
    s.branch = b; saveSession_(userId, s);
    return reply_(ev, [txt_('🏷 รอบนี้บันทึกเป็น ' + b + ' (รายงานที่มีชื่อสาขาพิมพ์อยู่จะใช้ตามรายงาน)', 'active')]);
  }

  // --- ยอดนับมือ ---
  const man = parseManual_(t);
  if (man) return handleManual_(ev, user, man);

  const s = getSession_(userId);
  return reply_(ev, [txt_(s
    ? 'ส่งรูปรายงานได้เลยครับ หรือพิมพ์ยอดนับมือ เช่น\n' + MANUAL_EXAMPLE + '\nเสร็จแล้วกด "✅ ส่งครบแล้ว"'
    : 'กดปุ่ม "ส่งรูปบิล" ด้านล่างเพื่อเริ่มส่งรายงานครับ (พิมพ์ "วิธีใช้" เพื่อดูขั้นตอน)', s ? 'active' : 'idle')]);
}

function handleImage_(ev, user) {
  const userId = ev.source.userId;
  if (!getSession_(userId)) {
    return reply_(ev, [txt_('กรุณากดปุ่ม "ส่งรูปบิล" ก่อน แล้วค่อยส่งรูปนะครับ', 'idle')]);
  }
  startLoading_(userId);

  // รูปเดิมเป๊ะ (ไบต์ตรงกัน) ที่บันทึกสำเร็จไปแล้ว → ไม่บันทึกซ้ำ ไม่เรียก Gemini
  const blob = getLineContent_(ev.message.id);
  const hash = imgHash_(blob);
  const seen = findHash_(hash);
  if (seen) {
    return reply_(ev, [txt_('🔁 รูปนี้เคยส่งแล้วเมื่อ ' + seen.when + ' โดย ' + seen.sender + ' (' + seen.result + ')\nไม่ได้บันทึกซ้ำ ส่งรูปถัดไปได้เลยครับ', 'active')]);
  }

  let s, no;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    s = getSession_(userId);
    s.count += 1; no = s.count;
    saveSession_(userId, s);
  } finally { lock.releaseLock(); }

  const sentAt = new Date(ev.timestamp || Date.now());
  const sender = displayName_(userId);
  let file = null;
  try { file = saveImage_(blob, s.id, no, sender); } catch (x) { logError_(x, 'saveImage'); }
  const url = file ? file.getUrl() : '';
  const driveWarn = file ? '' : '\n⚠️ เก็บรูปลง Drive ไม่ได้ (พื้นที่อาจเต็ม) แต่บันทึกตัวเลขแล้ว แจ้งแอดมินด้วยครับ';
  const markSeen = (result) => { try { saveHash_(hash, sender, s.id, no, result, url); } catch (x) { logError_(x, 'saveHash'); } };

  let doc = null, bill = null, err = null;
  try { doc = readDoc_(blob); } catch (x) { logError_(x, 'readDoc'); }

  // ---- รายงานประจำวัน ----
  if (doc && KIND_LABEL[doc.doc_kind]) {
    let msg, ok = true, res = null;
    try {
      res = processReport_(doc, { fallbackBranch: s.branch || user.branch || UNKNOWN_BRANCH, session: s.id, no: no, sender: sender, url: url });
      msg = reportPageMessage_(no, doc, res.out, res.branch) + (res.dateWarn ? '\n' + res.dateWarn : '') + driveWarn;
      if (user.role !== 'แอดมิน' && doc.branch && user.branch && res.branch !== user.branch) {
        msg += '\n⚠️ รายงานนี้เป็นของ ' + res.branch + ' แต่คุณลงทะเบียนไว้ที่ ' + user.branch + ' (บันทึกตามรายงาน)';
      }
    } catch (x) {
      ok = false; logError_(x, 'saveReport');
      msg = '⚠️ รูปที่ ' + no + ' อ่านรายงานไม่สำเร็จ (เก็บรูปไว้แล้ว): ' + String(x.message || x).slice(0, 150);
    }
    lock.waitLock(30000);
    try {
      const cur = getSession_(userId) || s;
      if (ok) {
        cur.reports = (cur.reports || 0) + 1;
        cur.touched = cur.touched || {};
        cur.touched[res.branch + '|' + res.iso] = 1;
        if (!cur.lastIso || res.iso > cur.lastIso) cur.lastIso = res.iso;
        if (doc.branch && user.role === 'แอดมิน' && !cur.branch) cur.branch = res.branch;
      } else cur.fail += 1;
      saveSession_(userId, cur);
    } finally { lock.releaseLock(); }
    if (ok) markSeen(KIND_SHORT[doc.doc_kind] + ' ' + res.branch + ' ' + thaiDate_(res.iso));
    return reply_(ev, [txt_(msg, 'active')]);
  }

  // ---- บิลทั่วไป ----
  if (doc && doc.doc_kind === 'other') bill = { is_bill: false, note: doc.note || '' };
  else { try { bill = readBill_(blob); } catch (x) { err = x; logError_(x, 'readBill'); } }

  const sh = sheet_(MAIN.BILLS);
  let msg, status, total = 0, needCheck = false, dup = null;
  if (bill && bill.is_bill) {
    const chk = checkBill_(bill);
    needCheck = !chk.ok || bill.confidence === 'low';
    total = num_(bill.total);
    status = needCheck ? 'ควรตรวจสอบ' : 'อ่านแล้ว';
    dup = findDupBill_(sh, bill);
    if (dup) { status = 'อาจซ้ำ'; bill.note = ('ซ้ำกับ ' + dup + (bill.note ? ' · ' + bill.note : '')).slice(0, 300); }
    const meta = { sentAt: sentAt, session: s.id, no: no, sender: sender, userId: userId };
    sh.appendRow(billRow_(bill, chk, meta, url, status));
    const items = itemRows_(bill, chk, meta);
    if (items.length && !dup) {
      const ish = sheet_(MAIN.ITEMS);
      ish.getRange(ish.getLastRow() + 1, 1, items.length, ITEM_HEADERS.length).setValues(items);
    }
    msg = dup
      ? '🔁 รูปที่ ' + no + ' น่าจะเป็นบิลที่ส่งไปแล้ว (' + dup + ')\nร้าน ' + (bill.seller_name || '-') + ' · ' + (bill.date || '-') + ' · ' + baht_(total) +
        ' บาท\nบันทึกไว้เป็น "อาจซ้ำ" ไม่นับรวมยอด ถ้าเป็นบิลคนละใบจริง แอดมินแก้สถานะในชีต bills ได้'
      : billMessage_(bill, chk, no, needCheck);
    markSeen(dup ? 'บิลอาจซ้ำ' : 'บิล ' + (bill.seller_name || '') + ' ' + baht_(total) + ' บาท');
  } else {
    status = err ? 'อ่านไม่สำเร็จ' : 'ไม่ใช่บิล';
    const row = new Array(BILL_HEADERS.length).fill('');
    row[0] = sentAt; row[1] = s.id; row[2] = no; row[3] = sender; row[4] = userId;
    row[BILL_HEADERS.indexOf('ลิงก์รูป')] = url;
    row[BILL_HEADERS.indexOf('สถานะ')] = status;
    row[BILL_HEADERS.indexOf('หมายเหตุ')] = err ? String(err.message || err).slice(0, 300) : (bill && bill.note) || '';
    sh.appendRow(row);
    msg = err
      ? '⚠️ รูปที่ ' + no + ' ระบบอ่านไม่สำเร็จ (เก็บรูปไว้แล้ว แอดมินจะตรวจให้)'
      : '🤔 รูปที่ ' + no + ' ดูไม่เหมือนรายงานหรือบิล ลองถ่ายใหม่ให้เห็นทั้งหน้าและชัดขึ้นนะครับ';
  }

  lock.waitLock(30000);
  try {
    const cur = getSession_(userId) || s;
    if (status === 'อ่านแล้ว' || status === 'ควรตรวจสอบ') { cur.ok += 1; cur.total += total; }
    else if (status === 'อาจซ้ำ') cur.dup = (cur.dup || 0) + 1;
    else cur.fail += 1;
    if (needCheck) cur.check += 1;
    saveSession_(userId, cur);
  } finally { lock.releaseLock(); }

  reply_(ev, [txt_(msg, 'active')]);
}

/* =========================  กันส่งซ้ำ  ========================= */

function imgHash_(blob) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, blob.getBytes())
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}

function hashSheet_() {
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID'));
  let sh = ss.getSheetByName(MAIN.HASH);
  if (!sh) { sh = ensureSheet_(ss, MAIN.HASH, HASH_H); sh.hideSheet(); }
  return sh;
}

/** หา hash ในชีต "รูปที่รับแล้ว" → {when, sender, result} หรือ null */
function findHash_(hash) {
  try {
    const sh = hashSheet_();
    if (sh.getLastRow() < 2) return null;
    const cell = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(hash).matchEntireCell(true).findNext();
    if (!cell) return null;
    const r = sh.getRange(cell.getRow(), 1, 1, HASH_H.length).getValues()[0];
    return { when: r[1] instanceof Date ? fmt_(r[1], 'dd/MM HH:mm') : String(r[1]), sender: r[2] || '-', result: r[5] || '-' };
  } catch (x) { logError_(x, 'findHash'); return null; }
}

function saveHash_(hash, sender, session, no, result, url) {
  hashSheet_().appendRow([hash, new Date(), sender, session, no, result, url]);
}

const normName_ = (v) => String(v || '').toLowerCase().replace(/บริษัท|จำกัด|\(มหาชน\)|ห้างหุ้นส่วน|หจก\.?|บจก\.?|[\s.,\-()]/g, '');
const anyIso_ = (v) => (Object.prototype.toString.call(v) === '[object Date]' || typeof v === 'number') ? dkey_(v) : isoDate_(v);

/** บิลซ้ำ: เลขที่บิล+ร้านเดียวกัน หรือ วันที่+ร้าน+ยอดสุทธิเดียวกัน → "รอบ X รูปที่ Y" หรือ null */
function findDupBill_(sh, b) {
  const last = sh.getLastRow();
  if (last < 2) return null;
  const from = Math.max(2, last - 3000);
  const H = BILL_HEADERS, col = (n) => H.indexOf(n);
  const rows = sh.getRange(from, 1, last - from + 1, H.length).getValues();
  const seller = normName_(b.seller_name), billNo = normName_(b.bill_no), iso = isoDate_(b.date), total = n2_(b.total);
  if (!seller) return null;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (['อ่านแล้ว', 'ควรตรวจสอบ'].indexOf(r[col('สถานะ')]) < 0) continue;
    if (normName_(r[col('ผู้ขาย')]) !== seller) continue;
    const sameNo = billNo && normName_(r[col('เลขที่บิล')]) === billNo;
    const sameDayTotal = iso && total != null && anyIso_(r[col('วันที่บิล')]) === iso && near_(num_(r[col('ยอดสุทธิ')]), total, 0.01);
    if (sameNo || sameDayTotal) return 'รอบ ' + r[col('รอบส่ง')] + ' รูปที่ ' + r[col('รูปที่')];
  }
  return null;
}

/** ต่างกันแค่ 1 ตัวอักษร (ความยาวเท่ากัน) */
function oneOff_(a, b) {
  a = String(a); b = String(b);
  if (a === b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++d > 1) return false;
  return d === 1;
}

/** แถวที่มีอยู่แล้วในชีตดิบ: keys = set ของคีย์, byLine = "สาขา|วันที่|ลำดับ" → [เลขที่] */
function existingDocs_(sh, H, docField) {
  const out = { keys: {}, byLine: {} };
  const last = sh.getLastRow();
  if (last < 2) return out;
  const iD = H.indexOf(docField), iL = H.indexOf('ลำดับ'), iK = H.length - 1;
  sh.getRange(2, 1, last - 1, H.length).getValues().forEach(r => {
    const k = String(r[iK]); if (!k) return;
    out.keys[k] = 1;
    if (r[iL] === '' || r[iL] == null) return;
    const lk = k.slice(0, k.lastIndexOf('|')) + '|' + r[iL];
    (out.byLine[lk] = out.byLine[lk] || []).push(String(r[iD]));
  });
  return out;
}

/** แถวใหม่ที่ลำดับเดียวกันกับแถวเดิม แต่เลขที่ต่างกัน 1 ตัว → น่าจะ AI อ่านผิด */
function nearDoc_(ex, prefix, line, doc) {
  if (ex.keys[prefix + '|' + doc] || line === '' || line == null) return '';
  const hit = (ex.byLine[prefix + '|' + line] || []).find(d => oneOff_(d, doc));
  return hit ? 'เลขที่อาจอ่านผิด (มี ' + hit + ' ในลำดับเดียวกันแล้ว)' : '';
}

/* =========================  ผู้ใช้ / ลงทะเบียน  ========================= */

function getUser_(userId) {
  const cache = CacheService.getScriptCache();
  const k = 'U_' + userId;
  const hit = cache.get(k);
  if (hit) return JSON.parse(hit) || null;
  let user = null;
  const sh = sheet_(MAIN.STAFF);
  const last = sh.getLastRow();
  if (last > 1) {
    const row = sh.getRange(2, 1, last - 1, STAFF_H.length).getValues().find(r => r[0] === userId);
    if (row && row[4] !== 'ระงับ') user = { userId: userId, name: row[1], branch: row[2], role: row[3] || 'พนักงาน' };
  }
  cache.put(k, JSON.stringify(user || 0), 300);
  return user;
}

function registerUser_(userId, branch, role) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = sheet_(MAIN.STAFF);
    const row = [userId, displayName_(userId), branch, role, 'ใช้งาน', new Date()];
    const last = sh.getLastRow();
    const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(r => r[0]) : [];
    const i = ids.indexOf(userId);
    if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
    else sh.appendRow(row);
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('U_' + userId);
  if (branch) addBranch_(branch);
}

function staffList_() {
  const sh = sheet_(MAIN.STAFF);
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, STAFF_H.length).getValues()
    .filter(r => r[0] && r[4] !== 'ระงับ')
    .map(r => ({ userId: r[0], name: r[1], branch: r[2], role: r[3] || 'พนักงาน' }));
}

/** สาขาที่ตั้งไว้ในไฟล์ตั้งค่า (ตามลำดับ) + สาขาที่เคยพบในรายงาน */
function branches_() {
  const conf = Object.keys(settings_().BRANCHES || {}).map(branchLabel_);
  return conf.concat(seenBranches_().filter(b => conf.indexOf(b) < 0));
}
function seenBranches_() {
  try { return JSON.parse(prop_('BRANCHES') || '[]'); } catch (e) { return []; }
}

/** เพิ่มสาขาใหม่ในรายการ แล้วอัปเดต dropdown ในไฟล์รายเดือน */
function addBranch_(b, ss) {
  if (!b || b === UNKNOWN_BRANCH) return;
  if (branches_().indexOf(b) >= 0) { if (ss) updateBranchLists_(ss); return; }
  const list = seenBranches_();
  if (list.indexOf(b) < 0) {
    list.push(b);
    list.sort((x, y) => (parseInt(x.replace(/\D/g, ''), 10) || 0) - (parseInt(y.replace(/\D/g, ''), 10) || 0) || x.localeCompare(y));
    PropertiesService.getScriptProperties().setProperty('BRANCHES', JSON.stringify(list));
    Object.keys(PropertiesService.getScriptProperties().getProperties()).filter(k => /^MS_/.test(k)).forEach(k => {
      try { updateBranchLists_(SpreadsheetApp.openById(prop_(k))); } catch (e) { }
    });
  } else if (ss) updateBranchLists_(ss);
}

/* ---- ไฟล์ตั้งค่า (ตั้งค่า.gs) ---- */
function settings_() {
  try { return (typeof SETTINGS !== 'undefined' && SETTINGS) || {}; } catch (e) { return {}; }
}
const normCode_ = (c) => String(c == null ? '' : c).trim().toUpperCase();

/** รหัส → {role, branch} จากไฟล์ตั้งค่า */
function codeMap_() {
  const S = settings_(), map = {};
  Object.keys(S.BRANCHES || {}).forEach(b => {
    const c = normCode_(S.BRANCHES[b]);
    if (c) map[c] = { role: 'พนักงาน', branch: branchLabel_(b) };
  });
  (S.ADMIN_CODES || []).forEach(c => { c = normCode_(c); if (c) map[c] = { role: 'แอดมิน', branch: '' }; });
  return map;
}

/** tok = คำหลัง "ลงทะเบียน" (ตัวสุดท้ายคือรหัส; รองรับแบบเก่า "2 รหัส" / "แอดมิน รหัส") */
function resolveCode_(tok) {
  const code = normCode_(tok[tok.length - 1]);
  const S = settings_();
  if (S.BRANCHES || S.ADMIN_CODES) return codeMap_()[code] || null;
  // ยังไม่มีไฟล์ตั้งค่า → ใช้รหัสเดิมใน Script properties
  if (code === normCode_(prop_('ADMIN_CODE'))) return { role: 'แอดมิน', branch: '' };
  const n = tok.slice(0, -1).join(' ').match(/(\d+)/);
  if (n && code === normCode_(prop_('REG_CODE'))) return { role: 'พนักงาน', branch: 'สาขา ' + n[1] };
  return null;
}

function codeListText_() {
  const S = settings_();
  const L = Object.keys(S.BRANCHES || {}).map(b => '• ' + branchLabel_(b) + ': ' + S.BRANCHES[b]);
  (S.ADMIN_CODES || []).forEach(c => L.push('• แอดมิน: ' + c));
  return L.join('\n') || '(ยังไม่ได้ตั้งค่าในไฟล์ ตั้งค่า.gs)';
}

/** ตรวจไฟล์ตั้งค่า → รายการปัญหา (ว่าง = ใช้ได้) */
function checkSettings_() {
  const S = settings_(), errs = [], seen = {};
  if (!S.BRANCHES && !S.ADMIN_CODES) return ['ไม่พบ SETTINGS (ยังไม่ได้สร้างไฟล์ ตั้งค่า.gs)'];
  const add = (c, who) => {
    c = normCode_(c);
    if (!c) return errs.push(who + ' ไม่มีรหัส');
    if (/\s/.test(c)) errs.push(who + ' รหัสมีเว้นวรรค');
    if (/CHANGE-?ME/i.test(c)) errs.push(who + ' ยังเป็นรหัสตัวอย่าง (CHANGE-ME) — เปลี่ยนเป็นรหัสของร้าน หรือลบบรรทัดสาขาที่ไม่มี');
    if (seen[c]) errs.push('รหัส ' + c + ' ซ้ำกัน (' + seen[c] + ' กับ ' + who + ')');
    seen[c] = who;
  };
  Object.keys(S.BRANCHES || {}).forEach(b => {
    if (!/^สาขา\s*\d+$/.test(String(b).trim())) errs.push('ชื่อ "' + b + '" ควรเป็น "สาขา <เลข>"');
    add(S.BRANCHES[b], b);
  });
  (S.ADMIN_CODES || []).forEach((c, i) => add(c, 'แอดมิน ' + (i + 1)));
  if (!(S.ADMIN_CODES || []).length) errs.push('ยังไม่มีรหัสแอดมิน');
  return errs;
}

/** เรียกจากเมนู Apps Script หลังแก้ไฟล์ตั้งค่า: ตรวจรหัส + อัปเดตรายการสาขาในไฟล์รายเดือน */
function checkSettings() {
  const errs = checkSettings_();
  if (errs.length) throw new Error('ไฟล์ตั้งค่ามีปัญหา:\n' + errs.join('\n'));
  Object.keys(PropertiesService.getScriptProperties().getProperties()).filter(k => /^MS_/.test(k)).forEach(k => {
    try { updateBranchLists_(SpreadsheetApp.openById(prop_(k))); } catch (e) { }
  });
  Logger.log('ตั้งค่าถูกต้อง\nสาขา: ' + branches_().join(', ') + '\n' + codeListText_());
}

function registerHelp_() {
  return 'บัญชีนี้สำหรับพนักงานร้านครับ\nลงทะเบียนโดยพิมพ์:\nลงทะเบียน <รหัส>\nเช่น "ลงทะเบียน 123456"\n(ขอรหัสของสาขาจากแอดมิน)';
}

function howTo_() {
  return 'วิธีส่งยอดปิดร้านทุกวัน\n' +
    '1) กด "ส่งรูปบิล"\n' +
    '2) ถ่ายรูปรายงานจาก POS ทุกหน้า ให้เห็นหัวรายงานและบรรทัดรวม\n' +
    '   • รายงานใบส่งของ (เขียนวิธีรับเงินในช่องจ่ายแล้ว: สด / bbl / ออมสิน)\n' +
    '   • รายงานใบกำกับภาษีอย่างย่อ\n' +
    '   • รายงานชำระด้วยบัตร/พร้อมเพย์\n' +
    '3) พิมพ์ยอดนับมือ เช่น\n   ' + MANUAL_EXAMPLE + '\n' +
    '4) กด "✅ ส่งครบแล้ว" ระบบจะสรุปยอดและบอกถ้ามีอะไรไม่ตรง\n\n' +
    'ส่งรูปซ้ำได้ ระบบไม่บันทึกซ้ำ · ยอดผิดพิมพ์ใหม่ได้ ระบบใช้ค่าล่าสุด';
}

function welcomeMsg_(user) {
  return txt_('สวัสดีครับ 👋 บัญชีนี้ใช้ส่งยอดปิดร้านและรูปบิลของร้าน\n\n' + (user ? howTo_() : registerHelp_()), 'idle');
}

/* =========================  ยอดนับมือ (พิมพ์ใน LINE)  ========================= */

/** "เก๊ะ 16221 kshop 17240 คชจปลีก 0 คชจส่ง 0 คูปอง 0 วันที่ 9/12" → {vals, iso} */
function parseManual_(t) {
  const s = String(t || '').replace(/,(?=\d{3}\b)/g, '');
  const re = /(เงินสดเก๊ะ|เก๊ะ|เก็ะ|เงินสด|k\s*-?\s*shop|เค\s*ช[็]?อป|คชจ\.?\s*ปลีก|คชจ\.?\s*ส่ง|ค่าใช้จ่าย\s*ปลีก|ค่าใช้จ่าย\s*ส่ง|คชจ\.?|ค่าใช้จ่าย|คูปอง)\s*[:=]?\s*(-?\d+(?:\.\d+)?)/gi;
  const vals = {};
  let m, n = 0;
  while ((m = re.exec(s))) {
    const k = m[1].toLowerCase().replace(/\s/g, '');
    let f;
    if (/เก๊ะ|เก็ะ|เงินสด/.test(k)) f = 'drawer';
    else if (/shop|เคช/.test(k)) f = 'kshop';
    else if (/ส่ง/.test(k)) f = 'expW';
    else if (/คูปอง/.test(k)) f = 'coupon';
    else f = 'expR';
    vals[f] = Number(m[2]); n++;
  }
  if (!n) return null;
  let iso = '';
  const dm = s.match(/วันที่\s*(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?/);
  if (dm) {
    let y = dm[3] ? +dm[3] : +fmt_(new Date(), 'yyyy');
    if (y < 100) y += y > 40 ? 2500 : 2000;
    if (y > 2400) y -= 543;
    iso = y + '-' + pad2_(dm[2]) + '-' + pad2_(dm[1]);
  }
  return { vals: vals, iso: iso };
}

function handleManual_(ev, user, man) {
  const userId = ev.source.userId;
  const s = getSession_(userId);
  const branch = (s && s.branch) || user.branch;
  if (!branch) return reply_(ev, [txt_('แอดมินต้องพิมพ์ "สาขา 2" (เลขสาขา) ก่อน แล้วค่อยพิมพ์ยอดนับมือครับ', s ? 'active' : 'idle')]);
  const iso = man.iso || (s && s.lastIso) || fmt_(new Date(), 'yyyy-MM-dd');
  const ss = monthSS_(+iso.slice(0, 4), +iso.slice(5, 7));
  const row = saveManual_(ss, branch, iso, man.vals, displayName_(userId));
  addBranch_(branch, ss);
  if (s) {
    s.manual = s.manual || {}; s.manual[branch + '|' + iso] = 1;
    s.touched = s.touched || {}; s.touched[branch + '|' + iso] = 1;
    saveSession_(userId, s);
  }
  const L = ['✍️ บันทึกยอดนับมือ ' + branch + ' วันที่ ' + thaiDate_(iso)];
  MAN_FIELDS.forEach(x => { if (row[x.col] !== '' && row[x.col] != null) L.push('  ' + x.col + ': ' + (x.f === 'coupon' ? row[x.col] + ' ใบ' : baht_(row[x.col]))); });
  const miss = MAN_FIELDS.filter(x => row[x.col] === '' || row[x.col] == null).map(x => x.label);
  if (miss.length) L.push('ยังไม่ได้กรอก: ' + miss.join(', ') + ' (ไม่มีให้พิมพ์ 0)');
  L.push('ผิดวันที่? พิมพ์ใหม่พร้อม "วันที่ 9/12"');
  return reply_(ev, [txt_(L.join('\n'), s ? 'active' : 'idle')]);
}

function saveManual_(ss, branch, iso, vals, who) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = ss.getSheetByName(SH.MANUAL);
    const key = branch + '|' + iso;
    const last = sh.getLastRow();
    const keys = last > 1 ? sh.getRange(2, MAN_H.length, last - 1, 1).getValues().map(r => String(r[0])) : [];
    const i = keys.indexOf(key);
    const row = i >= 0 ? sh.getRange(i + 2, 1, 1, MAN_H.length).getValues()[0] : new Array(MAN_H.length).fill('');
    row[0] = toDate_(iso); row[1] = branch;
    MAN_FIELDS.forEach(x => { if (vals[x.f] != null) row[MAN_H.indexOf(x.col)] = vals[x.f]; });
    row[MAN_H.indexOf('ผู้บันทึก')] = who;
    row[MAN_H.indexOf('บันทึกเมื่อ')] = new Date();
    row[MAN_H.length - 1] = key;
    if (i >= 0) sh.getRange(i + 2, 1, 1, MAN_H.length).setValues([row]);
    else sh.getRange(last + 1, 1, 1, MAN_H.length).setValues([row]);
    const o = {}; MAN_H.forEach((h, j) => o[h] = row[j]);
    return o;
  } finally { lock.releaseLock(); }
}

/* =========================  Gemini  ========================= */

const S_ = (d) => ({ type: 'STRING', nullable: true, description: d });

const N_ = (d) => ({ type: 'NUMBER', nullable: true, description: d });

const BILL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_bill: { type: 'BOOLEAN', description: 'true ถ้าเป็นบิล ใบเสร็จ ใบสั่งซื้อ ใบรายการ ใบส่งของ ใบกำกับภาษี หรือเอกสารซื้อขาย' },
    doc_type: S_('ชื่อเอกสารตามที่พิมพ์บนหัวกระดาษ เช่น ใบสั่งซื้อสินค้า, ใบรายการ, ใบเสร็จรับเงิน, ใบกำกับภาษี, ใบส่งของ'),
    is_tax_invoice: { type: 'BOOLEAN', description: 'true เฉพาะเมื่อเป็นใบกำกับภาษี ถ้าเขียนว่า "ไม่ใช่ใบกำกับภาษี" ให้เป็น false' },
    date: S_('วันที่บนเอกสาร แปลงเป็น YYYY-MM-DD ปี ค.ศ. (บิลไทยมักเป็น DD/MM/พ.ศ. เช่น 17/12/2569 → 2026-12-17)'),
    bill_no: S_('เลขที่เอกสาร เช่น 0694540 หรือ N261202478 (คัดลอกตามที่เห็น รวมตัวอักษรนำหน้า)'),
    seller_name: S_('ชื่อร้าน/บริษัทผู้ออกเอกสาร (หัวกระดาษ) รวมชื่อภาษาอังกฤษถ้ามี'),
    seller_license: S_('เลขใบอนุญาตขายยาของผู้ขาย เช่น กบ7/2559 (มักอยู่ในวงเล็บหรือหลังคำว่า ใบอนุญาตเลขที่)'),
    seller_tax_id: S_('เลขประจำตัวผู้เสียภาษี 13 หลักของผู้ขาย'),
    seller_phone: S_('เบอร์โทรของผู้ขาย ตัวเลขล้วน'),
    buyer_name: S_('ชื่อลูกค้า/สมาชิก/ร้านผู้ซื้อ เช่น จาก "ชื่อสมาชิก", "ชื่อลูกค้า" หรือ "หมายเหตุ" ที่ระบุชื่อร้าน'),
    buyer_code: S_('รหัสลูกค้าหรือรหัสสมาชิก เช่น 0103792 หรือ 5071'),
    buyer_license: S_('เลขใบอนุญาตของร้านผู้ซื้อ ถ้ามี เช่น กบ7/2564'),
    buyer_phone: S_('เบอร์โทรของผู้ซื้อ ถ้ามี ตัวเลขล้วน'),
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          line_no: { type: 'INTEGER', nullable: true, description: 'ลำดับบรรทัด' },
          name: { type: 'STRING', description: 'ชื่อสินค้าตามที่พิมพ์ทั้งหมด รวมขนาด/วงเล็บ เช่น "เพ็ญภาค ใหญ่ 300 ลบ.ซม(ป้ายใหม่ 50บาท)"' },
          location: S_('คอลัมน์ ที่เก็บ/คลัง เช่น THS, MC'),
          qty: N_('จำนวน'),
          unit: S_('หน่วย เช่น แผง, กล่อง, กล่องเล็ก, ขวด, โหล, กระป๋อง, แผ่น, เม็ด'),
          unit_price: N_('ราคาต่อหน่วย'),
          amount: N_('จำนวนเงินของบรรทัด (ราคารวมของบรรทัดนั้น)'),
        },
        required: ['name'],
      },
    },
    subtotal: N_('รวมเงิน = ผลรวมของรายการก่อนหักส่วนลด'),
    discount: N_('ส่วนลด'),
    vat: N_('ภาษีมูลค่าเพิ่ม ถ้ามีแยกบรรทัด'),
    total: N_('ยอดสุทธิที่ต้องจ่าย เช่น "ยอดจ่าย", "ยอดรวมเงินทั้งสิ้น", "รวมทั้งสิ้น"'),
    paid: N_('รับเงินมา/เงินที่ลูกค้าจ่าย'),
    change: N_('เงินทอน'),
    payment_method: S_('เงินสด, โอน, บัตร, เครดิต ฯลฯ ถ้าเอกสารระบุ'),
    credit_days: N_('จำนวนวันเครดิต จาก "กำหนดชำระ X วัน"'),
    salesperson: S_('พนักงานขาย/รหัสผู้ขาย เช่น nok'),
    points: N_('แต้มสะสม'),
    category: { type: 'STRING', enum: CFG.CATEGORIES },
    confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
    note: S_('สิ่งที่อ่านไม่ชัด หรือข้อสังเกต (ภาษาไทยสั้นๆ)'),
  },
  required: ['is_bill', 'items', 'category', 'confidence'],
};

const BILL_PROMPT =
  'คุณเป็นผู้ช่วยบัญชีของร้านขายยาในประเทศไทย อ่านเอกสารในรูปแล้วกรอกข้อมูลตาม schema\n' +
  'กติกา:\n' +
  '1. อ่านเฉพาะสิ่งที่เห็นในรูป ห้ามเดา ช่องที่ไม่มีหรืออ่านไม่ออกให้ใส่ null (ถ้าเป็นช่องสำคัญให้บอกใน note)\n' +
  '2. ตัวเลขเป็นตัวเลขล้วน ไม่มีคอมม่า ไม่มีคำว่าบาท (1,147.91 → 1147.91)\n' +
  '3. วันที่บิลไทยมักเป็น วัน/เดือน/ปี พ.ศ. ให้แปลงเป็น YYYY-MM-DD ปี ค.ศ. (ลบ 543)\n' +
  '4. ผู้ขาย = ร้านที่พิมพ์อยู่หัวกระดาษ, ผู้ซื้อ = ชื่อสมาชิก/ชื่อลูกค้า/ร้านในหมายเหตุ\n' +
  '   ชื่อบนหัวกระดาษอาจมีตัวเลขนำหน้าเป็นเลขสาขา เช่น "2ไทยสวัสดิ์เภสัช" ให้คัดลอกตามจริง\n' +
  '5. รายการสินค้า: อ่านทุกบรรทัดตามลำดับ บิลบางแบบพิมพ์ชื่อสินค้าหนึ่งบรรทัด แล้วจำนวน/หน่วย/ราคา/รวม อยู่บรรทัดถัดไป ให้รวมเป็นรายการเดียว\n' +
  '   สินค้าแถม/ราคา 0 ก็ต้องใส่ด้วย\n' +
  '6. subtotal = "รวมเงิน", total = "ยอดจ่าย" หรือ "ยอดรวมเงินทั้งสิ้น", paid = "รับเงินมา", change = "เงินทอน"\n' +
  '7. category: ถ้าเป็นการซื้อยา/เวชภัณฑ์/สินค้ามาขายต่อ ให้ "ซื้อยา/เวชภัณฑ์เข้าร้าน" ถ้าเป็นบิลขายให้ลูกค้าปลีก (มีรับเงิน/เงินทอน/แต้มสะสม) ให้ "ขายสินค้า (รายรับ)"\n' +
  '8. confidence = low ถ้ารูปเบลอ ตัดขาด หรือตัวเลขสำคัญอ่านไม่ชัด\n' +
  '9. ถ้าไม่ใช่เอกสารซื้อขาย ให้ is_bill=false, items=[]';

function readBill_(blob) {
  const key = prop_('GEMINI_API_KEY');
  const model = prop_('GEMINI_MODEL') || CFG.MODEL_PREFS[0];
  const payload = {
    contents: [{
      role: 'user',
      parts: [
        { text: BILL_PROMPT },
        { inline_data: { mime_type: blob.getContentType() || 'image/jpeg', data: Utilities.base64Encode(blob.getBytes()) } },
      ],
    }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: BILL_SCHEMA, temperature: 0 },
  };
  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = UrlFetchApp.fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
      { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload),
        headers: { 'x-goog-api-key': key }, muteHttpExceptions: true });
    const code = res.getResponseCode();
    if (code === 200) {
      const j = JSON.parse(res.getContentText());
      const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      const text = parts.map(p => p.text || '').join('');
      if (!text) throw new Error('Gemini ไม่ส่งผลลัพธ์: ' + res.getContentText().slice(0, 300));
      return fixBill_(JSON.parse(text));
    }
    lastErr = code + ' ' + res.getContentText().slice(0, 300);
    if (code === 429 || code >= 500) { Utilities.sleep(1500 * (attempt + 1)); continue; }
    break;
  }
  throw new Error('Gemini error ' + lastErr);
}

function fixBill_(b) {
  if (b.date) {
    let m = String(b.date).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) { // เผื่อโมเดลส่ง DD/MM/YYYY มา
      const t = String(b.date).match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/);
      if (t) m = [null, t[3], t[2], t[1]];
    }
    if (m) {
      let y = +m[1];
      if (y > 2400) y -= 543;
      b.date = y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    }
  }
  b.items = (b.items || []).filter(i => i && i.name);
  b.items.forEach((i, k) => { if (i.line_no == null) i.line_no = k + 1; });
  ['seller_phone', 'buyer_phone'].forEach(f => { if (b[f]) b[f] = String(b[f]).replace(/\D/g, ''); });
  b.direction = direction_(b);
  if (b.direction === 'ขาย') b.category = 'ขายสินค้า (รายรับ)';
  if (b.direction === 'ซื้อ' && b.category === 'ขายสินค้า (รายรับ)') b.category = 'ซื้อยา/เวชภัณฑ์เข้าร้าน';
  return b;
}

function direction_(b) {
  const names = String(prop_('SHOP_NAMES') || '').split(',').map(s => norm_(s)).filter(Boolean);
  if (!names.length) return '';
  const hit = (v) => { const n = norm_(v); return !!n && names.some(x => n.indexOf(x) >= 0); };
  if (hit(b.seller_name)) return 'ขาย';
  if (hit(b.buyer_name)) return 'ซื้อ';
  return '';
}

function norm_(s) { return String(s || '').toLowerCase().replace(/[\s\.\-()\/]/g, ''); }

function checkLine_(i) {
  if (i.qty == null || i.unit_price == null) return i.amount == null ? 'ไม่มีตัวเลข' : '';
  const calc = Math.round(num_(i.qty) * num_(i.unit_price) * 100) / 100;
  if (i.amount == null) { i.amount = calc; return 'คำนวณเอง'; }
  const tol = Math.max(0.05, Math.abs(calc) * 0.005);
  return Math.abs(calc - num_(i.amount)) <= tol ? 'ตรง' : 'ไม่ตรง (' + baht_(calc) + ')';
}

function checkBill_(b) {
  const issues = [];
  const lines = (b.items || []).map(checkLine_);
  const bad = lines.map((r, k) => /^ไม่ตรง/.test(r) ? (k + 1) : 0).filter(Boolean);
  if (bad.length) issues.push('บรรทัด ' + bad.join(',') + ' จำนวน×ราคาไม่ตรง');

  const total = b.total != null ? num_(b.total) : null;
  if (total == null) issues.push('ไม่พบยอดสุทธิ');
  const sumItems = Math.round((b.items || []).reduce((a, i) => a + num_(i.amount), 0) * 100) / 100;
  if (b.subtotal != null && (b.items || []).length && Math.abs(sumItems - num_(b.subtotal)) > 1) {
    issues.push('ผลรวมรายการ ' + baht_(sumItems) + ' ≠ รวมเงิน ' + baht_(b.subtotal));
  }
  if (total != null && (b.items || []).length) {
    const base = b.subtotal != null ? num_(b.subtotal) : sumItems;
    const ok = [base, base - num_(b.discount), base + num_(b.vat), base - num_(b.discount) + num_(b.vat)]
      .some(c => Math.abs(c - total) <= 1);
    if (!ok) issues.push('รวมเงิน/ส่วนลด/VAT ไม่ตรงยอดสุทธิ ' + baht_(total));
  }
  if (b.paid != null && b.change != null && total != null && num_(b.paid) > 0 &&
      Math.abs(num_(b.paid) - total - num_(b.change)) > 1) {
    issues.push('รับเงิน−ยอดจ่าย ≠ เงินทอน');
  }
  if (b.date) {
    const d = new Date(b.date + 'T00:00:00+07:00');
    const days = (Date.now() - d.getTime()) / 864e5;
    if (isNaN(d.getTime()) || days < -2 || days > 400) issues.push('วันที่ดูผิดปกติ');
  } else issues.push('ไม่พบวันที่');
  if (!b.seller_name) issues.push('ไม่พบชื่อผู้ขาย');
  return { ok: issues.length === 0, text: issues.length ? issues.join(', ') : 'ตรงกัน', lines: lines, sumItems: sumItems };
}

function billRow_(b, chk, meta, url, status) {
  const v = (x) => x == null ? '' : x;
  return [
    meta.sentAt, meta.session, meta.no, meta.sender, meta.userId,
    v(b.date), v(b.doc_type), b.is_tax_invoice ? 'ใช่' : 'ไม่ใช่', v(b.direction), v(b.bill_no),
    v(b.seller_name), v(b.seller_license), v(b.seller_tax_id), v(b.seller_phone),
    v(b.buyer_name), v(b.buyer_code), v(b.buyer_license), v(b.buyer_phone),
    (b.items || []).length, numOrBlank_(b.subtotal), numOrBlank_(b.discount), numOrBlank_(b.vat),
    numOrBlank_(b.total), numOrBlank_(b.paid), numOrBlank_(b.change),
    v(b.payment_method), numOrBlank_(b.credit_days), v(b.salesperson), numOrBlank_(b.points),
    v(b.category), v(b.confidence), chk.text,
    (b.items || []).map(i => i.name + ' x' + v(i.qty) + (i.unit ? ' ' + i.unit : '')).join(' | ').slice(0, 1000),
    url, status, v(b.note),
  ];
}

function itemRows_(b, chk, meta) {
  return (b.items || []).map((i, k) => [
    meta.sentAt, meta.session, meta.no, b.date || '', b.bill_no || '', b.seller_name || '', b.buyer_name || '', b.direction || '',
    i.line_no || k + 1, i.name || '', i.location || '', numOrBlank_(i.qty), i.unit || '',
    numOrBlank_(i.unit_price), numOrBlank_(i.amount), chk.lines[k] || '',
  ]);
}

function billMessage_(b, chk, no, needCheck) {
  const lines = ['✅ รูปที่ ' + no + ' อ่านแล้ว'];
  lines.push('📄 ' + (b.doc_type || 'เอกสาร') + (b.bill_no ? ' เลขที่ ' + b.bill_no : ''));
  lines.push('📅 ' + thaiDate_(b.date));
  lines.push('🏪 ผู้ขาย: ' + (b.seller_name || '-'));
  if (b.buyer_name || b.buyer_code) lines.push('👤 ผู้ซื้อ: ' + [b.buyer_name, b.buyer_code ? '(' + b.buyer_code + ')' : ''].filter(Boolean).join(' '));
  lines.push('📦 ' + (b.items || []).length + ' รายการ');
  (b.items || []).slice(0, 8).forEach((i, k) => {
    lines.push('  ' + (k + 1) + '. ' + String(i.name).slice(0, 40) + ' ×' + (i.qty != null ? i.qty : '?') +
      (i.unit ? ' ' + i.unit : '') + ' = ' + (i.amount != null ? baht_(i.amount) : '?'));
  });
  if ((b.items || []).length > 8) lines.push('  …และอีก ' + (b.items.length - 8) + ' รายการ');
  lines.push('💰 ยอดสุทธิ ' + (b.total != null ? baht_(b.total) + ' บาท' : 'อ่านไม่ได้'));
  lines.push('🗂 ' + (b.category || '-') + (b.direction ? ' · ' + b.direction : ''));
  if (needCheck) lines.push('⚠️ ' + (chk.ok ? 'AI ไม่ค่อยมั่นใจ' : chk.text) + ' — แอดมินจะตรวจซ้ำ');
  return lines.join('\n');
}

function thaiDate_(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[3] + '/' + m[2] + '/' + (+m[1] + 543) : '-';
}
const ROW_S_ = (d) => ({ type: 'STRING', nullable: true, description: d });

const ROW_N_ = (d) => ({ type: 'NUMBER', nullable: true, description: d });

const DOC_SCHEMA = {
  type: 'OBJECT',
  properties: {
    doc_kind: {
      type: 'STRING',
      enum: ['wholesale_delivery_report', 'retail_tax_invoice_report', 'retail_card_report', 'single_bill', 'other'],
    },
    report_title: ROW_S_('หัวรายงานตามที่พิมพ์'),
    report_date: ROW_S_('วันที่ของรายงาน (วันที่ขาย/วันที่ทำรายการ) เป็น YYYY-MM-DD ปี ค.ศ.'),
    branch: ROW_S_('ข้อความสาขาตามที่พิมพ์ เช่น "สาขา 2ไทยสวัสดิ์เภสัช/Thaisawad Pharmacy" ถ้าไม่มีให้ null'),
    page_no: { type: 'INTEGER', nullable: true },
    page_total: { type: 'INTEGER', nullable: true },
    wholesale_rows: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          line_no: { type: 'INTEGER', nullable: true },
          customer: ROW_S_('ชื่อลูกค้า ตามที่พิมพ์ทั้งหมด'),
          doc_no: ROW_S_('เลขที่ใบส่งของ เช่น DO26120020, N261200964'),
          sale_date: ROW_S_('วันที่ขาย YYYY-MM-DD ปี ค.ศ.'),
          amount: ROW_N_('จำนวนเงิน'),
          paid: ROW_N_('จ่ายแล้ว (ตัวเลขพิมพ์หรือเขียนมือ) ถ้าว่างให้ null'),
          outstanding: ROW_N_('ค้างรับ ถ้าว่างให้ null'),
          status: ROW_S_('สถานะ'),
          handwriting: ROW_S_('ลายมือที่เขียนเพิ่มในแถวนี้ ตามที่เห็น เช่น "โอนbbl", "สด"'),
          pay_method: { type: 'STRING', enum: PAY_METHODS },
        },
        required: ['doc_no', 'pay_method'],
      },
    },
    retail_rows: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          line_no: { type: 'INTEGER', nullable: true },
          bill_no: ROW_S_('เลขที่บิล เช่น 0693239 (เก็บเลข 0 นำหน้า)'),
          suspend_no: ROW_S_('เลขที่ Suspend ถ้ามี'),
          sale_date: ROW_S_('YYYY-MM-DD ปี ค.ศ.'),
          time: ROW_S_('HH:MM:SS'),
          amount: ROW_N_('จำนวนเงิน'),
          after_discount: ROW_N_('จำนวนเงินหลังลด'),
          pre_vat: ROW_N_('ราคาสินค้าไม่รวมภาษี'),
          vat: ROW_N_('ภาษี'),
          seller: ROW_S_('ผู้ขาย เช่น ANNA, bee'),
        },
        required: ['bill_no'],
      },
    },
    card_rows: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          line_no: { type: 'INTEGER', nullable: true },
          bill_no: ROW_S_('เลขที่บิล (เก็บเลข 0 นำหน้า)'),
          sale_date: ROW_S_('YYYY-MM-DD ปี ค.ศ.'),
          time: ROW_S_('HH:MM:SS'),
          amount: ROW_N_('จำนวนเงิน'),
          customer: ROW_S_('ชื่อลูกค้า ถ้าว่างให้ null'),
          card_type: ROW_S_('ประเภทบัตร เช่น พร้อมเพย์, Credit Card'),
          card_ref: ROW_S_('เลขที่บัตร/ข้อความอ้างอิง ตามที่พิมพ์'),
          change: ROW_N_('Change (บาท)'),
          total: ROW_N_('รวมทั้งหมด'),
        },
        required: ['bill_no'],
      },
    },
    totals: {
      type: 'OBJECT',
      nullable: true,
      description: 'บรรทัด "รวม" ท้ายรายงาน (มีเฉพาะหน้าสุดท้าย) ถ้าหน้านี้ไม่มีให้ null',
      properties: {
        amount: ROW_N_('รวมจำนวนเงิน'),
        paid: ROW_N_('รวมจ่ายแล้ว'),
        outstanding: ROW_N_('รวมค้างรับ'),
        after_discount: ROW_N_('รวมหลังลด'),
        pre_vat: ROW_N_('รวมไม่รวมภาษี'),
        vat: ROW_N_('รวมภาษี'),
        change: ROW_N_('รวม Change'),
        total: ROW_N_('รวมทั้งหมด'),
      },
    },
    confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
    note: ROW_S_('สิ่งที่อ่านไม่ชัด (ไทยสั้นๆ)'),
  },
  required: ['doc_kind', 'confidence'],
};

function requireAll_(sc) {
  if (sc.type === 'OBJECT' && sc.properties) {
    sc.required = Object.keys(sc.properties);
    sc.propertyOrdering = Object.keys(sc.properties);
    sc.required.forEach(k => requireAll_(sc.properties[k]));
  }
  if (sc.type === 'ARRAY' && sc.items) requireAll_(sc.items);
  return sc;
}
requireAll_(DOC_SCHEMA);

function geminiJson_(blob, prompt, schema, maxTokens) {
  const key = prop_('GEMINI_API_KEY');
  const model = prop_('GEMINI_MODEL') || CFG.MODEL_PREFS[0];
  const payload = {
    contents: [{ role: 'user', parts: [
      { text: prompt },
      { inline_data: { mime_type: blob.getContentType() || 'image/jpeg', data: Utilities.base64Encode(blob.getBytes()) } },
    ] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0, maxOutputTokens: maxTokens || 8192 },
  };
  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = UrlFetchApp.fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
      { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload),
        headers: { 'x-goog-api-key': key }, muteHttpExceptions: true });
    const code = res.getResponseCode();
    if (code === 200) {
      const j = JSON.parse(res.getContentText());
      const cand = (j.candidates || [])[0] || {};
      const text = ((cand.content || {}).parts || []).map(p => p.text || '').join('');
      if (!text) throw new Error('Gemini ไม่ส่งผลลัพธ์: ' + res.getContentText().slice(0, 300));
      if (cand.finishReason === 'MAX_TOKENS') throw new Error('ผลลัพธ์ยาวเกิน (MAX_TOKENS)');
      return JSON.parse(text);
    }
    lastErr = code + ' ' + res.getContentText().slice(0, 300);
    if (code === 429 || code >= 500) { Utilities.sleep(2000 * (attempt + 1)); continue; }
    break;
  }
  throw new Error('Gemini error ' + lastErr);
}

/* =========================  ไฟล์รายเดือน  ========================= */

const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const NUM_FMT = '#,##0.00;\\(#,##0.00\\);"-"';
const INT_FMT = '#,##0;\\(#,##0\\);"-"';

function monthLabel_(y, m) { return TH_MONTH[m - 1] + ' ' + (y + 543); }

/** เปิด (หรือสร้าง) ไฟล์ของเดือนนั้น — อย่าเรียกขณะถือ lock */
function monthSS_(y, m) {
  const k = 'MS_' + y + '-' + pad2_(m);
  const open = () => { const id = prop_(k); if (!id) return null; try { return SpreadsheetApp.openById(id); } catch (e) { return null; } };
  let ss = open();
  if (ss) return ss;
  const lock = LockService.getScriptLock();
  lock.waitLock(120000);
  try {
    ss = open();
    if (!ss) ss = createMonthSS_(y, m, k);
  } finally { lock.releaseLock(); }
  return ss;
}

function monthFolder_() {
  const root = DriveApp.getFolderById(prop_('FOLDER_ID'));
  const it = root.getFoldersByName('รายงานรายเดือน');
  return it.hasNext() ? it.next() : root.createFolder('รายงานรายเดือน');
}

function createMonthSS_(y, m, propKey) {
  const name = 'รายงานประจำวัน ' + monthLabel_(y, m);
  const ss = SpreadsheetApp.create(name);
  DriveApp.getFileById(ss.getId()).moveTo(monthFolder_());
  ss.setSpreadsheetTimeZone(CFG.TZ);
  ss.getSheets()[0].setName(SH.SUMMARY);
  [[SH.WS, WS_H], [SH.RT, RT_H], [SH.CD, CD_H], [SH.TOT, TOT_H], [SH.MANUAL, MAN_H], [SH.IMG, IMG_H]].forEach(([n, H]) => {
    const sh = ensureSheet_(ss, n, H);
    textCols_(sh, H);
    sh.getRange('A:A').setNumberFormat(n === SH.IMG ? 'dd/mm/yyyy HH:mm' : 'dd/mm/yyyy');
    if (n !== SH.IMG && n !== SH.MANUAL) sh.hideColumns(H.length);
  });
  const man = ss.getSheetByName(SH.MANUAL);
  man.getRange(2, 3, man.getMaxRows() - 1, 5).setNumberFormat('#,##0.00');
  man.getRange(2, MAN_H.indexOf('คูปอง (ใบ)') + 1, man.getMaxRows() - 1, 1).setNumberFormat('0');
  man.hideColumns(MAN_H.length);
  man.setColumnWidths(1, MAN_H.length, 120);
  buildSummary_(ss, y, m);
  buildViews_(ss, y, m);
  [SH.WS, SH.RT, SH.CD, SH.TOT, SH.IMG].forEach(n => ss.getSheetByName(n).hideSheet());

  PropertiesService.getScriptProperties().setProperty(propKey, ss.getId());
  sheet_(MAIN.MONTHS).appendRow([monthLabel_(y, m), name, ss.getUrl(), new Date()]);
  return ss;
}

/** คอลัมน์เลขที่บิล/เวลา เป็นข้อความ (กันเลข 0 นำหน้าหาย และเวลาถูกแปลงเป็นวันที่) */
function textCols_(sh, H) {
  H.forEach((h, i) => { if (TEXT_COLS.indexOf(h) >= 0) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@'); });
}

function colL_(headers, name) {
  const i = headers.indexOf(name);
  if (i < 0) throw new Error('ไม่พบคอลัมน์ ' + name);
  return colLetter_(i + 1);
}
function colLetter_(n) {
  let s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
/** 'ชีต'!X2:X ของคอลัมน์ที่ชื่อ field */
function rng_(sheet, H, field, full) {
  const L = colL_(H, field);
  return "'" + sheet + "'!" + L + (full ? ':' : '2:') + L;
}

/** สร้างชีต "ปรับยอด" (ถ้ายังไม่มี) พร้อมตัวเลือกประเภท/ตรวจค่า */
function ensureAdj_(ss) {
  const sh = ensureSheet_(ss, SH.ADJ, ADJ_H);
  sh.getRange('A2:A').setNumberFormat('0');
  sh.getRange('D2:D').setNumberFormat('#,##0.00');
  sh.getRange('A1:E1').setBackground('#FFF2CC').setFontWeight('bold');
  [90, 100, 170, 120, 320].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.setFrozenRows(1);
  sh.getRange('A2:A1000').setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(1, 31).setAllowInvalid(false)
    .setHelpText('ใส่เลขวัน 1–31 ของเดือนในไฟล์นี้').build());
  sh.getRange('C2:C1000').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(ADJ_TYPES, true).setAllowInvalid(false).build());
  sh.getRange('D2:D1000').setDataValidation(SpreadsheetApp.newDataValidation().requireNumberGreaterThan(0).setAllowInvalid(false)
    .setHelpText('ใส่เป็นเลขบวก = จำนวนที่หักออก').build());
  return sh;
}

function updateBranchLists_(ss) {
  const list = [ALL_BRANCHES].concat(branches_());
  const adj = ss.getSheetByName(SH.ADJ);
  if (adj && branches_().length) adj.getRange('B2:B1000').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(branches_(), true).setAllowInvalid(false).build());
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build();
  [SH.SUMMARY].concat(VIEW_SHEETS).forEach(n => {
    const sh = ss.getSheetByName(n);
    if (!sh) return;
    const c = sh.getRange('B2');
    c.setDataValidation(rule);
    if (list.indexOf(c.getValue()) < 0 || (c.getValue() === ALL_BRANCHES && list.length === 2)) c.setValue(list[1] || ALL_BRANCHES);
  });
}

/** ตารางสรุปยอดตามฟอร์ม A4 ของร้าน (ฉบับ 17 ธ.ค. 69: ปลีก / ส่ง / รวมปลีก+ส่ง) — เลือกสาขาที่ B2 (มี "ทุกสาขา") ทุกช่องเป็นสูตร
 *  คอลัมน์ A–R = ตามฟอร์ม, S = ช่องช่วย "รับช่องทางอื่น" (ของระบบ), T = ตัวกรองสาขา (ซ่อน)
 *  ยอดที่ต้องหักด้วยมือ (PP หักจ่ายสด / BBL หักรายการอื่น / ค้างรับหักที่โอนแล้ว) อ่านจากชีต "ปรับยอด" */
function buildSummary_(ss, y, m) {
  const sh = ss.getSheetByName(SH.SUMMARY);
  const days = new Date(y, m, 0).getDate();
  const LASTC = 19;                         // คอลัมน์สุดท้ายที่แสดง (S)
  const FILT = '$T$2';
  sh.getRange('A1').setFormula('="แบบฟอร์มสรุปยอดขายและกระทบยอดเงินประจำวัน (แยกแผนกขายปลีก ขายส่ง และรวมปลีก+ส่ง) — "&B2')
    .setFontWeight('bold').setFontSize(14);
  sh.getRange('A2').setValue('สาขา ▸').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange('B2:C2').merge().setBackground('#FFF2CC').setFontWeight('bold').setHorizontalAlignment('center');
  const imgT = rng_(SH.IMG, IMG_H, 'บันทึกเมื่อ'), manT = rng_(SH.MANUAL, MAN_H, 'บันทึกเมื่อ');
  sh.getRange('D2').setFormula('="เดือน: ' + monthLabel_(y, m) + '  |  อัปเดตข้อมูลล่าสุด "&IFERROR(TEXT(MAX(' + imgT + ',' + manT +
    '),"dd/mm/yy HH:mm")&" น.","-")&"  |  ช่องสีเหลือง = ยอดนับมือ (แก้ที่ชีต ยอดนับมือ) · PP/BBL/ค้างรับ ปรับยอดที่ชีต ปรับยอด"')
    .setFontColor('#666666');
  sh.getRange(FILT.replace(/\$/g, '')).setFormula('=IF($B$2="' + ALL_BRANCHES + '","*",$B$2)');
  sh.getRange('A3').setValue('วันที่').setBackground('#333333').setFontColor('#ffffff').setFontWeight('bold');
  sh.getRange('B3:H3').merge().setValue('1. แผนกขายปลีกหน้าร้าน (ใบส่งเงินชื่อพนักงาน / บัญชี K SHOP)')
    .setBackground('#1F4E78').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange('I3:P3').merge().setValue('2. แผนกขายส่งหลังบ้าน (บรรทัด "หลังบ้าน" + รายงานใบส่งของ / BBL & ออมสิน)')
    .setBackground('#385723').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange('Q3:R3').merge().setValue('3. รวมปลีก+ส่ง')
    .setBackground('#5B2C83').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange('S3').setValue('ช่วยคำนวณ').setBackground('#7F7F7F').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  const head = ['วันที่', 'ขายปลีก\n(ระบบ)', 'โอนรายงาน PP\n(สุทธิหักสด)', 'โอน K SHOP\n(จริง)', 'คชจ.\nปลีก', 'เงินสดเก๊ะปลีก\n(เฉพาะ พนง.)',
    'ขาด / เกิน\n(ปลีก)', 'คูปอง\n(จำนวนใบ)', 'ยอดขายส่ง\n(ระบบ)', 'ส่งโอน\nBBL', 'ส่งโอน\nออมสิน', 'เงินสดขายส่ง\n(หลังบ้าน)',
    'คชจ.\nขายส่ง', 'ลูกค้าส่งเครดิต\n(ค้างรับ)', 'รวมรับจริง\n(ขายส่ง)', 'ขาด / เกิน\n(ส่ง)',
    'รวมยอดขาย\n(ปลีก+ส่ง)', 'ขาด / เกิน\n(รวมร้าน)', 'รับช่องทางอื่น\n(K SHOP/โอนอื่น/ไม่ระบุ)'];
  sh.getRange(4, 1, 1, LASTC).setValues([head]).setFontWeight('bold').setWrap(true)
    .setHorizontalAlignment('center').setVerticalAlignment('middle');
  sh.getRange('A4').setBackground('#EDEDED');
  sh.getRange('B4:F4').setBackground('#D9E1F2');
  sh.getRange('G4').setBackground('#EDF2F8');
  sh.getRange('H4').setBackground('#EDEDED');
  sh.getRange('I4:N4').setBackground('#E2EFDA');
  sh.getRange('O4:P4').setBackground('#F0F7EC');
  sh.getRange('Q4:R4').setBackground('#E8DAF2');
  sh.getRange('S4').setBackground('#FCE4D6');
  sh.setRowHeight(4, 42);

  const rep = (sheet, H, field, extra) => 'SUMIFS(' + rng_(sheet, H, field) + ',' + rng_(sheet, H, 'วันที่ขาย') + ',$A{r},' +
    rng_(sheet, H, 'สาขา') + ',' + FILT + (extra || '') + ')';
  const auto = (expr) => '=IF($A{r}="","",LET(x,' + expr + ',IF(x=0,"",x)))';
  // ยอดที่หักจากชีต "ปรับยอด" (วันในชีตเป็นเลข 1–31 เทียบกับ DAY ของแถว)
  const adj = (type) => 'SUMIFS(' + rng_(SH.ADJ, ADJ_H, 'จำนวนเงินที่หัก') + ',' + rng_(SH.ADJ, ADJ_H, 'วันที่ (1-31)') + ',DAY($A{r}),' +
    rng_(SH.ADJ, ADJ_H, 'สาขา') + ',' + FILT + ',' + rng_(SH.ADJ, ADJ_H, 'ประเภทการปรับ') + ',"' + type + '")';
  const manD = rng_(SH.MANUAL, MAN_H, 'วันที่'), manB = rng_(SH.MANUAL, MAN_H, 'สาขา');
  const manual = (field) => '=IF($A{r}="","",IF(COUNTIFS(' + manD + ',$A{r},' + manB + ',' + FILT + ')=0,"",SUMIFS(' +
    rng_(SH.MANUAL, MAN_H, field) + ',' + manD + ',$A{r},' + manB + ',' + FILT + ')))';
  const meth = (v) => ',' + rng_(SH.WS, WS_H, 'วิธีชำระ') + ',"' + v + '"';
  const cols = {
    2: auto(rep(SH.RT, RT_H, 'หลังลด')),
    3: auto(rep(SH.CD, CD_H, 'รวมทั้งหมด') + '-' + adj(ADJ_PP)),
    4: manual('โอน K SHOP (จริง)'),
    5: manual('คชจ.ปลีก'),
    6: manual('เงินสดเก๊ะปลีก (รวม พนง.)'),
    7: '=IF(OR(B{r}="",COUNT(D{r},E{r},F{r})=0),"",(N(D{r})+N(E{r})+N(F{r}))-B{r})',
    8: manual('คูปอง (ใบ)'),
    9: auto(rep(SH.WS, WS_H, 'จำนวนเงิน')),
    10: auto(rep(SH.WS, WS_H, 'จ่ายแล้ว', meth('โอน BBL')) + '-' + adj(ADJ_BBL)),
    11: auto(rep(SH.WS, WS_H, 'จ่ายแล้ว', meth('โอน ออมสิน'))),
    12: auto(rep(SH.WS, WS_H, 'จ่ายแล้ว', meth('เงินสด'))),
    13: manual('คชจ.ขายส่ง'),
    14: auto(rep(SH.WS, WS_H, 'ค้างรับ') + '-' + adj(ADJ_AR)),
    15: '=IF(AND(SUM(J{r}:N{r})=0,N(S{r})=0),"",SUM(J{r}:N{r})+N(S{r}))',
    16: '=IF(I{r}="","",N(O{r})-I{r})',
    17: '=IF(AND(B{r}="",I{r}=""),"",SUM(B{r},I{r}))',
    18: '=IF(AND(G{r}="",P{r}=""),"",SUM(G{r},P{r}))',
    // จ่ายแล้วที่ไม่ใช่ BBL/ออมสิน/เงินสด (เช่น K SHOP, ธนาคารอื่น, ลายมืออ่านไม่ออก) — ไม่มีในแบบฟอร์มเดิม
    // คิดจากยอดดิบ (ไม่รวมการปรับยอด) เพื่อไม่ให้ยอดที่หักไปโผล่ในช่องนี้
    19: '=IF($A{r}="","",LET(x,' + rep(SH.WS, WS_H, 'จ่ายแล้ว') + '-' + rep(SH.WS, WS_H, 'จ่ายแล้ว', meth('โอน BBL')) + '-' +
      rep(SH.WS, WS_H, 'จ่ายแล้ว', meth('โอน ออมสิน')) + '-' + rep(SH.WS, WS_H, 'จ่ายแล้ว', meth('เงินสด')) + ',IF(ABS(x)<0.005,"",x)))',
  };

  const weeks = [[1, 7, 5, 12], [8, 14, 13, 20], [15, 21, 21, 28], [22, 28, 29, 36], [29, 31, 37, 40]];
  const subRows = [];
  weeks.forEach(([d1, d2, r1, rs], wi) => {
    const n = rs - r1;
    const dates = [], f = {};
    for (let c = 2; c <= LASTC; c++) f[c] = [];
    for (let i = 0; i < n; i++) {
      const d = d1 + i, r = r1 + i;
      const ok = d <= Math.min(d2, days);
      dates.push([ok ? toDate_(y + '-' + pad2_(m) + '-' + pad2_(d)) : '']);
      for (let c = 2; c <= LASTC; c++) f[c].push([ok ? cols[c].replace(/\{r\}/g, r) : '']);
    }
    sh.getRange(r1, 1, n, 1).setValues(dates);
    for (let c = 2; c <= LASTC; c++) sh.getRange(r1, c, n, 1).setFormulas(f[c]);
    sh.getRange(rs, 1).setValue('รวมสัปดาห์ ' + (wi + 1));
    const sums = [];
    for (let c = 2; c <= LASTC; c++) { const L = colLetter_(c); sums.push('=SUM(' + L + r1 + ':' + L + (rs - 1) + ')'); }
    sh.getRange(rs, 2, 1, LASTC - 1).setFormulas([sums]);
    sh.getRange(rs, 1, 1, LASTC).setFontWeight('bold').setBackground('#F2F2F2');
    subRows.push(rs);
  });
  sh.getRange(41, 1).setValue('รวมทั้งเดือน');
  const tot = [];
  for (let c = 2; c <= LASTC; c++) { const L = colLetter_(c); tot.push('=' + subRows.map(r => L + r).join('+')); }
  sh.getRange(41, 2, 1, LASTC - 1).setFormulas([tot]);
  sh.getRange(41, 1, 1, LASTC).setFontWeight('bold').setBackground('#DDEBF7');
  sh.getRange('A42').setValue('วิธีคำนวณ:   • [ขาด/เกิน ปลีก] = (โอน K SHOP จริง + คชจ.ปลีก + เงินสดเก๊ะปลีก) - ขายปลีกระบบ   |   ' +
    '• [คูปอง (ใบ)] = บันทึกจำนวนใบเป็นหลักฐาน ไม่นำมาบวกยอดเงิน   |   ' +
    '• [ขาด/เกิน ส่ง] = (BBL + ออมสิน + เงินสดขายส่ง + คชจ.ส่ง + ลูกค้าส่งเครดิต + รับช่องทางอื่น) - ยอดขายส่งระบบ   |   ' +
    '• [รวมปลีก+ส่ง] = ขายปลีก + ขายส่ง และ ขาด/เกิน ปลีก + ขาด/เกิน ส่ง   |   ' +
    '• [รับช่องทางอื่น] = จ่ายแล้วผ่าน K SHOP / ธนาคารอื่น / ลายมืออ่านไม่ออก (ดูรายละเอียดที่ชีต ใบส่งของขายส่ง)   |   ' +
    '• [สุทธิ] ช่อง PP / BBL / ค้างรับ = ยอดจากรายงาน หักรายการในชีต "ปรับยอด"');
  // หมายเหตุปรับยอดของสาขาที่เลือก (ว่างถ้าไม่มีรายการ)
  const aD = rng_(SH.ADJ, ADJ_H, 'วันที่ (1-31)'), aB = rng_(SH.ADJ, ADJ_H, 'สาขา'), aT = rng_(SH.ADJ, ADJ_H, 'ประเภทการปรับ'),
    aA = rng_(SH.ADJ, ADJ_H, 'จำนวนเงินที่หัก'), aN = rng_(SH.ADJ, ADJ_H, 'หมายเหตุ / อ้างอิง');
  sh.getRange('A43').setFormula('=LET(x,TEXTJOIN("  |  ",TRUE,ARRAYFORMULA(IF((' + aD + '<>"")*(' + aA + '<>"")*((' + FILT + '="*")+(' + aB + '=' + FILT +
    ')>0),TEXT(' + aD + ',"00")&"/' + pad2_(m) + ' "&' + aT + '&" "&TEXT(' + aA + ',"#,##0.00")&IF(' + aN + '<>""," ("&' + aN + '&")",""),""))),IF(x="","","หมายเหตุปรับยอด: "&x))');

  sh.getRange('A5:A40').setNumberFormat('dd/mm/yy').setHorizontalAlignment('center');
  sh.getRange('B5:S41').setNumberFormat(NUM_FMT);
  sh.getRange('H5:H41').setNumberFormat(INT_FMT);
  weeks.forEach(([d1, d2, r1, rs]) => {
    ['D', 'E', 'F', 'H', 'M'].forEach(L => sh.getRange(L + r1 + ':' + L + (rs - 1)).setBackground('#FFF2CC'));
    sh.getRange('G' + r1 + ':G' + (rs - 1)).setBackground('#EDF2F8').setFontWeight('bold');
    sh.getRange('O' + r1 + ':P' + (rs - 1)).setBackground('#F0F7EC').setFontWeight('bold');
    sh.getRange('Q' + r1 + ':R' + (rs - 1)).setBackground('#F5EEFA').setFontWeight('bold');
  });
  sh.getRange('A3:S41').setBorder(true, true, true, true, true, true, '#BFBFBF', SpreadsheetApp.BorderStyle.SOLID);
  const widths = [80, 95, 105, 90, 75, 105, 85, 75, 95, 90, 80, 100, 75, 100, 90, 85, 105, 95, 120];
  widths.forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.hideColumns(20);
  sh.setFrozenRows(4);
  sh.setFrozenColumns(1);
}

const VIEW_SHEETS = [SH.RTV, SH.WSV, SH.AR, SH.CASH, SH.TRANSFER];

/** สร้าง (ใหม่) ชีตรายการที่เป็นสูตรทั้งหมด แล้วเรียงลำดับแท็บ — ข้อมูลดิบไม่ถูกแตะ */
function buildViews_(ss, y, m) {
  VIEW_SHEETS.forEach(n => { const sh = ss.getSheetByName(n); if (sh) ss.deleteSheet(sh); });
  ensureAdj_(ss);
  buildRetailView_(ss, y, m);
  buildWholesaleView_(ss, y, m);
  buildArView_(ss, y, m);
  buildPaySheet_(ss, SH.CASH, y, m);
  buildPaySheet_(ss, SH.TRANSFER, y, m);
  updateBranchLists_(ss);
  [SH.SUMMARY].concat(VIEW_SHEETS, [SH.MANUAL, SH.ADJ]).forEach((n, i) => { ss.setActiveSheet(ss.getSheetByName(n)); ss.moveActiveSheet(i + 1); });
  ss.setActiveSheet(ss.getSheetByName(SH.SUMMARY));
}

/** หัวชีตรายการ: ชื่อ, ตัวเลือกสาขา B2, ยอดรวมแต่ละคอลัมน์เงินในแถว 2, หัวคอลัมน์แถว 3 */
function viewHeader_(sh, title, head, moneyCols, widths) {
  sh.getRange('A1').setValue(title).setFontWeight('bold').setFontSize(13);
  sh.getRange('A2').setValue('สาขา ▸').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange('B2:C2').merge().setBackground('#FFF2CC').setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange(3, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#e8f0fe').setWrap(true).setVerticalAlignment('middle');
  sh.setRowHeight(3, 36);
  const first = moneyCols[0];
  sh.getRange(2, first - 1).setValue('รวม ▸').setFontWeight('bold').setHorizontalAlignment('right');
  moneyCols.forEach(c => {
    const L = colLetter_(c);
    sh.getRange(2, c).setFormula('=SUM(' + L + '4:' + L + ')').setNumberFormat('#,##0.00').setFontWeight('bold').setBackground('#F2F2F2');
    sh.getRange(L + '4:' + L).setNumberFormat('#,##0.00');
  });
  sh.getRange('A4:A').setNumberFormat('dd/mm/yyyy');
  widths.forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.setFrozenRows(3);
}

const BR_ = (b) => '(($B$2="' + ALL_BRANCHES + '")+(' + b + '=$B$2))';

/** บิลขายปลีกทุกใบ: ยอดเต็ม / หลังลด (รวมภาษี) / ก่อนภาษี / ภาษี / ส่วนลด / รับเงินทางไหน */
function buildRetailView_(ss, y, m) {
  const sh = ss.insertSheet(SH.RTV);
  const head = ['วันที่ขาย', 'สาขา', 'ลำดับ', 'เลขที่บิล', 'เลขที่ Suspend', 'เวลา', 'จำนวนเงิน\n(ก่อนลด)', 'หลังลด\n(รวมภาษี)',
    'ราคาไม่รวมภาษี', 'ภาษี (VAT)', 'ส่วนลด', 'รับเงินทาง', 'พนักงาน', 'ตรวจแถว'];
  viewHeader_(sh, '🧾 บิลขายปลีกทุกใบ (ใบกำกับภาษีอย่างย่อ) — ' + monthLabel_(y, m), head, [7, 8, 9, 10, 11],
    [85, 65, 50, 80, 75, 70, 90, 90, 95, 80, 70, 110, 70, 120]);
  sh.getRange('N2').setFormula('=COUNT(C4:C)&" บิล"');
  const R = (f) => rng_(SH.RT, RT_H, f);
  sh.getRange('A4').setFormula('=ARRAYFORMULA(LET(d,' + R('วันที่ขาย') + ',b,' + R('สาขา') + ',g,' + R('จำนวนเงิน') + ',h,' + R('หลังลด') +
    ',k,' + R('คีย์') + ',tk,' + rng_(SH.CD, CD_H, 'คีย์') +
    ',a,HSTACK(d,b,' + R('ลำดับ') + ',' + R('เลขที่บิล') + ',' + R('เลขที่ Suspend') + ',' + R('เวลา') + ',g,h,' + R('ก่อนภาษี') + ',' + R('ภาษี') +
    ',IF(d="","",IF((g="")+(h=""),"",g-h)),IF(d="","",IF(ISNA(XMATCH(k,tk)),"เงินสด","โอน/พร้อมเพย์/บัตร")),' + R('พนักงาน') + ',' + R('ตรวจแถว') + '),' +
    'x,FILTER(a,(d<>"")*' + BR_('b') + '),IFERROR(SORT(x,1,TRUE,2,TRUE,3,TRUE),"ไม่มีรายการ")))');
  sh.getRange('D4:F').setNumberFormat('@');
}

/** ใบส่งของทุกใบ: จำนวนเงิน / จ่ายแล้ว / ค้างรับ (ยังไม่จ่าย) / วิธีชำระ */
function buildWholesaleView_(ss, y, m) {
  const sh = ss.insertSheet(SH.WSV);
  const head = ['วันที่ขาย', 'สาขา', 'ลำดับ', 'ชื่อลูกค้า', 'เลขที่ใบส่งของ', 'จำนวนเงิน', 'จ่ายแล้ว', 'ค้างรับ\n(ยังไม่จ่าย)',
    'วิธีชำระ', 'ลายมือในช่องจ่ายแล้ว', 'สถานะ', 'ตรวจแถว'];
  viewHeader_(sh, '🚚 ใบส่งของขายส่งทุกใบ — ' + monthLabel_(y, m), head, [6, 7, 8],
    [85, 65, 50, 230, 105, 95, 90, 95, 120, 120, 150, 120]);
  sh.getRange('J2').setFormula('=COUNT(C4:C)&" ใบ · จ่ายแล้ว "&COUNTIF(G4:G,">0")&" · ค้าง "&COUNTIF(H4:H,">0")');
  const W = (f) => rng_(SH.WS, WS_H, f);
  sh.getRange('A4').setFormula('=ARRAYFORMULA(LET(d,' + W('วันที่ขาย') + ',b,' + W('สาขา') + ',p,' + W('จ่ายแล้ว') + ',mt,' + W('วิธีชำระ') +
    ',a,HSTACK(d,b,' + ['ลำดับ', 'ชื่อลูกค้า', 'เลขที่ใบส่งของ', 'จำนวนเงิน', 'จ่ายแล้ว', 'ค้างรับ'].map(W).join(',') +
    ',IF((mt="ไม่ระบุ")*(p=""),"เครดิต (ยังไม่จ่าย)",IF((mt="ไม่ระบุ")*(p=0),"เครดิต (ยังไม่จ่าย)",mt)),' + ['ลายมือ', 'สถานะ', 'ตรวจแถว'].map(W).join(',') + '),' +
    'x,FILTER(a,(d<>"")*' + BR_('b') + '),IFERROR(SORT(x,1,TRUE,2,TRUE,3,TRUE),"ไม่มีรายการ")))');
  sh.getRange('E4:E').setNumberFormat('@');
}

/** ลูกค้าขายส่งที่ยังไม่จ่าย: รายใบ (ซ้าย) + รวมต่อลูกค้า (ขวา) */
function buildArView_(ss, y, m) {
  const sh = ss.insertSheet(SH.AR);
  const head = ['วันที่ขาย', 'สาขา', 'ชื่อลูกค้า', 'เลขที่ใบส่งของ', 'จำนวนเงิน', 'ค้างรับ'];
  viewHeader_(sh, '📌 ขายส่งค้างรับ (ลูกค้าเครดิต ยังไม่จ่าย) — ' + monthLabel_(y, m), head, [5, 6], [85, 65, 230, 105, 95, 95, 30, 230, 70, 110]);
  const W = (f) => rng_(SH.WS, WS_H, f);
  sh.getRange('A4').setFormula('=ARRAYFORMULA(LET(d,' + W('วันที่ขาย') + ',b,' + W('สาขา') + ',o,' + W('ค้างรับ') +
    ',a,HSTACK(d,b,' + W('ชื่อลูกค้า') + ',' + W('เลขที่ใบส่งของ') + ',' + W('จำนวนเงิน') + ',o),' +
    'x,FILTER(a,(d<>"")*(o>0)*' + BR_('b') + '),IFERROR(SORT(x,3,TRUE,1,TRUE),"ไม่มีค้างรับ")))');
  sh.getRange('D4:D').setNumberFormat('@');
  sh.getRange('H3').setFormula('=IFERROR(QUERY(C4:F,"select C, count(C), sum(F) where F > 0 group by C order by sum(F) desc label C \'รวมต่อลูกค้า\', count(C) \'จำนวนใบ\', sum(F) \'ค้างรวม\'",0),"")');
  sh.getRange('H3:J3').setFontWeight('bold').setBackground('#FCE4D6');
  sh.getRange('J4:J').setNumberFormat('#,##0.00');
}

/** ชีตเงินสด / เงินโอน — สูตร FILTER ล้วน (ไม่ต้องให้สคริปต์เขียนใหม่ จึงไม่ช้าลงเมื่อข้อมูลเยอะ) */
function buildPaySheet_(ss, name, y, m) {
  const sh = ss.insertSheet(name);
  const isCash = name === SH.CASH;
  sh.getRange('A1').setValue((isCash ? '💵 รายการรับเงินสด' : '🏦 รายการรับเงินโอน / บัตร / พร้อมเพย์') + ' — ' + monthLabel_(y, m))
    .setFontWeight('bold').setFontSize(13);
  sh.getRange('A2').setValue('สาขา ▸').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange('B2:C2').merge().setBackground('#FFF2CC').setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange('F2').setValue('รวม').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange('G2').setFormula('=SUM(G4:G)').setNumberFormat('#,##0.00').setFontWeight('bold');
  sh.getRange('H2').setFormula('=COUNT(G4:G)&" รายการ"');
  sh.getRange(3, 1, 1, PAY_H.length).setValues([PAY_H]).setFontWeight('bold').setBackground('#e8f0fe');

  const br = (b) => '(($B$2="' + ALL_BRANCHES + '")+(' + b + '=$B$2))';
  const R = (f) => rng_(SH.RT, RT_H, f), C = (f) => rng_(SH.CD, CD_H, f), W = (f) => rng_(SH.WS, WS_H, f);
  const ws = 'wD,' + W('วันที่ขาย') + ',wB,' + W('สาขา') + ',wN,' + W('เลขที่ใบส่งของ') + ',wC,' + W('ชื่อลูกค้า') + ',wM,' + W('วิธีชำระ') +
    ',wP,' + W('จ่ายแล้ว') + ',wH,' + W('ลายมือ') + ',wE,IF(wD<>"","",""),';
  let f;
  if (isCash) {
    f = '=ARRAYFORMULA(LET(rD,' + R('วันที่ขาย') + ',rB,' + R('สาขา') + ',rN,' + R('เลขที่บิล') + ',rT,' + R('เวลา') + ',rA,' + R('หลังลด') +
      ',rS,' + R('พนักงาน') + ',rK,' + R('คีย์') + ',tK,' + C('คีย์') + ',rE,IF(rD<>"","",""),' + ws +
      'cA,' + br('rB') + '*(rD<>"")*ISNA(XMATCH(rK,tK)),' +
      'cB,' + br('wB') + '*(wD<>"")*(wP>0)*((wM="เงินสด")+(wM="ไม่ระบุ")),' +
      'a,VSTACK(HSTACK(rD,rB,IF(rD<>"","ปลีก",""),rN,rE,IF(rD<>"","เงินสด (เก๊ะ)",""),rA,rT,IF(rD<>"","ผู้ขาย "&rS,"")),' +
      'HSTACK(wD,wB,IF(wD<>"","ส่ง",""),wN,wC,IF(wM="ไม่ระบุ","ไม่ระบุ (ตรวจสอบ)",wM),wP,wE,wH)),' +
      'x,FILTER(a,VSTACK(cA,cB)>0),IFERROR(SORT(x,1,TRUE,3,TRUE,4,TRUE),"ไม่มีรายการ")))';
  } else {
    f = '=ARRAYFORMULA(LET(tD,' + C('วันที่ขาย') + ',tB,' + C('สาขา') + ',tN,' + C('เลขที่บิล') + ',tC,' + C('ชื่อลูกค้า') + ',tY,' + C('ประเภทบัตร') +
      ',tR,' + C('เลขที่บัตร/อ้างอิง') + ',tA,' + C('รวมทั้งหมด') + ',tT,' + C('เวลา') + ',tE,IF(tD<>"","",""),' + ws +
      'cA,' + br('tB') + '*(tD<>""),' +
      'cB,' + br('wB') + '*(wD<>"")*(wP>0)*(LEFT(wM,3)="โอน"),' +
      'a,VSTACK(HSTACK(tD,tB,IF(tD<>"","ปลีก",""),tN,tC,IF(tD<>"",IF(tY="","โอน",tY)&IF(tR<>""," · "&tR,""),""),tA,tT,tE),' +
      'HSTACK(wD,wB,IF(wD<>"","ส่ง",""),wN,wC,wM,wP,wE,wH)),' +
      'x,FILTER(a,VSTACK(cA,cB)>0),IFERROR(SORT(x,1,TRUE,3,TRUE,4,TRUE),"ไม่มีรายการ")))';
  }
  sh.getRange('A4').setFormula(f);
  sh.getRange('A4:A').setNumberFormat('dd/mm/yyyy');
  sh.getRange('D4:D').setNumberFormat('@');
  sh.getRange('G4:G').setNumberFormat('#,##0.00');
  [90, 70, 50, 110, 170, 200, 100, 70, 160].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.setFrozenRows(3);
}

/* =========================  บันทึกรายงาน  ========================= */

function toDate_(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 864e5) : '';
}

function dkey_(d) {
  if (d instanceof Date) return Utilities.formatDate(d, CFG.TZ, 'yyyy-MM-dd');
  if (typeof d === 'number') return new Date(Date.UTC(1899, 11, 30) + d * 864e5).toISOString().slice(0, 10);
  return isoDate_(d);
}

function n2_(v) { return v == null || v === '' || isNaN(Number(v)) ? null : Math.round(Number(v) * 100) / 100; }

function near_(a, b, tol) { return Math.abs(num_(a) - num_(b)) <= (tol == null ? 0.01 : tol); }

function branchLabel_(text) {
  const t = String(text || '');
  let m = t.match(/สาขา\s*(?:ที่)?\s*(\d+)/) || t.match(/^\s*(\d+)\s*\D/);
  if (m) return 'สาขา ' + m[1];
  return t ? 'สาขา ' + t.replace(/[\/(].*$/, '').trim().slice(0, 30) : '';
}

function v_(x) { return x == null ? '' : x; }

function fmt_(d, f) { return Utilities.formatDate(d, CFG.TZ, f); }
function pad2_(n) { return ('0' + n).slice(-2); }

/** "2026-12-09", "09/12/2569", "9/12/69", "09.12.26" → "2026-12-09" */
function isoDate_(v) {
  if (!v) return '';
  const t = String(v).trim();
  let y, mo, d, m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2})(?!\d)/))) {
    d = +m[1]; mo = +m[2]; y = +m[3];
    if (m[3].length === 2) y = y >= 50 ? 2500 + y : 2000 + y; // 69 → 2569 (พ.ศ.), 26 → 2026
  } else return '';
  if (y > 2400) y -= 543;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return y + '-' + pad2_(mo) + '-' + pad2_(d);
}

const daysBetween_ = (a, b) => toDate_(b) - toDate_(a);

/**
 * หาวันที่ของรายงานให้ปลอดภัย: ใช้วันที่หัวรายงาน → ถ้าไม่มี/ผิดปกติ ใช้วันที่ที่พบบ่อยในแถว
 * ถ้า AI อ่านปีผิด (เช่น 2025/2027) แต่วัน-เดือนสมเหตุผล → แก้ปีให้ และแก้วันที่ในแถวที่ปีผิดด้วย
 * คืน {iso, warn}
 */
function fixDocDates_(doc, now) {
  const today = fmt_(now, 'yyyy-MM-dd');
  const ok = (iso) => { if (!iso) return false; const d = daysBetween_(iso, today); return d >= -1 && d <= 62; };
  const fixYear = (iso) => {
    if (!iso || ok(iso)) return iso;
    const md = iso.slice(4), y = +today.slice(0, 4);
    return [y, y - 1].map(yy => yy + md).find(ok) || iso;
  };
  const rows = (doc.wholesale_rows || []).concat(doc.retail_rows || [], doc.card_rows || []);
  const raw = isoDate_(doc.report_date);
  let iso = fixYear(raw), warn = '';
  if (!ok(iso)) {
    const cnt = {};
    rows.forEach(r => { const d = fixYear(isoDate_(r.sale_date)); if (ok(d)) cnt[d] = (cnt[d] || 0) + 1; });
    const best = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    if (best) iso = best;
  }
  if (!iso) { iso = today; warn = '⚠️ อ่านวันที่ในรายงานไม่ได้ ระบบบันทึกเป็นวันนี้ (' + thaiDate_(today) + ') ถ้าไม่ใช่ แจ้งแอดมิน'; }
  else if (!ok(iso)) warn = '⚠️ วันที่รายงาน ' + thaiDate_(iso) + ' ห่างจากวันนี้มาก ตรวจว่าส่งรายงานถูกวันไหมครับ';
  else if (raw && raw !== iso) warn = 'ℹ️ วันที่บนหัวรายงานอ่านได้ ' + thaiDate_(raw) + ' ระบบใช้ ' + thaiDate_(iso);
  rows.forEach(r => {
    const d = isoDate_(r.sale_date), f = fixYear(d);
    if (d && f !== d) r.sale_date = f;
    else if (d && !ok(d) && ok(iso)) r.sale_date = iso;
  });
  doc.report_date = iso;
  return { iso: iso, warn: warn };
}

/** คำสั่งให้ AI อ่านรายงาน (สร้างทุกครั้ง เพื่อใช้คำลายมือจากไฟล์ตั้งค่า) */
function docPrompt_() {
  const PW = settings_().PAY_WORDS || {
    'โอน BBL': ['โอนbbl', 'bbl', 'กรุงเทพ'], 'โอน ออมสิน': ['ออมสิน', 'gsb'], 'โอน K SHOP': ['kshop', 'กสิกร'],
    'โอน (ไม่ระบุธนาคาร)': ['โอน'], 'เงินสด': ['สด', 'เงินสด', 'cash'],
  };
  const words = Object.keys(PW).filter(k => PAY_METHODS.indexOf(k) >= 0 && (PW[k] || []).length)
    .map(k => PW[k].map(w => '"' + w + '"').join(', ') + ' → "' + k + '"').join(' | ');
  return 'คุณเป็นผู้ช่วยบัญชีร้านขายยาไทย รูปนี้คือรายงานจากโปรแกรมร้าน (พิมพ์บนกระดาษ A4 แล้วถ่ายรูป) หรือบิลทั่วไป\n' +
    'ขั้นที่ 1 ระบุ doc_kind (ดูจากหัวรายงานและหัวคอลัมน์ ถ้าหัวรายงานเขียนต่างไปเล็กน้อยแต่คอลัมน์ตรง ให้ถือว่าเป็นประเภทนั้น):\n' +
    '- wholesale_delivery_report = "รายงานใบส่งของ" คอลัมน์: ลำดับที่, ชื่อลูกค้า, เลขที่ใบส่งของ, วันที่ขาย, จำนวนเงิน, จ่ายแล้ว, ค้างรับ, สถานะ\n' +
    '- retail_tax_invoice_report = "รายงานสรุปยอดขายตามใบกำกับภาษีอย่างย่อ" คอลัมน์: ลำดับที่, เลขที่บิล, เลขที่ Suspend, วันที่ขาย, เวลา, จำนวนเงิน, จำนวนเงินหลังลด, ราคาสินค้าไม่รวมภาษี, ภาษี, ผู้ขาย\n' +
    '- retail_card_report = "รายงานสรุปยอดขายหน้าร้านชำระด้วยบัตรเครดิต" คอลัมน์: ลำดับที่, เลขที่บิล, วันที่ขาย, เวลา, จำนวนเงิน, ชื่อลูกค้า, ประเภทบัตร, เลขที่บัตร, Change, รวมทั้งหมด\n' +
    '- single_bill = ใบเสร็จ/ใบสั่งซื้อ/ใบรายการ/ใบกำกับภาษี ของการซื้อขาย 1 ครั้ง\n' +
    '- other = อย่างอื่น\n' +
    'ขั้นที่ 2 ถ้าเป็นรายงาน ให้อ่าน "ทุกแถว" ในหน้านี้ตามลำดับ ห้ามข้าม ห้ามรวมแถว ใส่ใน array ที่ตรงกับประเภท (array อื่นให้ว่าง [])\n' +
    'กติกา:\n' +
    '0. อ่านจากรูปจริงเท่านั้น ตัวอย่างในคำอธิบายช่อง (ชื่อคน เลขที่ ชื่อสาขา) เป็นแค่รูปแบบ ห้ามเอามาใส่ถ้าในรูปไม่มี ชื่อลูกค้า/ผู้ขายใหม่ที่ไม่เคยเห็น ให้คัดลอกตามที่พิมพ์\n' +
    '1. ทุกแถวต้องกรอกครบทุกช่องที่มีตัวเลข/ข้อความในรูป โดยเฉพาะ จำนวนเงิน ค้างรับ หลังลด ไม่รวมภาษี รวมทั้งหมด ห้ามปล่อย null ถ้าในรูปมีค่า ช่องที่ว่างจริงๆ ให้ null ตัวเลขไม่มีคอมม่า (6,362.51 → 6362.51)\n' +
    '2. วันที่ในแถวเป็น วัน/เดือน/ปี พ.ศ. (09/12/2569) ให้แปลงเป็น ค.ศ. YYYY-MM-DD (2026-12-09) หัวรายงานอาจเป็น ค.ศ. อยู่แล้ว ถ้าปีพิมพ์ 2 หลัก (09/12/69) คือ พ.ศ. 2569\n' +
    '3. เลขที่บิล/เลขที่ใบส่งของ คัดลอกตรงตัว รวมตัวอักษรและเลข 0 นำหน้า\n' +
    '4. รายงานใบส่งของ: ช่องจ่ายแล้วมักมีลายมือเขียนบอกวิธีรับเงิน ให้คัดลอกลายมือลง handwriting ตามที่เห็นเสมอ และเลือก pay_method (ไม่สนตัวพิมพ์เล็ก/ใหญ่ และเว้นวรรค):\n' +
    '   ' + words + '\n' +
    '   ธนาคารอื่นที่ไม่อยู่ในรายการ → "โอน (ไม่ระบุธนาคาร)" | ลายมือ "สด" มักเขียนสั้นๆ ต่อท้ายตัวเลขจ่ายแล้ว\n' +
    '   มียอดจ่ายแต่ลายมืออ่านไม่ออก หรือเป็นคำที่ไม่รู้จัก → "ไม่ระบุ" (ระบบจะให้คนตรวจ) | ไม่มีการจ่าย หรือไม่มีลายมือ → "ไม่ระบุ"\n' +
    '   ตัวเลขจ่ายแล้วที่เขียนด้วยมือก็ให้อ่านมาใส่ paid ด้วย\n' +
    '5. totals ใส่เฉพาะเมื่อหน้านี้มีบรรทัด "รวม" ท้ายตาราง\n' +
    '6. page_no/page_total จากข้อความ "หน้าที่ 1 / 2" ถ้ามี\n' +
    '7. confidence = low ถ้ารูปเบลอ เอียงมาก ตัดขาด หรืออ่านตัวเลขบางแถวไม่ชัด';
}

function readDoc_(blob) {
  return geminiJson_(blob, docPrompt_(), DOC_SCHEMA, 16384);
}

/** ใช้ร่วมกันทั้งจาก LINE / ทดสอบ / อ่านซ้ำ */
function processReport_(doc, ctx) {
  const branch = doc.branch ? branchLabel_(doc.branch) : (ctx.fallbackBranch || UNKNOWN_BRANCH);
  const fx = fixDocDates_(doc, new Date());
  const iso = fx.iso;
  const ss = monthSS_(+iso.slice(0, 4), +iso.slice(5, 7));
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  let out;
  try {
    out = saveReport_(ss, doc, { branch: branch, iso: iso, session: ctx.session, no: ctx.no, sender: ctx.sender, url: ctx.url });
  } finally { lock.releaseLock(); }
  addBranch_(branch, ss);
  return { out: out, branch: branch, iso: iso, ss: ss, dateWarn: fx.warn };
}

function upsert_(sh, headers, rows) {
  if (!rows.length) return { added: 0, updated: 0 };
  const last = sh.getLastRow();
  const keyCol = headers.length;
  const keys = last > 1 ? sh.getRange(2, keyCol, last - 1, 1).getValues().map(r => String(r[0])) : [];
  const idx = {}; keys.forEach((k, i) => { if (k) idx[k] = i + 2; });
  const add = []; let updated = 0;
  rows.forEach(r => {
    const k = String(r[keyCol - 1]);
    if (idx[k] > 0) { sh.getRange(idx[k], 1, 1, keyCol).setValues([r]); updated++; }
    else if (!idx[k]) { idx[k] = -1; add.push(r); }
  });
  if (add.length) sh.getRange(last + 1, 1, add.length, keyCol).setValues(add);
  return { added: add.length, updated: updated };
}

function readTable_(ss, name, headers) {
  const sh = ss.getSheetByName(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, headers.length).getValues().map(r => {
    const o = {}; headers.forEach((h, i) => o[h] = r[i]); return o;
  });
}

function saveReport_(ss, doc, meta) {
  const branch = meta.branch, reportIso = meta.iso;
  const page = doc.page_no ? doc.page_no + (doc.page_total ? '/' + doc.page_total : '') : '';
  const tail = [page, meta.session, meta.url];
  const out = { kind: doc.doc_kind, rows: 0, added: 0, updated: 0, bad: [], dates: {}, sums: {} };
  const s = out.sums;
  const add = (k, v) => s[k] = Math.round(((s[k] || 0) + num_(v)) * 100) / 100;
  let res;

  const brP = branch + '|';
  if (doc.doc_kind === 'wholesale_delivery_report') {
    const ex = existingDocs_(ss.getSheetByName(SH.WS), WS_H, 'เลขที่ใบส่งของ');
    const rows = (doc.wholesale_rows || []).filter(r => r.doc_no).map((r, i) => {
      const iso = isoDate_(r.sale_date) || reportIso;
      const amount = n2_(r.amount), paid = n2_(r.paid), outst = n2_(r.outstanding);
      const method = PAY_METHODS.indexOf(r.pay_method) >= 0 ? r.pay_method : 'ไม่ระบุ';
      const issues = [];
      if (amount == null) issues.push('ไม่มียอด');
      else if (!near_(amount, num_(paid) + num_(outst), 0.02)) issues.push('ยอด≠จ่าย+ค้าง');
      if (num_(paid) > 0 && method === 'ไม่ระบุ') issues.push('จ่ายแล้วแต่ไม่รู้วิธีชำระ');
      if (num_(paid) === 0 && method !== 'ไม่ระบุ') issues.push('มีลายมือแต่ไม่มียอดจ่าย');
      const nd = nearDoc_(ex, brP + iso, r.line_no, String(r.doc_no).trim()); if (nd) issues.push(nd);
      if (issues.length) out.bad.push((r.line_no || i + 1) + ': ' + issues.join(','));
      out.dates[iso] = 1;
      add('amount', amount); add('paid', paid); add('outstanding', outst);
      if (num_(paid) > 0) add(method, paid);
      const no = String(r.doc_no).trim();
      return [toDate_(iso), branch, r.line_no || '', r.customer || '', no, v_(amount), v_(paid), v_(outst),
        method, r.handwriting || '', r.status || '', issues.join(', ') || 'ตรง'].concat(tail, [branch + '|' + iso + '|' + no]);
    });
    res = upsert_(ss.getSheetByName(SH.WS), WS_H, rows);
    out.rows = rows.length;
  } else if (doc.doc_kind === 'retail_tax_invoice_report') {
    const ex = existingDocs_(ss.getSheetByName(SH.RT), RT_H, 'เลขที่บิล');
    const rows = (doc.retail_rows || []).filter(r => r.bill_no).map((r, i) => {
      const iso = isoDate_(r.sale_date) || reportIso;
      const amt = n2_(r.amount), aft = n2_(r.after_discount), pre = n2_(r.pre_vat), vat = n2_(r.vat);
      const issues = [];
      if (aft == null) issues.push('ไม่มียอดหลังลด');
      else if (pre != null && vat != null && !near_(aft, pre + vat, 0.03)) issues.push('ก่อนภาษี+ภาษี≠หลังลด');
      if (amt != null && aft != null && aft - amt > 0.01) issues.push('หลังลด>ยอดเต็ม');
      const nd = nearDoc_(ex, brP + iso, r.line_no, String(r.bill_no).trim()); if (nd) issues.push(nd);
      if (issues.length) out.bad.push((r.line_no || i + 1) + ': ' + issues.join(','));
      out.dates[iso] = 1;
      add('amount', amt); add('after_discount', aft); add('pre_vat', pre); add('vat', vat);
      const bill = String(r.bill_no).trim();
      return [toDate_(iso), branch, r.line_no || '', bill, r.suspend_no || '', r.time || '', v_(amt), v_(aft), v_(pre), v_(vat),
        r.seller || '', issues.join(', ') || 'ตรง'].concat(tail, [branch + '|' + iso + '|' + bill]);
    });
    res = upsert_(ss.getSheetByName(SH.RT), RT_H, rows);
    out.rows = rows.length;
  } else if (doc.doc_kind === 'retail_card_report') {
    const ex = existingDocs_(ss.getSheetByName(SH.CD), CD_H, 'เลขที่บิล');
    const rows = (doc.card_rows || []).filter(r => r.bill_no).map((r, i) => {
      const iso = isoDate_(r.sale_date) || reportIso;
      const amt = n2_(r.amount), chg = n2_(r.change), tot = n2_(r.total);
      const issues = [];
      if (tot == null && amt == null) issues.push('ไม่มียอด');
      else if (tot != null && amt != null && !near_(tot, amt + num_(chg), 0.02) && !near_(tot, amt, 0.02)) issues.push('ยอด≠รวมทั้งหมด');
      const nd = nearDoc_(ex, brP + iso, r.line_no, String(r.bill_no).trim()); if (nd) issues.push(nd);
      if (issues.length) out.bad.push((r.line_no || i + 1) + ': ' + issues.join(','));
      out.dates[iso] = 1;
      add('total', tot != null ? tot : amt);
      const bill = String(r.bill_no).trim();
      return [toDate_(iso), branch, r.line_no || '', bill, r.time || '', v_(amt), r.customer || '', r.card_type || '', r.card_ref || '',
        v_(chg), v_(tot != null ? tot : amt), issues.join(', ') || 'ตรง'].concat(tail, [branch + '|' + iso + '|' + bill]);
    });
    res = upsert_(ss.getSheetByName(SH.CD), CD_H, rows);
    out.rows = rows.length;
  }
  out.added = res ? res.added : 0; out.updated = res ? res.updated : 0;
  if (!Object.keys(out.dates).length) out.dates[reportIso] = 1;

  const t = doc.totals;
  if (t && Object.keys(t).some(k => t[k] != null)) {
    const label = KIND_LABEL[doc.doc_kind];
    upsert_(ss.getSheetByName(SH.TOT), TOT_H, [[toDate_(reportIso), branch, label,
      v_(n2_(t.amount)), v_(n2_(t.paid)), v_(n2_(t.outstanding)), v_(n2_(t.after_discount)), v_(n2_(t.pre_vat)),
      v_(n2_(t.vat)), v_(n2_(t.total)), meta.session, meta.url, branch + '|' + reportIso + '|' + label]]);
    out.printed = t;
  }
  ss.getSheetByName(SH.IMG).appendRow([new Date(), meta.session, meta.no || '', meta.sender || '', branch,
    KIND_SHORT[doc.doc_kind] || doc.doc_kind, toDate_(reportIso), page, out.rows, out.bad.length ? out.bad.length + ' แถวควรตรวจ' : 'ตรง', meta.url]);
  return out;
}

/** ย้ายแถว "ไม่ระบุสาขา" ของรอบนี้ไปเป็นสาขาที่รู้แล้ว */
function reassignBranch_(ss, sessionId, branch) {
  [[SH.WS, WS_H, 'เลขที่ใบส่งของ'], [SH.RT, RT_H, 'เลขที่บิล'], [SH.CD, CD_H, 'เลขที่บิล'], [SH.TOT, TOT_H, 'ประเภทรายงาน']]
    .forEach(([name, H, docCol]) => {
      const sh = ss.getSheetByName(name);
      const last = sh.getLastRow();
      if (last < 2) return;
      const data = sh.getRange(2, 1, last - 1, H.length).getValues();
      const iB = H.indexOf('สาขา'), iS = H.indexOf('รอบส่ง'), iD = H.indexOf(docCol), iK = H.length - 1;
      let changed = false;
      data.forEach(r => {
        if (String(r[iS]) === String(sessionId) && r[iB] === UNKNOWN_BRANCH) {
          r[iB] = branch; r[iK] = branch + '|' + dkey_(r[0]) + '|' + String(r[iD]).trim(); changed = true;
        }
      });
      if (changed) sh.getRange(2, 1, data.length, H.length).setValues(data);
    });
}

/* =========================  สรุปยอดรายวัน  ========================= */

function dayTotals_(ss, branch, iso) {
  const same = (o) => o['สาขา'] === branch && dkey_(o['วันที่ขาย']) === iso;
  const ws = readTable_(ss, SH.WS, WS_H).filter(same);
  const rt = readTable_(ss, SH.RT, RT_H).filter(same);
  const cd = readTable_(ss, SH.CD, CD_H).filter(same);
  const r2 = (x) => Math.round(x * 100) / 100;
  const sum = (arr, f, cond) => r2(arr.filter(cond || (() => true)).reduce((a, o) => a + num_(o[f]), 0));
  const d = {
    retailCount: rt.length, cardCount: cd.length, wsCount: ws.length,
    retail: sum(rt, 'หลังลด'), pp: sum(cd, 'รวมทั้งหมด'),
    ws: sum(ws, 'จำนวนเงิน'), paid: sum(ws, 'จ่ายแล้ว'), credit: sum(ws, 'ค้างรับ'),
    bbl: sum(ws, 'จ่ายแล้ว', o => o['วิธีชำระ'] === 'โอน BBL'),
    gsb: sum(ws, 'จ่ายแล้ว', o => o['วิธีชำระ'] === 'โอน ออมสิน'),
    cashWs: sum(ws, 'จ่ายแล้ว', o => o['วิธีชำระ'] === 'เงินสด'),
    otherTr: sum(ws, 'จ่ายแล้ว', o => o['วิธีชำระ'] === 'โอน K SHOP' || o['วิธีชำระ'] === 'โอน (ไม่ระบุธนาคาร)'),
    unknownPaid: sum(ws, 'จ่ายแล้ว', o => o['วิธีชำระ'] === 'ไม่ระบุ' && num_(o['จ่ายแล้ว']) > 0),
    badRows: [ws, rt, cd].reduce((a, arr) => a + arr.filter(o => o['ตรวจแถว'] && o['ตรวจแถว'] !== 'ตรง').length, 0),
  };
  // หน้าที่ขาด (จาก "หน้า 1/2")
  d.missingPages = [];
  [[ws, 'wholesale_delivery_report'], [rt, 'retail_tax_invoice_report'], [cd, 'retail_card_report']].forEach(([arr, kind]) => {
    let total = 0; const seen = {}, noNum = {};
    arr.forEach(o => {
      const m = String(o['หน้า'] || '').match(/^(\d+)(?:\/(\d+))?$/);
      if (m) { seen[+m[1]] = 1; total = Math.max(total, +(m[2] || 0)); }
      else noNum[o['รูป'] || 'x'] = 1;   // รูปที่ไม่มีเลขหน้าพิมพ์ = นับแทนหน้าที่ขาดไปหนึ่งหน้า
    });
    const miss = []; for (let i = 1; i <= total; i++) if (!seen[i]) miss.push(i);
    miss.splice(0, Object.keys(noNum).length);
    if (miss.length) d.missingPages.push(KIND_SHORT[kind] + ' หน้า ' + miss.join(','));
  });
  d.printed = {};
  readTable_(ss, SH.TOT, TOT_H).filter(same).forEach(o => d.printed[o['ประเภทรายงาน']] = o);
  const man = readTable_(ss, SH.MANUAL, MAN_H).find(o => o['สาขา'] === branch && dkey_(o['วันที่']) === iso);
  d.manual = man || null;
  const mv = (c) => man && man[c] !== '' ? num_(man[c]) : null;
  d.kshop = mv('โอน K SHOP (จริง)'); d.expR = mv('คชจ.ปลีก'); d.drawer = mv('เงินสดเก๊ะปลีก (รวม พนง.)');
  d.coupon = mv('คูปอง (ใบ)'); d.expW = mv('คชจ.ขายส่ง');
  // ปรับยอด (ชีต "ปรับยอด" — ไฟล์เก่าที่ยังไม่มีชีตนี้ถือว่าไม่มีรายการ)
  const adjSh = ss.getSheetByName(SH.ADJ);
  const dayNo = +iso.slice(8, 10);
  const adjRows = adjSh ? readTable_(ss, SH.ADJ, ADJ_H).filter(o => o['สาขา'] === branch && +o['วันที่ (1-31)'] === dayNo && num_(o['จำนวนเงินที่หัก']) > 0) : [];
  const adjOf = (t) => r2(adjRows.filter(o => o['ประเภทการปรับ'] === t).reduce((a, o) => a + num_(o['จำนวนเงินที่หัก']), 0));
  d.adj = { pp: adjOf(ADJ_PP), bbl: adjOf(ADJ_BBL), credit: adjOf(ADJ_AR), rows: adjRows };
  d.ppNet = r2(d.pp - d.adj.pp); d.bblNet = r2(d.bbl - d.adj.bbl); d.creditNet = r2(d.credit - d.adj.credit);
  d.diffR = d.retailCount && man ? r2(num_(d.kshop) + num_(d.expR) + num_(d.drawer) - d.retail) : null;
  d.diffW = d.wsCount ? r2(d.bblNet + d.gsb + d.cashWs + num_(d.expW) + d.creditNet - d.ws) : null;
  return d;
}

function diffText_(x) {
  if (x == null) return '-';
  if (Math.abs(x) < 0.005) return '0.00 ✓';
  return (x < 0 ? '❗ขาด ' : '❗เกิน ') + baht_(Math.abs(x));
}

function dayMessage_(ss, branch, iso) {
  const d = dayTotals_(ss, branch, iso);
  const P = d.printed;
  let mismatch = false;
  const chk = (calc, printedVal) => {
    if (printedVal === '' || printedVal == null) return '';
    if (near_(calc, printedVal, 0.5)) return ' ✓';
    mismatch = true;
    return ' ⚠️ ท้ายรายงาน ' + baht_(printedVal);
  };
  const pr = P[KIND_LABEL.retail_tax_invoice_report] || {};
  const pc = P[KIND_LABEL.retail_card_report] || {};
  const pw = P[KIND_LABEL.wholesale_delivery_report] || {};
  const L = ['📅 ' + thaiDate_(iso) + ' · ' + branch];
  L.push('🛒 ขายปลีก ' + baht_(d.retail) + chk(d.retail, pr['หลังลด']));
  L.push('   ├ โอน PP ' + baht_(d.pp) + chk(d.pp, pc['รวมทั้งหมด']) + (d.adj.pp ? ' → สุทธิ ' + baht_(d.ppNet) : ''));
  if (d.manual) {
    L.push('   ├ K SHOP จริง ' + baht_(d.kshop) + ' · เก๊ะ ' + baht_(d.drawer) + ' · คชจ ' + baht_(d.expR) + (d.coupon ? ' · คูปอง ' + d.coupon + ' ใบ' : ''));
    L.push('   └ ขาด/เกิน ปลีก ' + diffText_(d.diffR));
  } else L.push('   └ ขาด/เกิน ปลีก: รอยอดนับมือ');
  L.push('🚚 ขายส่ง ' + baht_(d.ws) + chk(d.ws, pw['จำนวนเงิน']));
  L.push('   ├ BBL ' + baht_(d.bblNet) + (d.adj.bbl ? ' (หัก ' + baht_(d.adj.bbl) + ')' : '') + ' · ออมสิน ' + baht_(d.gsb) + ' · สด ' + baht_(d.cashWs));
  L.push('   ├ เครดิต ' + baht_(d.credit) + chk(d.credit, pw['ค้างรับ']) + (d.adj.credit ? ' → สุทธิ ' + baht_(d.creditNet) : '') + (d.expW ? ' · คชจ ' + baht_(d.expW) : ''));
  L.push('   └ ขาด/เกิน ส่ง ' + diffText_(d.diffW));
  if (d.adj.rows.length) L.push('✎ ปรับยอด: ' + d.adj.rows.map(o => o['ประเภทการปรับ'] + ' ' + baht_(num_(o['จำนวนเงินที่หัก'])) + (o['หมายเหตุ / อ้างอิง'] ? ' (' + o['หมายเหตุ / อ้างอิง'] + ')' : '')).join(' · '));
  if (d.unknownPaid) L.push('⚠️ ใบส่งของจ่ายแล้วแต่ไม่รู้ว่าสด/โอน ' + baht_(d.unknownPaid) + ' (ลายมือไม่ชัด)');
  if (d.otherTr) L.push('⚠️ ใบส่งของโอนเข้าบัญชีอื่น (K SHOP/ไม่ระบุ) ' + baht_(d.otherTr) + ' ไม่อยู่ในช่อง BBL/ออมสิน');
  const missing = [];
  if (!d.wsCount) missing.push('ใบส่งของ');
  if (!d.retailCount) missing.push('ใบกำกับภาษีอย่างย่อ');
  if (!d.cardCount) missing.push('ชำระด้วยบัตร/พร้อมเพย์');
  if (missing.length) L.push('⏳ ยังไม่ได้ส่ง: ' + missing.join(', '));
  if (d.missingPages.length) L.push('📄 หน้าที่ยังขาด: ' + d.missingPages.join(' · '));
  if (mismatch) L.push('❗ ยอดไม่ตรงท้ายรายงาน อาจส่งไม่ครบทุกหน้า');
  if (d.badRows) L.push('🔎 มี ' + d.badRows + ' แถวที่ AI อ่านแล้วตัวเลขไม่ลงตัว (แอดมินตรวจในชีต)');
  if (!d.manual) L.push('✍️ ยังไม่ได้พิมพ์ยอดนับมือ เช่น\n' + MANUAL_EXAMPLE);
  d.ok = !missing.length && !d.missingPages.length && !mismatch && !!d.manual && !d.unknownPaid &&
    (d.diffR == null || Math.abs(d.diffR) < 0.005) && (d.diffW == null || Math.abs(d.diffW) < 0.005);
  return L.join('\n');
}

/** ตอนกด "ส่งครบแล้ว" */
function finishReports_(s) {
  const days = {};
  Object.keys(s.touched || {}).forEach(k => {
    const p = k.split('|');
    const b = p[0] === UNKNOWN_BRANCH && s.branch ? s.branch : p[0];
    if (p[1]) days[b + '|' + p[1]] = [b, p[1], p[0] === UNKNOWN_BRANCH];
  });
  const out = [];
  Object.keys(days).sort().forEach(k => {
    const [b, iso, wasUnknown] = days[k];
    const ss = monthSS_(+iso.slice(0, 4), +iso.slice(5, 7));
    if (wasUnknown && s.branch) {
      const lock = LockService.getScriptLock(); lock.waitLock(60000);
      try { reassignBranch_(ss, s.id, s.branch); } finally { lock.releaseLock(); }
    }
    if (b === UNKNOWN_BRANCH) out.push('🏷 มีรายงานที่ไม่รู้สาขา (แอดมิน: พิมพ์ "สาขา 2" แล้วส่งใหม่)');
    else out.push(dayMessage_(ss, b, iso));
  });
  return out;
}

function reportPageMessage_(no, doc, out, branch) {
  const L = ['✅ รูปที่ ' + no + ' · ' + KIND_SHORT[doc.doc_kind]];
  L.push('📅 ' + thaiDate_(isoDate_(doc.report_date) || Object.keys(out.dates)[0]) + ' · ' + branch +
    (doc.page_no ? ' · หน้า ' + doc.page_no + (doc.page_total ? '/' + doc.page_total : '') : ''));
  L.push('📋 อ่านได้ ' + out.rows + ' แถว' + (out.updated ? ' (ส่งซ้ำ อัปเดต ' + out.updated + ')' : ''));
  const s = out.sums;
  if (doc.doc_kind === 'wholesale_delivery_report') {
    L.push('💰 ' + baht_(s.amount) + ' · จ่ายแล้ว ' + baht_(s.paid) + ' · ค้างรับ ' + baht_(s.outstanding));
    PAY_METHODS.filter(k => k !== 'ไม่ระบุ' && s[k]).forEach(k => L.push('   • ' + k + ' ' + baht_(s[k])));
  } else if (doc.doc_kind === 'retail_tax_invoice_report') {
    L.push('💰 ยอดหลังลด ' + baht_(s.after_discount));
  } else {
    L.push('💰 ยอดโอน/บัตร ' + baht_(s.total));
  }
  if (out.printed) L.push('🧮 มีบรรทัดรวมท้ายรายงาน จะเทียบตอนกด "ส่งครบแล้ว"');
  if (branch === UNKNOWN_BRANCH) L.push('🏷 รายงานนี้ไม่มีชื่อสาขา แอดมินพิมพ์ "สาขา 2" (เลขสาขา) ก่อนกดส่งครบ');
  if (out.bad.length) L.push('⚠️ แถวที่ควรตรวจ: ' + out.bad.slice(0, 5).join(' | ') + (out.bad.length > 5 ? ' …' : ''));
  if (doc.confidence === 'low') L.push('⚠️ รูปไม่ค่อยชัด ถ้าเป็นไปได้ถ่ายใหม่ให้ตรงและสว่างขึ้น');
  return L.join('\n');
}

/* =========================  งานตามเวลา  ========================= */

/** ทุกคืน: สาขาที่ยังส่งไม่ครบ → เตือนพนักงานสาขานั้น */
function nightlyJob(e) {
  triggerOrOwner_(e);
  const now = new Date();
  const iso = fmt_(now, 'yyyy-MM-dd');
  const ss = monthSS_(+iso.slice(0, 4), +iso.slice(5, 7));
  // สร้างไฟล์เดือนหน้าไว้ก่อนในคืนสุดท้ายของเดือน (ไม่ต้องรอตอนพนักงานส่งรูปแรกของเดือน)
  try {
    const tm = new Date(now.getTime() + 864e5);
    if (fmt_(tm, 'M') !== fmt_(now, 'M')) monthSS_(+fmt_(tm, 'yyyy'), +fmt_(tm, 'M'));
  } catch (x) { logError_(x, 'pre-create month'); }
  try { updateBranchLists_(ss); } catch (x) { }
  const staff = staffList_();
  branches_().forEach(b => {
    const to = staff.filter(u => u.branch === b && u.role !== 'แอดมิน');
    if (!to.length) return;
    const d = dayTotals_(ss, b, iso);
    const miss = [];
    if (!d.wsCount) miss.push('รายงานใบส่งของ');
    if (!d.retailCount) miss.push('รายงานใบกำกับภาษีอย่างย่อ');
    if (!d.cardCount) miss.push('รายงานชำระด้วยบัตร/พร้อมเพย์');
    if (d.missingPages.length) miss.push('หน้าที่ขาด: ' + d.missingPages.join(', '));
    if (!d.manual) miss.push('ยอดนับมือ (' + MANUAL_EXAMPLE + ')');
    if (!miss.length) return;
    const text = '⏰ ' + b + ' วันที่ ' + thaiDate_(iso) + ' ยังขาด:\n• ' + miss.join('\n• ') + '\n\nกด "ส่งรูปบิล" แล้วส่งให้ครบนะครับ';
    to.forEach(u => { try { push_(u.userId, [txt_(text, 'idle')]); } catch (e) { logError_(e, 'nightly push'); } });
  });
}

/** ทุกเช้า: สรุปเมื่อวานทุกสาขาให้แอดมิน + ลบรูปเก่า */
function morningJob(e) {
  triggerOrOwner_(e);
  const y = new Date(Date.now() - 864e5);
  const iso = fmt_(y, 'yyyy-MM-dd');
  const ss = monthSS_(+iso.slice(0, 4), +iso.slice(5, 7));
  const admins = staffList_().filter(u => u.role === 'แอดมิน');
  const list = branches_();
  if (admins.length && list.length) {
    const parts = ['☀️ สรุปยอด ' + thaiDate_(iso)];
    let allOk = true;
    list.forEach(b => {
      const msg = dayMessage_(ss, b, iso);
      const d = dayTotals_(ss, b, iso);
      if (!d.wsCount && !d.retailCount && !d.cardCount && !d.manual) { parts.push('\n❌ ' + b + ': ยังไม่ส่งอะไรเลย'); allOk = false; return; }
      parts.push('\n' + msg);
      if (/⏳|📄|❗|⚠️|✍️/.test(msg)) allOk = false;
    });
    parts.push('\n' + (allOk ? '✅ ทุกสาขาครบและตรง' : 'มีบางสาขาที่ต้องตรวจ') + '\n📊 ' + ss.getUrl());
    const text = parts.join('\n').slice(0, 4900);
    admins.forEach(u => { try { push_(u.userId, [{ type: 'text', text: text }]); } catch (e) { logError_(e, 'morning push'); } });
  }
  cleanupImages_();
}

/** ย้ายรูปที่เก่ากว่า RETENTION_DAYS ลงถังขยะ (กู้คืนได้ 30 วัน) — ตัวเลขในชีตยังอยู่
 *  ครอบคลุมโฟลเดอร์ "ปี-เดือน" (รวมโฟลเดอร์ย่อยสาขา/วันที่ ของรูปที่อนุมัติทางเว็บ) และโฟลเดอร์ "ไม่ผ่าน" */
function cleanupImages_() {
  const days = retentionDays_();
  if (!days) return 0;
  const cutoff = Date.now() - days * 864e5;
  const root = DriveApp.getFolderById(prop_('FOLDER_ID'));
  let n = 0;
  const sweep = (folder, depth) => {
    const files = folder.getFiles();
    while (files.hasNext()) {
      const file = files.next();
      if (file.getDateCreated().getTime() < cutoff) { file.setTrashed(true); n++; }
    }
    if (depth >= 4) return;
    const subs = folder.getFolders();
    while (subs.hasNext()) sweep(subs.next(), depth + 1);
  };
  const folders = root.getFolders();
  while (folders.hasNext()) {
    const f = folders.next();
    if (/^\d{4}-\d{2}$/.test(f.getName()) || f.getName() === 'ไม่ผ่าน') sweep(f, 0);
  }
  if (n) Logger.log('ย้ายรูปเก่าลงถังขยะ ' + n + ' รูป');
  return n;
}

/* =========================  LINE helpers  ========================= */

function lineApi_(method, url, body) {
  const opt = {
    method: method, muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') },
  };
  if (body !== undefined) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  const res = UrlFetchApp.fetch(url, opt);
  const code = res.getResponseCode();
  const text = res.getContentText();
  if (code >= 300) throw new Error('LINE API ' + code + ': ' + text.slice(0, 300));
  return text ? JSON.parse(text) : {};
}

function reply_(ev, messages) {
  try {
    lineApi_('post', 'https://api.line.me/v2/bot/message/reply', { replyToken: ev.replyToken, messages: messages });
  } catch (e) {
    // reply token หมดอายุ (อ่านนาน) → ใช้ push แทน
    lineApi_('post', 'https://api.line.me/v2/bot/message/push', { to: ev.source.userId, messages: messages });
  }
}

function startLoading_(userId) {
  try { lineApi_('post', 'https://api.line.me/v2/bot/chat/loading/start', { chatId: userId, loadingSeconds: 30 }); }
  catch (e) { /* ไม่สำคัญ */ }
}

function getLineContent_(messageId) {
  const res = UrlFetchApp.fetch('https://api-data.line.me/v2/bot/message/' + messageId + '/content', {
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('ดึงรูปจาก LINE ไม่ได้: ' + res.getResponseCode());
  return res.getBlob();
}

function displayName_(userId) {
  const cache = CacheService.getScriptCache();
  const k = 'name_' + userId;
  const hit = cache.get(k);
  if (hit) return hit;
  let name = userId.slice(0, 8);
  try { name = lineApi_('get', 'https://api.line.me/v2/bot/profile/' + userId).displayName || name; } catch (e) { }
  cache.put(k, name, 21600);
  return name;
}

function quick_(mode) {
  const items = mode === 'active'
    ? [
        { type: 'action', action: { type: 'camera', label: '📷 ถ่ายรูป' } },
        { type: 'action', action: { type: 'cameraRoll', label: '🖼 เลือกรูป' } },
        { type: 'action', action: { type: 'message', label: '✅ ส่งครบแล้ว', text: '✅ ส่งครบแล้ว' } },
      ]
    : [{ type: 'action', action: { type: 'message', label: '📸 ส่งรูปบิล', text: 'ส่งรูปบิล' } }];
  return { items: items };
}

function txt_(text, mode) {
  return { type: 'text', text: text, quickReply: quick_(mode || 'idle') };
}

function push_(to, messages) {
  lineApi_('post', 'https://api.line.me/v2/bot/message/push', { to: to, messages: messages });
}

/* =========================  Session (รอบส่ง)  ========================= */

function newSession_(userId, user) {
  const s = {
    id: fmt_(new Date(), 'yyMMdd-HHmm'),
    start: Date.now(), count: 0, ok: 0, fail: 0, check: 0, total: 0,
    reports: 0, touched: {}, manual: {}, branch: user && user.role !== 'แอดมิน' ? user.branch : '',
  };
  saveSession_(userId, s);
  return s;
}
function getSession_(userId) {
  const raw = PropertiesService.getScriptProperties().getProperty('S_' + userId);
  if (!raw) return null;
  const s = JSON.parse(raw);
  if (Date.now() - s.start > CFG.SESSION_HOURS * 3600e3) { endSession_(userId); return null; }
  return s;
}

function saveSession_(userId, s) {
  PropertiesService.getScriptProperties().setProperty('S_' + userId, JSON.stringify(s));
}

function endSession_(userId) {
  PropertiesService.getScriptProperties().deleteProperty('S_' + userId);
}

/* =========================  Storage helpers  ========================= */

function sheet_(name) {
  return SpreadsheetApp.openById(prop_('SHEET_ID')).getSheetByName(name);
}

function saveImage_(blob, sessionId, no, sender) {
  const root = DriveApp.getFolderById(prop_('FOLDER_ID'));
  const month = Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM');
  const it = root.getFoldersByName(month);
  const folder = it.hasNext() ? it.next() : root.createFolder(month);
  const ext = /png/.test(blob.getContentType()) ? 'png' : 'jpg';
  return folder.createFile(blob.copyBlob().setName(sessionId + '_' + no + '_' + sender + '.' + ext));
}

function logError_(err, detail) {
  console.error(err, detail);
  try {
    sheet_('errors').appendRow([new Date(), String(err && err.message || err),
      String(typeof detail === 'string' ? detail : JSON.stringify(detail || '')).slice(0, 2000)]);
  } catch (e) { }
}

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }

function num_(v) { const n = Number(v); return isNaN(n) ? 0 : n; }

function numOrBlank_(v) { return v == null || v === '' || isNaN(Number(v)) ? '' : Number(v); }

function baht_(n) { return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

/* =========================  ทดสอบ / ดูแลระบบ  ========================= */

function testReadBill() {
  ownerOnly_();
  const root = DriveApp.getFolderById(prop_('FOLDER_ID'));
  const it = root.getFoldersByName('ตัวอย่าง');
  const blobs = [];
  if (it.hasNext()) {
    const files = it.next().getFiles();
    while (files.hasNext()) { const f = files.next(); if (/^image\//.test(f.getMimeType())) blobs.push(f.getBlob()); }
  }
  if (!blobs.length) {
    const files = root.searchFiles("mimeType contains 'image/'");
    blobs.push(files.hasNext() ? files.next().getBlob() : UrlFetchApp.fetch(TEST_RECEIPT_URL).getBlob());
  }
  Logger.log('รุ่น Gemini: ' + (prop_('GEMINI_MODEL') || CFG.MODEL_PREFS[0]) + ' | จำนวนรูป: ' + blobs.length);
  blobs.forEach(blob => {
    const bill = readBill_(blob);
    const chk = checkBill_(bill);
    Logger.log('===== ' + blob.getName() + ' =====\n' + billMessage_(bill, chk, 1, !chk.ok || bill.confidence === 'low') +
      '\n--- JSON ---\n' + JSON.stringify(bill));
  });
}

/** ทดสอบรายงาน: อ่านทุกรูปในโฟลเดอร์ Drive "ตัวอย่างรายงาน" แล้วบันทึกลงไฟล์รายเดือน (รอบส่ง = TEST) */
function testReports() {
  ownerOnly_();
  const root = DriveApp.getFolderById(prop_('FOLDER_ID'));
  const it = root.getFoldersByName('ตัวอย่างรายงาน');
  if (!it.hasNext()) throw new Error('ไม่พบโฟลเดอร์ "ตัวอย่างรายงาน"');
  const files = it.next().getFiles();
  const list = [];
  while (files.hasNext()) { const f = files.next(); if (/^image\//.test(f.getMimeType())) list.push(f); }
  list.sort((a, b) => a.getName().localeCompare(b.getName()));
  runReports_(list.map((f, i) => ({ f: f, no: i + 1 })), 'TEST', 'ทดสอบ');
}

/** อ่านรูปของรอบส่งล่าสุดจาก LINE (ที่เก็บใน Drive) ใหม่ แล้วบันทึกลงไฟล์รายเดือน */
function reprocessLastSession() {
  ownerOnly_();
  const root = DriveApp.getFolderById(prop_('FOLDER_ID'));
  const folders = root.getFolders(), all = [];
  while (folders.hasNext()) {
    const fo = folders.next();
    if (!/^\d{4}-\d{2}$/.test(fo.getName())) continue;
    const files = fo.getFiles();
    while (files.hasNext()) { const f = files.next(); const m = f.getName().match(/^(\d{6}-\d{4})_(\d+)_(.*)\.\w+$/); if (m) all.push({ f: f, sid: m[1], no: +m[2], sender: m[3] }); }
  }
  if (!all.length) throw new Error('ไม่มีรูปจาก LINE');
  const sid = all.map(x => x.sid).sort().pop();
  runReports_(all.filter(x => x.sid === sid).sort((a, b) => a.no - b.no), sid, null);
}

function runReports_(list, sid, sender) {
  Logger.log('รุ่น Gemini: ' + (prop_('GEMINI_MODEL') || CFG.MODEL_PREFS[0]) + ' | รอบ ' + sid + ' | ' + list.length + ' รูป');
  const s = { id: sid, touched: {}, branch: '' };
  list.forEach(x => {
    const t0 = Date.now();
    const doc = readDoc_(x.f.getBlob());
    if (!KIND_LABEL[doc.doc_kind]) { Logger.log('รูปที่ ' + x.no + ' → ' + doc.doc_kind + ' (ข้าม)'); return; }
    const res = processReport_(doc, { fallbackBranch: s.branch || UNKNOWN_BRANCH, session: sid, no: x.no, sender: sender || x.sender, url: x.f.getUrl() });
    if (doc.branch && !s.branch) s.branch = res.branch;
    s.touched[res.branch + '|' + res.iso] = 1;
    Logger.log('(' + ((Date.now() - t0) / 1000).toFixed(1) + 's)\n' + reportPageMessage_(x.no, doc, res.out, res.branch));
  });
  finishReports_(s).forEach(m => Logger.log(m));
}

/** สร้างสูตรในชีตสรุปยอดและชีตรายการทั้งหมด ของไฟล์รายเดือนทุกไฟล์ใหม่ (ใช้หลังแก้โค้ด) — ข้อมูลไม่หาย */
function refreshMonthFormulas() {
  ownerOnly_();
  Object.keys(PropertiesService.getScriptProperties().getProperties()).filter(k => /^MS_/.test(k)).forEach(k => {
    const y = +k.slice(3, 7), m = +k.slice(8, 10);
    const ss = SpreadsheetApp.openById(prop_(k));
    const keep = ss.getSheetByName(SH.SUMMARY).getRange('B2').getValue();
    const sum = ss.getSheetByName(SH.SUMMARY);
    sum.getRange('A1:T45').breakApart();
    sum.getRange('A1:T45').clear();
    sum.showColumns(1, 20);
    buildSummary_(ss, y, m);
    buildViews_(ss, y, m);
    if (keep) sum.getRange('B2').setValue(keep);
    Logger.log('สร้างสูตรใหม่: ' + ss.getName());
  });
}

/** ล้างข้อมูลทั้งหมด: ไฟล์รายเดือนลงถังขยะ (กู้คืนได้), ล้าง bills/items/errors และรอบส่งที่ค้าง — รายชื่อพนักงานยังอยู่ */
function resetAllData() {
  ownerOnly_();
  const p = PropertiesService.getScriptProperties();
  const log = [];
  Object.keys(p.getProperties()).forEach(k => {
    if (/^MS_/.test(k)) { try { DriveApp.getFileById(p.getProperty(k)).setTrashed(true); log.push('ไฟล์ ' + k.slice(3) + ' → ถังขยะ'); } catch (e) { } p.deleteProperty(k); }
    if (/^S_U/.test(k)) p.deleteProperty(k);
  });
  hashSheet_();
  [MAIN.MONTHS, MAIN.BILLS, MAIN.ITEMS, MAIN.ERRORS, MAIN.HASH].forEach(n => {
    const sh = sheet_(n); if (!sh) return; const rows = sh.getLastRow() - 1;
    if (rows > 0) { sh.deleteRows(2, rows); log.push(n + ': ลบ ' + rows + ' แถว'); }
  });
  const now = new Date();
  monthSS_(+fmt_(now, 'yyyy'), +fmt_(now, 'M'));
  Logger.log(log.join('\n') || 'ไม่มีข้อมูลให้ลบ');
}

const TEST_RECEIPT_URL = 'https://upload.wikimedia.org/wikipedia/commons/0/0b/ReceiptSwiss.jpg';

/** รูปเมนู 1200x405 (PNG base64) */
const RICHMENU_PNG = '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E2BNEiABEiABEiABEkgBAvEew4jrANZPJ1bKtosHUsDt2CUJkAAJxDcBWk8CJEACJEACJEACJEACJOA/AcQuEMPwv4X5aloSxHkNLFcTzV7+wcE5riYzTQKxQIA6kgAJkAAJkAAJkAAJkAAJkAAJxAmBcQfnWqM38R2/sShRXk+3Mm15otmfHP5V9lw6kpjgngRIgARIgARIgARIgARIgARIgARIwGQEYtscxCw+PvyLNTqjvBqirDW8VYj18rieQmg7saMPzrYd8pMESIAESIAESIAESIAESIAESMCVANMkQAIpRoAxi0T0DGBZOUw4NF/Wnd9tPeJ/EiABEiABEiABEiABEggPAUolARIgARIggUAJIFaBmEWg7cxY35KQ4DyHMl7Tg/fPMOP5pU0kQAIkQAIkYCYCtIUESIAESIAESIAE4oqAY6wiXuM1thNuUUrZjvWnUvGZnnVihUw7tkQz4I4ESIAEzEuAlpEACZAACZAACZAACZAACcQCAcQoEKuw6apUfMZrbPZzCqGNhPWzz94v5cy189Yj/icBLwRYRAIkQAIkQAIkQAIkQAIkQAIkQAJhJIDYBGIUYewi5kSnSAArWin9d/m49Nj9WbSqR71IgARIgARIgARIgARIgARIgARIIKYIUNngCCA2gRhFcK3N2cqSIM5rYLmaGW/lnx/9QyYf+c0VA9MkQAIkQAIkQAIkQAIkQAIkkBIE2CcJkECcEUBMArEJV7PjLT7jar9FiXLNc0qrOCzvtPMT+efcDicOTJAACZAACZAACZAACcQqAepNAiRAAiRAArFBALEIxCTcaRuP8RlHDpxC6EjjxjGimi/uGC+nuR7WDSL8IAESIAESiHsCBEACJEACJEACJEACJBBWAohBIBaBmERYO4pR4QxgeThxmy7sl+e3v++hlNkkQAIkEDgBtiABEiABEiABEiABEiABEiABTwQQg0AswlN5vOdbEhKc18BiOonHvJOrpf2O8fHuI9FkP3UhARIgARIgARIgARIgARIgARIgAdMRwMirn0+scrIrzuMz4mq/RSnlBEgpph2BfHl0kby2a5JjFo9JgARIgARIgARIgARIgARIgARIIMoJUL1YIYCYwxfW2INSjMc4njOlnHlwCqEjHQ/HHx/+hUEsD2yYTQIkQAIkQAIkQAIkQAKmJUDDSIAESCDMBBC8Qswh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';
