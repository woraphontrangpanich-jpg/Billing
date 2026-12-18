/**
 * ================== หน้าเว็บอัปโหลดรูป + หน้าอนุมัติ (แทน LINE) ==================
 *
 *  /exec?p=upload  พนักงาน (ใครก็ได้ที่มีลิงก์) เลือกสาขา/วันที่ แล้วอัปโหลดรูปหรือกรอกยอดนับมือ
 *                  → รูปเก็บใน Drive โฟลเดอร์ "รออนุมัติ/<สาขา>/<วันที่>" สถานะ "รออนุมัติ"
 *  /exec?p=admin   แอดมิน (ใช้รหัสแอดมิน) ดูรูป แก้สาขา/วันที่ แล้วกด "อนุมัติ"
 *                  → Gemini อ่านรูป → บันทึกลงชีตรายเดือน (ฟังก์ชันเดียวกับตอนส่งทาง LINE)
 *                  → แดชบอร์ดเห็นเฉพาะข้อมูลที่อนุมัติแล้ว (เพราะข้อมูลเข้าชีตตอนอนุมัติเท่านั้น)
 *
 *  Drive:  <โฟลเดอร์หลัก>/รออนุมัติ/สาขา 2/2026-12-09/…jpg      (ยังไม่อนุมัติ)
 *          <โฟลเดอร์หลัก>/2026-12/สาขา 2/2026-12-09/…jpg      (อนุมัติแล้ว)
 *          <โฟลเดอร์หลัก>/ไม่ผ่าน/สาขา 2/2026-12-09/…jpg      (ไม่ผ่าน)
 *
 *  ตั้งค่าเสริมใน ตั้งค่า.gs (ไม่ใส่ก็ได้):  UPLOAD_PIN: '1234'  = ต้องใส่รหัสนี้ตอนอัปโหลด
 */

const UP = { SHEET: 'อัปโหลดเว็บ', PENDING: 'รออนุมัติ', REJECTED: 'ไม่ผ่าน', DAY_CAP: 600, MAX_BYTES: 7 * 1024 * 1024 };
const UP_H = ['รหัส', 'อัปโหลดเมื่อ', 'ผู้ส่ง', 'สาขา', 'วันที่ที่เลือก', 'ประเภท', 'สถานะ', 'ผลการอ่าน/เหตุผล',
  'ไฟล์ID', 'ลิงก์รูป', 'SHA-256', 'AI อ่านเป็นสาขา', 'AI อ่านเป็นวันที่', 'ดำเนินการโดย', 'ดำเนินการเมื่อ', 'ข้อมูลนับมือ'];
const UPC = {}; UP_H.forEach((h, i) => UPC[h] = i);
const ST_PENDING = 'รออนุมัติ', ST_BUSY = 'กำลังอ่าน', ST_OK = 'อนุมัติแล้ว', ST_REJ = 'ไม่ผ่าน', ST_FAIL = 'อ่านไม่สำเร็จ';
const UP_TYPE_IMG = 'รูป', UP_TYPE_MAN = 'ยอดนับมือ';

/* ------------------------------ หน้าเว็บ ------------------------------ */

function appPage_(page) {
  const t = HtmlService.createTemplateFromFile('app');
  t.page = page === 'admin' ? 'admin' : 'upload';
  t.baseUrl = ScriptApp.getService().getUrl() || '';
  return t.evaluate()
    .setTitle(page === 'admin' ? 'อนุมัติรูป · ไทยสวัสดิ์เภสัช' : 'ส่งรูปรายงาน · ไทยสวัสดิ์เภสัช')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** สคริปต์หน้าแรก: ใส่รหัสแอดมิน → ขอลิงก์ไฟล์ Excel รายเดือนจากเซิร์ฟเวอร์ (ไม่ฝังลิงก์ไว้ในหน้าสาธารณะ) */
const HOME_JS_ = [
  "var $=function(i){return document.getElementById(i)};",
  "function esc(s){return String(s).replace(/[&<>\"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]})}",
  "function show(r){var h='';r.months.forEach(function(m){h+='<a class=\"c\" style=\"'+(m.current?'border-color:#0f7a5c;background:#e1f1ea':'')+'\" href=\"'+esc(m.url)+'\" target=\"_blank\" rel=\"noopener\"><b>'+esc(m.label)+(m.current?' (เดือนนี้)':'')+'</b><span>เปิดตารางสรุปยอดของเดือนนี้ · เลือกสาขาที่ช่อง B2</span></a>'});",
  "if(r.folder)h+='<a class=\"c\" href=\"'+esc(r.folder)+'\" target=\"_blank\" rel=\"noopener\"><b>โฟลเดอร์ รายงานรายเดือน</b><span>ไฟล์ทุกเดือนอยู่ที่นี่ (เปิดได้เมื่อบัญชี Google ได้รับสิทธิ์)</span></a>';",
  "if(!r.months.length)h='<span>ยังไม่มีไฟล์รายเดือน (จะถูกสร้างตอนมีรายงานเข้าเป็นครั้งแรก)</span>';$('xo').innerHTML=h}",
  "function go(code,quiet){$('xo').innerHTML='<span>กำลังโหลด…</span>';",
  "google.script.run.withSuccessHandler(function(r){try{localStorage.setItem('adCode',code)}catch(e){}show(r)})",
  ".withFailureHandler(function(e){$('xo').innerHTML=quiet?'':'<span style=\"color:#bf3b12\">'+esc(e.message||e)+'</span>'})",
  ".homeSheets(code)}",
  "$('xf').onsubmit=function(ev){ev.preventDefault();if($('xc').value)go($('xc').value.trim(),false)};",
  "try{var s=localStorage.getItem('adCode');if(s)go(s,true)}catch(e){}"
].join('\n');

/** ลิงก์ไฟล์รายเดือนทั้งหมด — เฉพาะแอดมิน (หน้าแรกเปิดสาธารณะ จึงไม่ฝังลิงก์ไว้ในหน้า) */
function homeSheets(code) {
  const who = dashAuth_(code);
  if (who.role !== 'แอดมิน') throw new Error('ต้องใช้รหัสแอดมิน');
  const props = PropertiesService.getScriptProperties().getProperties();
  const cur = 'MS_' + fmt_(new Date(), 'yyyy-MM');
  const months = Object.keys(props).filter(k => /^MS_\d{4}-\d{2}$/.test(k)).sort().reverse().map(k => ({
    label: monthLabel_(+k.slice(3, 7), +k.slice(8, 10)),
    url: 'https://docs.google.com/spreadsheets/d/' + props[k] + '/edit',
    current: k === cur,
  }));
  let folder = '';
  try { folder = monthFolder_().getUrl(); } catch (e) { /* ไม่มีสิทธิ์/ยังไม่มี */ }
  return { months: months, folder: folder };
}

/** หน้าแรก (เปิดลิงก์เว็บแอปเฉยๆ): รวมลิงก์ทุกหน้าพร้อมบอกว่าใครใช้หน้าไหน */
function homePage_() {
  const base = ScriptApp.getService().getUrl() || '';
  const card = (href, title, who, text) =>
    '<a class="c" href="' + base + href + '" target="_top"><b>' + title + '</b><span class="w">' + who + '</span><span>' + text + '</span></a>';
  const html = '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><base target="_top">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>' +
    'body{margin:0;background:#edf1ee;color:#0f1f1a;font:16px/1.5 "Anuphan","Noto Sans Thai",system-ui,sans-serif}' +
    'header{background:#0c3b31;color:#fff;padding:28px 20px 24px}header h1{margin:0;font-size:22px;max-width:560px;margin:0 auto}' +
    'header p{margin:6px auto 0;max-width:560px;color:#8ee3bd}' +
    'main{max-width:560px;margin:0 auto;padding:16px 16px 40px;display:grid;gap:12px}' +
    '.c{display:grid;gap:4px;background:#fff;border:1px solid #dce3df;border-radius:14px;padding:16px;text-decoration:none;color:inherit;min-height:44px}' +
    '.c:hover{border-color:#0f7a5c}.c:focus-visible{outline:2px solid #0f7a5c;outline-offset:2px}' +
    '.c b{font-size:18px;color:#0c3b31}.c .w{font-size:13px;color:#0f7a5c;font-weight:600}.c span{color:#5b6a63}.c .w{color:#0f7a5c}' +
    'h2{font-size:15px;margin:14px 0 0;color:#5b6a63}ol{margin:0;padding-left:20px;color:#5b6a63}' +
    '</style><title>ไทยสวัสดิ์เภสัช · ระบบบิลรายวัน</title></head><body>' +
    '<header><h1>ไทยสวัสดิ์เภสัช · ระบบบิลรายวัน</h1><p>เลือกหน้าที่ต้องการใช้</p></header><main>' +
    card('?p=upload', 'ส่งรูปรายงาน', 'พนักงานสาขา · ทุกวันหลังปิดร้าน', 'ถ่ายรูปรายงาน 3 แบบ (ใบส่งของ, ขายปลีก, บัตร/โอน) แล้วกรอกยอดนับมือ') +
    card('?p=admin', 'อนุมัติรูป', 'แอดมิน · ต้องใช้รหัสแอดมิน', 'ตรวจรูปที่พนักงานส่ง แล้วกดอนุมัติ ระบบจะให้ AI อ่านและลงชีตให้เอง') +
    card('?p=dash', 'แดชบอร์ดยอดขาย', 'แอดมิน/พนักงาน · ใช้รหัสของตัวเอง', 'ดูยอดขายรายวัน/เดือน/ปี เทียบเดือนก่อนและปีก่อน แยกสาขา ลูกค้า ค้างรับ') +
    '<section class="c" id="xl"><b>ตารางสรุปยอด (Excel / Google Sheets)</b><span class="w">แอดมิน · ใส่รหัสแอดมินเพื่อดูลิงก์</span>' +
    '<form id="xf" style="display:flex;gap:8px;margin-top:6px"><input id="xc" type="password" autocomplete="off" placeholder="รหัสแอดมิน" aria-label="รหัสแอดมิน" style="flex:1;min-height:44px;padding:0 12px;border:1px solid #dce3df;border-radius:10px;font:inherit">' +
    '<button style="min-height:44px;padding:0 18px;border:0;border-radius:10px;background:#0c3b31;color:#fff;font:inherit;font-weight:600;cursor:pointer">ดูลิงก์</button></form>' +
    '<div id="xo" style="display:grid;gap:8px;margin-top:8px"></div></section>' +
    '<h2>ลำดับการใช้งาน</h2><ol><li>พนักงานส่งรูปที่หน้า "ส่งรูปรายงาน"</li><li>แอดมินกด "อนุมัติ" ที่หน้า "อนุมัติรูป"</li><li>ดูผลที่ "แดชบอร์ด" หรือในไฟล์ Google Sheets รายเดือน (โฟลเดอร์ "รายงานรายเดือน" ใน Drive)</li></ol>' +
    '</main><script>' + HOME_JS_ + '</script></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('ไทยสวัสดิ์เภสัช · ระบบบิลรายวัน')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ------------------------------ ตัวช่วย ------------------------------ */

function upSheet_() {
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID'));
  let sh = ss.getSheetByName(UP.SHEET);
  if (!sh) {
    sh = ensureSheet_(ss, UP.SHEET, UP_H);
    // เก็บรหัส/วันที่/แฮชเป็นข้อความ กัน Sheets แปลงเป็นตัวเลขหรือวันที่เอง
    ['รหัส', 'วันที่ที่เลือก', 'ไฟล์ID', 'SHA-256', 'AI อ่านเป็นวันที่'].forEach(h => sh.getRange(2, UPC[h] + 1, 4999, 1).setNumberFormat('@'));
  }
  return sh;
}
function upToday_() { return fmt_(new Date(), 'yyyy-MM-dd'); }
function upId_() { return 'U' + fmt_(new Date(), 'yyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 900 + 100); }
function upClean_(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>\\\/:*?"|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 60); }
function upPin_() { try { return String((settings_() || {}).UPLOAD_PIN || ''); } catch (e) { return ''; } }
function upDateOk_(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return false;
  const t = Date.parse(iso + 'T00:00:00+07:00'), now = Date.now();
  return !isNaN(t) && t <= now + 864e5 && t >= now - 62 * 864e5;
}
function upFolder_(parts) {
  let f = DriveApp.getFolderById(prop_('FOLDER_ID'));
  parts.forEach(p => {
    const it = f.getFoldersByName(p);
    f = it.hasNext() ? it.next() : f.createFolder(p);
  });
  return f;
}
function upRowObj_(r) { const o = {}; UP_H.forEach((h, i) => o[h] = r[i]); return o; }
function upFind_(sh, id) {
  if (sh.getLastRow() < 2) return null;
  const c = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  if (!c) return null;
  const row = c.getRow();
  return { row: row, rec: upRowObj_(sh.getRange(row, 1, 1, UP_H.length).getValues()[0]) };
}
function upSet_(sh, row, fields) {
  Object.keys(fields).forEach(h => sh.getRange(row, UPC[h] + 1).setValue(fields[h]));
}
function upDayCount_() {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const k = 'UPCNT_' + fmt_(new Date(), 'yyyyMMdd');
    const n = (parseInt(prop_(k), 10) || 0) + 1;
    if (n > UP.DAY_CAP) return false;
    PropertiesService.getScriptProperties().setProperty(k, String(n));
    return true;
  } finally { lock.releaseLock(); }
}
function upMonth_(iso) { return String(iso).slice(0, 7); }

/* ------------------------------ ฝั่งพนักงาน (เปิดสาธารณะ) ------------------------------ */

function upInit() {
  return { branches: branches_(), today: upToday_(), pin: !!upPin_(),
    manual: MAN_FIELDS.map(x => ({ f: x.f, label: x.col, hint: x.f === 'coupon' ? 'จำนวนใบ' : 'บาท' })) };
}

function upCheck_(p) {
  const name = upClean_(p && p.name, 40);
  if (!name) throw new Error('กรุณาใส่ชื่อผู้ส่ง');
  const branch = String((p && p.branch) || '');
  if (branches_().indexOf(branch) < 0) throw new Error('กรุณาเลือกสาขา');
  if (!upDateOk_(p && p.date)) throw new Error('วันที่ไม่ถูกต้อง (ย้อนหลังได้ไม่เกิน 2 เดือน)');
  const pin = upPin_();
  if (pin && String((p && p.pin) || '') !== pin) { Utilities.sleep(1500); throw new Error('รหัสอัปโหลดไม่ถูกต้อง'); }
  return { name: name, branch: branch, date: p.date };
}

/** รับ 1 รูป (base64) → เก็บ Drive + ลงทะเบียนในชีต สถานะ "รออนุมัติ" */
function upSend(p) {
  const c = upCheck_(p);
  const mime = String(p.mime || 'image/jpeg');
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error('รองรับเฉพาะรูป JPG/PNG');
  const bytes = Utilities.base64Decode(String(p.b64 || ''));
  if (!bytes.length) throw new Error('ไม่พบข้อมูลรูป');
  if (bytes.length > UP.MAX_BYTES) throw new Error('รูปใหญ่เกินไป');
  const ext = /png/.test(mime) ? 'png' : 'jpg';
  const blob = Utilities.newBlob(bytes, mime, 'x.' + ext);
  const hash = imgHash_(blob);

  const seen = findHash_(hash);
  if (seen) return { dup: true, message: 'รูปนี้เคยส่งและบันทึกแล้วเมื่อ ' + seen.when + ' (' + seen.result + ')' };
  const sh = upSheet_();
  if (sh.getLastRow() > 1) {
    const cell = sh.getRange(2, UPC['SHA-256'] + 1, sh.getLastRow() - 1, 1).createTextFinder(hash).matchEntireCell(true).findNext();
    if (cell) {
      const old = upRowObj_(sh.getRange(cell.getRow(), 1, 1, UP_H.length).getValues()[0]);
      if (old['สถานะ'] !== ST_REJ) return { dup: true, message: 'รูปนี้เพิ่งส่งไปแล้ว (' + old['สถานะ'] + ') ไม่ต้องส่งซ้ำ' };
    }
  }
  if (!upDayCount_()) throw new Error('วันนี้รับรูปเต็มโควตาแล้ว กรุณาแจ้งแอดมิน');

  const id = upId_();
  const folder = upFolder_([UP.PENDING, c.branch, c.date]);
  const file = folder.createFile(blob.setName(fmt_(new Date(), 'HHmmss') + '_' + c.name + '_' + id + '.' + ext));
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    sh.appendRow([id, new Date(), c.name, c.branch, c.date, UP_TYPE_IMG, ST_PENDING, '', file.getId(), file.getUrl(), hash, '', '', '', '', '']);
  } finally { lock.releaseLock(); }
  return { id: id, status: ST_PENDING };
}

/** ยอดนับมือ (ไม่มีรูป) → รออนุมัติเหมือนกัน */
function upSendManual(p) {
  const c = upCheck_(p);
  const vals = {};
  MAN_FIELDS.forEach(x => {
    const v = p.vals && p.vals[x.f];
    if (v === '' || v == null) return;
    const n = Number(v);
    if (isNaN(n) || n < 0 || n > 1e8) throw new Error('ตัวเลข "' + x.col + '" ไม่ถูกต้อง');
    vals[x.f] = n;
  });
  if (!Object.keys(vals).length) throw new Error('กรอกอย่างน้อย 1 ช่อง (ไม่มียอดให้ใส่ 0)');
  if (!upDayCount_()) throw new Error('วันนี้รับข้อมูลเต็มโควตาแล้ว กรุณาแจ้งแอดมิน');
  const id = upId_();
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    upSheet_().appendRow([id, new Date(), c.name, c.branch, c.date, UP_TYPE_MAN, ST_PENDING, '', '', '', '', '', '', '', '', JSON.stringify(vals)]);
  } finally { lock.releaseLock(); }
  return { id: id, status: ST_PENDING };
}

/** พนักงานดูสถานะของรายการที่ตัวเองส่ง (รู้แค่รหัสรายการ) */
function upStatus(ids) {
  ids = (ids || []).map(String).filter(s => /^U\d{6}-\d{6}-\d{3}$/.test(s)).slice(0, 120);
  if (!ids.length) return [];
  const sh = upSheet_();
  if (sh.getLastRow() < 2) return [];
  const want = {}; ids.forEach(i => want[i] = 1);
  const out = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, UP_H.length).getValues().forEach(r => {
    const id = String(r[0]);
    if (!want[id]) return;
    const st = r[UPC['สถานะ']];
    out.push({ id: id, status: st === ST_BUSY ? ST_PENDING : st,
      reason: st === ST_REJ ? String(r[UPC['ผลการอ่าน/เหตุผล']] || '') : '' });
  });
  return out;
}

/* ------------------------------ ฝั่งแอดมิน ------------------------------ */

function adAuth_(code) {
  const who = dashAuth_(code);
  if (who.role !== 'แอดมิน') throw new Error('หน้านี้สำหรับแอดมินเท่านั้น');
  return who;
}

function adLogin(code) {
  adAuth_(code);
  return { branches: branches_(), today: upToday_(), dashUrl: (ScriptApp.getService().getUrl() || '') + '?p=dash',
    manual: MAN_FIELDS.map(x => ({ f: x.f, label: x.col })) };
}

function adItem_(o) {
  let vals = null;
  if (o['ประเภท'] === UP_TYPE_MAN) { try { vals = JSON.parse(o['ข้อมูลนับมือ'] || '{}'); } catch (e) { vals = {}; } }
  return {
    id: o['รหัส'], at: o['อัปโหลดเมื่อ'] instanceof Date ? fmt_(o['อัปโหลดเมื่อ'], 'yyyy-MM-dd HH:mm') : String(o['อัปโหลดเมื่อ']),
    name: o['ผู้ส่ง'], branch: o['สาขา'], date: dkey_(o['วันที่ที่เลือก']) || String(o['วันที่ที่เลือก']),
    type: o['ประเภท'], status: o['สถานะ'], result: String(o['ผลการอ่าน/เหตุผล'] || '').slice(0, 1500),
    readBranch: o['AI อ่านเป็นสาขา'] || '', readDate: o['AI อ่านเป็นวันที่'] ? (dkey_(o['AI อ่านเป็นวันที่']) || String(o['AI อ่านเป็นวันที่'])) : '',
    by: o['ดำเนินการโดย'] || '', vals: vals, url: o['ลิงก์รูป'] || '',
  };
}

/** รายการรออนุมัติ + ประวัติล่าสุด */
function adList(code) {
  adAuth_(code);
  const sh = upSheet_();
  const pend = [], hist = [];
  if (sh.getLastRow() > 1) {
    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, UP_H.length).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      const o = upRowObj_(rows[i]);
      const st = o['สถานะ'];
      if (st === ST_PENDING || st === ST_FAIL || st === ST_BUSY) pend.push(adItem_(o));
      else if (hist.length < 80) hist.push(adItem_(o));
    }
  }
  pend.reverse();   // เก่าสุดก่อน
  return { pending: pend, history: hist, generated: fmt_(new Date(), 'yyyy-MM-dd HH:mm:ss') };
}

/** รูปเต็มสำหรับดู (ส่งเป็น data URL เพราะไฟล์ใน Drive เป็นส่วนตัว) */
function adImage(code, id) {
  adAuth_(code);
  const f = upFind_(upSheet_(), String(id));
  if (!f || !f.rec['ไฟล์ID']) throw new Error('ไม่พบรูป');
  const blob = DriveApp.getFileById(f.rec['ไฟล์ID']).getBlob();
  return 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

/** แก้สาขา/วันที่ก่อนอนุมัติ (ย้ายไฟล์ไปโฟลเดอร์ใหม่ให้ด้วย) */
function adEdit(code, id, branch, date) {
  const who = adAuth_(code);
  if (branches_().indexOf(branch) < 0) throw new Error('สาขาไม่ถูกต้อง');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('วันที่ไม่ถูกต้อง');
  const sh = upSheet_();
  const f = upFind_(sh, String(id));
  if (!f) throw new Error('ไม่พบรายการ');
  if ([ST_PENDING, ST_FAIL].indexOf(f.rec['สถานะ']) < 0) throw new Error('รายการนี้ดำเนินการไปแล้ว');
  if (f.rec['ไฟล์ID']) {
    try { DriveApp.getFileById(f.rec['ไฟล์ID']).moveTo(upFolder_([UP.PENDING, branch, date])); } catch (e) { logError_(e, 'adEdit move'); }
  }
  upSet_(sh, f.row, { 'สาขา': branch, 'วันที่ที่เลือก': date });
  return true;
}

function adReject(code, id, reason) {
  const who = adAuth_(code);
  const sh = upSheet_();
  const f = upFind_(sh, String(id));
  if (!f) throw new Error('ไม่พบรายการ');
  if ([ST_PENDING, ST_FAIL].indexOf(f.rec['สถานะ']) < 0) throw new Error('รายการนี้ดำเนินการไปแล้ว');
  const why = upClean_(reason, 200) || 'ไม่ผ่าน';
  if (f.rec['ไฟล์ID']) {
    try {
      DriveApp.getFileById(f.rec['ไฟล์ID']).moveTo(upFolder_([UP.REJECTED, f.rec['สาขา'], dkey_(f.rec['วันที่ที่เลือก']) || String(f.rec['วันที่ที่เลือก'])]));
    } catch (e) { logError_(e, 'adReject move'); }
  }
  upSet_(sh, f.row, { 'สถานะ': ST_REJ, 'ผลการอ่าน/เหตุผล': why, 'ดำเนินการโดย': 'แอดมิน', 'ดำเนินการเมื่อ': new Date() });
  return true;
}

/**
 * อนุมัติ 1 รายการ: ให้ Gemini อ่านรูป → บันทึกลงชีต (ใช้ฟังก์ชันเดียวกับบอท LINE)
 * คืน { ok, message, warns[], day }  — ใช้เวลา ~10-40 วินาที ต่อรูป
 */
function adApprove(code, id) {
  const who = adAuth_(code);
  const sh = upSheet_();
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let f;
  try {
    f = upFind_(sh, String(id));
    if (!f) throw new Error('ไม่พบรายการ');
    if ([ST_PENDING, ST_FAIL].indexOf(f.rec['สถานะ']) < 0) throw new Error('รายการนี้ดำเนินการไปแล้ว (' + f.rec['สถานะ'] + ')');
    upSet_(sh, f.row, { 'สถานะ': ST_BUSY });
  } finally { lock.releaseLock(); }

  const rec = f.rec, sid = 'WEB-' + rec['รหัส'];
  const fail = (msg) => { upSet_(sh, f.row, { 'สถานะ': ST_FAIL, 'ผลการอ่าน/เหตุผล': String(msg).slice(0, 400) }); return { ok: false, message: msg, warns: [], day: '' }; };
  try {
    return rec['ประเภท'] === UP_TYPE_MAN ? adApproveManual_(sh, f, who) : adApproveImage_(sh, f, who, sid, fail);
  } catch (x) {
    logError_(x, 'adApprove ' + id);
    return fail('ผิดพลาด: ' + String(x.message || x).slice(0, 300));
  }
}

function adApproveManual_(sh, f, who) {
  const rec = f.rec;
  const iso = dkey_(rec['วันที่ที่เลือก']) || String(rec['วันที่ที่เลือก']);
  let vals = {}; try { vals = JSON.parse(rec['ข้อมูลนับมือ'] || '{}'); } catch (e) { }
  const ss = monthSS_(+iso.slice(0, 4), +iso.slice(5, 7));
  const row = saveManual_(ss, rec['สาขา'], iso, vals, rec['ผู้ส่ง'] + ' (เว็บ)');
  addBranch_(rec['สาขา'], ss);
  const L = ['บันทึกยอดนับมือ ' + rec['สาขา'] + ' วันที่ ' + thaiDate_(iso)];
  MAN_FIELDS.forEach(x => { if (row[x.col] !== '' && row[x.col] != null) L.push(x.col + ': ' + (x.f === 'coupon' ? row[x.col] + ' ใบ' : baht_(row[x.col]))); });
  const msg = L.join(' · ');
  upSet_(sh, f.row, { 'สถานะ': ST_OK, 'ผลการอ่าน/เหตุผล': msg, 'AI อ่านเป็นสาขา': rec['สาขา'], 'AI อ่านเป็นวันที่': iso, 'ดำเนินการโดย': 'แอดมิน', 'ดำเนินการเมื่อ': new Date() });
  let day = ''; try { day = dayMessage_(ss, rec['สาขา'], iso); } catch (e) { }
  return { ok: true, message: msg, warns: [], day: day };
}

function adApproveImage_(sh, f, who, sid, fail) {
  const rec = f.rec;
  if (!rec['ไฟล์ID']) return fail('ไม่พบไฟล์รูป');
  const file = DriveApp.getFileById(rec['ไฟล์ID']);
  const blob = file.getBlob();
  const url = rec['ลิงก์รูป'] || file.getUrl();
  const selIso = dkey_(rec['วันที่ที่เลือก']) || String(rec['วันที่ที่เลือก']);
  const hash = rec['SHA-256'] || imgHash_(blob);
  const sentAt = rec['อัปโหลดเมื่อ'] instanceof Date ? rec['อัปโหลดเมื่อ'] : new Date();
  const warns = [];

  let doc = null, readErr = null;
  try { doc = readDoc_(blob); } catch (x) { readErr = x; logError_(x, 'adApprove readDoc'); }
  if (!doc) return fail('Gemini อ่านรูปไม่สำเร็จ: ' + String(readErr && readErr.message || readErr).slice(0, 200) + ' (กดอนุมัติใหม่ได้)');

  let status = ST_OK, summary, readBranch = '', readIso = '', day = '';
  if (KIND_LABEL[doc.doc_kind]) {
    const res = processReport_(doc, { fallbackBranch: rec['สาขา'] || UNKNOWN_BRANCH, session: sid, no: 1, sender: rec['ผู้ส่ง'] + ' (เว็บ)', url: url });
    readBranch = res.branch; readIso = res.iso;
    summary = reportPageMessage_(1, doc, res.out, res.branch);
    if (res.dateWarn) warns.push(String(res.dateWarn).replace(/^\s*⚠️\s*/, ''));
    if (doc.branch && rec['สาขา'] && res.branch !== rec['สาขา']) warns.push('รูปนี้พิมพ์ว่าเป็นของ ' + res.branch + ' แต่ผู้ส่งเลือก ' + rec['สาขา'] + ' (บันทึกตามที่พิมพ์ในรายงาน)');
    if (res.iso !== selIso) warns.push('วันที่ในรายงานคือ ' + thaiDate_(res.iso) + ' ไม่ตรงกับวันที่ที่ผู้ส่งเลือก (' + thaiDate_(selIso) + ') บันทึกตามรายงาน');
    try { saveHash_(hash, rec['ผู้ส่ง'], sid, 1, KIND_SHORT[doc.doc_kind] + ' ' + res.branch + ' ' + thaiDate_(res.iso), url); } catch (x) { logError_(x, 'adApprove hash'); }
    try {
      const msgs = finishReports_({ id: sid, touched: (function () { const t = {}; t[res.branch + '|' + res.iso] = 1; return t; })(), branch: '' });
      day = msgs.join('\n');
    } catch (x) { logError_(x, 'adApprove finish'); }
  } else {
    // บิลทั่วไป (ใบเสร็จรายจ่าย / ใบซื้อ)
    let bill = null;
    if (doc.doc_kind === 'other') bill = { is_bill: false, note: doc.note || '' };
    else bill = readBill_(blob);
    if (!bill || !bill.is_bill) return fail('ไม่ใช่รายงานหรือบิลที่อ่านได้ ' + ((bill && bill.note) || '') + ' (ถ้ารูปไม่ชัด ให้กด "ไม่ผ่าน" แล้วให้ถ่ายใหม่)');
    const chk = checkBill_(bill);
    const needCheck = !chk.ok || bill.confidence === 'low';
    const bsh = sheet_(MAIN.BILLS);
    let bst = needCheck ? 'ควรตรวจสอบ' : 'อ่านแล้ว';
    const dup = findDupBill_(bsh, bill);
    if (dup) { bst = 'อาจซ้ำ'; bill.note = ('ซ้ำกับ ' + dup + (bill.note ? ' · ' + bill.note : '')).slice(0, 300); warns.push('บิลนี้น่าจะซ้ำกับ ' + dup + ' (บันทึกเป็น "อาจซ้ำ" ไม่นับรวมยอด)'); }
    const meta = { sentAt: sentAt, session: sid, no: 1, sender: rec['ผู้ส่ง'] + ' (เว็บ)', userId: 'web' };
    bsh.appendRow(billRow_(bill, chk, meta, url, bst));
    const items = itemRows_(bill, chk, meta);
    if (items.length && !dup) {
      const ish = sheet_(MAIN.ITEMS);
      ish.getRange(ish.getLastRow() + 1, 1, items.length, ITEM_HEADERS.length).setValues([].concat(items));
    }
    readBranch = rec['สาขา']; readIso = selIso;
    summary = billMessage_(bill, chk, 1, needCheck);
    if (needCheck) warns.push('อ่านบิลได้แต่ควรตรวจสอบความถูกต้องในชีต bills');
    try { saveHash_(hash, rec['ผู้ส่ง'], sid, 1, dup ? 'บิลอาจซ้ำ' : 'บิล ' + (bill.seller_name || '') + ' ' + baht_(num_(bill.total)) + ' บาท', url); } catch (x) { logError_(x, 'adApprove hash'); }
  }

  // ย้ายรูปเข้าโฟลเดอร์ "ปี-เดือน/สาขา/วันที่" ตามข้อมูลที่อ่านได้จริง
  try {
    const iso = readIso || selIso, br = readBranch || rec['สาขา'];
    file.moveTo(upFolder_([upMonth_(iso), br, iso]));
  } catch (x) { logError_(x, 'adApprove move'); }

  upSet_(sh, f.row, { 'สถานะ': status, 'ผลการอ่าน/เหตุผล': (summary || '').slice(0, 1500), 'AI อ่านเป็นสาขา': readBranch, 'AI อ่านเป็นวันที่': readIso,
    'ดำเนินการโดย': 'แอดมิน', 'ดำเนินการเมื่อ': new Date() });
  return { ok: true, message: summary, warns: warns, day: day };
}
