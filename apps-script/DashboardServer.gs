/* =========================================================
 *  แดชบอร์ด (เปิดที่ลิงก์เว็บแอป + ?p=dash)
 *  - เข้าด้วยรหัสแอดมิน (เห็นทุกสาขา) หรือรหัสสาขา (เห็นเฉพาะสาขานั้น) จากไฟล์ ตั้งค่า.gs
 *  - อ่านอย่างเดียว ไม่สร้าง/แก้ไฟล์ใดๆ
 * ========================================================= */

const DASH_CACHE_SEC = 60;

function dashPage_() {
  return HtmlService.createHtmlOutputFromFile('dashboard')
    .setTitle('แดชบอร์ดยอดขาย · ไทยสวัสดิ์เภสัช')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** ตรวจรหัส → { role, branch } หรือ throw */
function dashAuth_(code) {
  const who = resolveCode_([String(code || '')]);
  if (!who) {
    Utilities.sleep(1500);   // กันการเดารหัสรัวๆ
    throw new Error('รหัสไม่ถูกต้อง');
  }
  return who;
}

/** เรียกจากหน้าเว็บตอนล็อกอิน */
function dashLogin(code) {
  const who = dashAuth_(code);
  const isAdmin = who.role === 'แอดมิน';
  return {
    role: who.role,
    branches: isAdmin ? branches_() : [who.branch],
    lockBranch: isAdmin ? '' : who.branch,
    today: Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd'),
  };
}

/** ym = 'yyyy-MM', branch = ชื่อสาขา หรือ '' = ทุกสาขา */
function dashData(code, ym, branch) {
  const who = dashAuth_(code);
  if (who.role !== 'แอดมิน') branch = who.branch;
  branch = branch || '';
  const m0 = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  const now = new Date();
  const y = m0 ? +m0[1] : +Utilities.formatDate(now, CFG.TZ, 'yyyy');
  const m = m0 ? +m0[2] : +Utilities.formatDate(now, CFG.TZ, 'MM');

  const ck = 'DASH|' + y + '-' + m + '|' + branch;
  const cache = CacheService.getScriptCache();
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);

  const shift = (k) => { const d = new Date(y, m - 1 + k, 1); return [d.getFullYear(), d.getMonth() + 1]; };
  const [py, pm] = shift(-1), [ly, lm] = shift(-12);
  const cur = dashMonth_(y, m, branch, true);
  const out = {
    ym: y + '-' + pad2_(m), branch: branch,
    cur: cur,
    prev: dashMonth_(py, pm, branch, false),
    yoy: dashMonth_(ly, lm, branch, false),
    expenses: dashExpenses_(y, m, branch),
    generated: Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd HH:mm:ss'),
  };
  try { cache.put(ck, JSON.stringify(out), DASH_CACHE_SEC); } catch (e) { /* ใหญ่เกิน cache ก็ข้ามไป */ }
  return out;
}

/** เปิดไฟล์รายเดือนเฉพาะที่มีอยู่แล้ว (ไม่สร้างใหม่) */
function dashOpenMonth_(y, m) {
  const id = prop_('MS_' + y + '-' + pad2_(m));
  if (!id) return null;
  try { return SpreadsheetApp.openById(id); } catch (e) { return null; }
}

function dashEmptyDay_() {
  return {
    retail: 0, pp: 0, retailCash: 0, retailCount: 0, cardCount: 0,
    ws: 0, wsPaid: 0, credit: 0, wsCount: 0,
    bbl: 0, gsb: 0, kshopWs: 0, otherTr: 0, cashWs: 0, unknownPaid: 0,
    expR: 0, expW: 0, drawer: 0, kshopReal: 0, hasManual: 0,
  };
}

/** สรุปรายวันของเดือน + (ถ้า detail) ลูกค้า, รายชั่วโมง, ค้างรับ, แยกสาขา */
function dashMonth_(y, m, branch, detail) {
  const res = { y: y, m: m, exists: false, days: {}, branches: {} };
  if (detail) { res.customers = []; res.cardCustomers = []; res.hours = []; res.ar = []; }
  const ss = dashOpenMonth_(y, m);
  if (!ss) return res;
  res.exists = true;

  const safeRead = (n, H) => { try { return ss.getSheetByName(n) ? readTable_(ss, n, H) : []; } catch (e) { return []; } };
  const okBranch = (b) => !branch || b === branch;
  const ws = safeRead(SH.WS, WS_H).filter(o => okBranch(o['สาขา']));
  const rt = safeRead(SH.RT, RT_H).filter(o => okBranch(o['สาขา']));
  const cd = safeRead(SH.CD, CD_H).filter(o => okBranch(o['สาขา']));
  const man = safeRead(SH.MANUAL, MAN_H).filter(o => okBranch(o['สาขา']));

  const day = (d) => { const k = dkey_(d); if (!k) return null; return res.days[k] || (res.days[k] = dashEmptyDay_()); };
  const br = (b) => res.branches[b] || (res.branches[b] = { revenue: 0, cash: 0, transfer: 0, credit: 0, bills: 0 });
  const r2 = (x) => Math.round(x * 100) / 100;

  rt.forEach(o => {
    const d = day(o['วันที่ขาย']); if (!d) return;
    const v = num_(o['หลังลด']) || num_(o['จำนวนเงิน']);
    d.retail += v; d.retailCount++;
    const b = br(o['สาขา'] || UNKNOWN_BRANCH); b.revenue += v; b.bills++;
  });
  cd.forEach(o => {
    const d = day(o['วันที่ขาย']); if (!d) return;
    const v = num_(o['รวมทั้งหมด']) || num_(o['จำนวนเงิน']);
    d.pp += v; d.cardCount++;
    br(o['สาขา'] || UNKNOWN_BRANCH).transfer += v;
  });
  ws.forEach(o => {
    const d = day(o['วันที่ขาย']); if (!d) return;
    const amt = num_(o['จำนวนเงิน']), paid = num_(o['จ่ายแล้ว']), cr = num_(o['ค้างรับ']);
    d.ws += amt; d.wsPaid += paid; d.credit += cr; d.wsCount++;
    const pay = String(o['วิธีชำระ'] || '');
    const b = br(o['สาขา'] || UNKNOWN_BRANCH);
    b.revenue += amt; b.credit += cr; b.bills++;
    if (paid > 0) {
      if (pay === 'โอน BBL') { d.bbl += paid; b.transfer += paid; }
      else if (pay === 'โอน ออมสิน') { d.gsb += paid; b.transfer += paid; }
      else if (pay === 'โอน K SHOP') { d.kshopWs += paid; b.transfer += paid; }
      else if (pay === 'โอน (ไม่ระบุธนาคาร)') { d.otherTr += paid; b.transfer += paid; }
      else if (pay === 'เงินสด') { d.cashWs += paid; b.cash += paid; }
      else d.unknownPaid += paid;
    }
  });
  man.forEach(o => {
    const d = day(o['วันที่']); if (!d) return;
    d.expR += num_(o['คชจ.ปลีก']); d.expW += num_(o['คชจ.ขายส่ง']);
    d.drawer += num_(o['เงินสดเก๊ะปลีก (รวม พนง.)']); d.kshopReal += num_(o['โอน K SHOP (จริง)']);
    d.hasManual = 1;
  });
  Object.keys(res.days).forEach(k => {
    const d = res.days[k];
    d.retailCash = Math.max(0, d.retail - d.pp);   // เงินสดปลีก (ประมาณ) = ยอดปลีก − โอน/บัตร
    Object.keys(d).forEach(f => d[f] = r2(d[f]));
  });
  // เงินสดรายสาขา = เงินสดขายส่ง + (ปลีก − โอนปลีก)
  const rtBy = {}, cdBy = {};
  rt.forEach(o => { const b = o['สาขา'] || UNKNOWN_BRANCH; rtBy[b] = (rtBy[b] || 0) + (num_(o['หลังลด']) || num_(o['จำนวนเงิน'])); });
  cd.forEach(o => { const b = o['สาขา'] || UNKNOWN_BRANCH; cdBy[b] = (cdBy[b] || 0) + (num_(o['รวมทั้งหมด']) || num_(o['จำนวนเงิน'])); });
  Object.keys(res.branches).forEach(k => {
    const b = res.branches[k];
    b.cash = r2(b.cash + Math.max(0, (rtBy[k] || 0) - (cdBy[k] || 0)));
    ['revenue', 'transfer', 'credit'].forEach(f => b[f] = r2(b[f]));
  });

  if (!detail) return res;

  // ลูกค้าขายส่ง
  const cust = {};
  ws.forEach(o => {
    const n = String(o['ชื่อลูกค้า'] || '').trim() || '(ไม่ระบุชื่อ)';
    const c = cust[n] || (cust[n] = { name: n, amount: 0, paid: 0, credit: 0, bills: 0, last: '' });
    c.amount += num_(o['จำนวนเงิน']); c.paid += num_(o['จ่ายแล้ว']); c.credit += num_(o['ค้างรับ']); c.bills++;
    const k = dkey_(o['วันที่ขาย']); if (k > c.last) c.last = k;
  });
  res.customers = Object.keys(cust).map(k => cust[k])
    .map(c => ({ name: c.name, amount: r2(c.amount), paid: r2(c.paid), credit: r2(c.credit), bills: c.bills, last: c.last }))
    .sort((a, b) => b.amount - a.amount).slice(0, 50);

  // ลูกค้าโอน/บัตร หน้าร้าน
  const cc = {};
  cd.forEach(o => {
    const n = String(o['ชื่อลูกค้า'] || '').trim() || '(ไม่ระบุชื่อ)';
    const c = cc[n] || (cc[n] = { name: n, amount: 0, bills: 0, type: String(o['ประเภทบัตร'] || '') });
    c.amount += num_(o['รวมทั้งหมด']) || num_(o['จำนวนเงิน']); c.bills++;
  });
  res.cardCustomers = Object.keys(cc).map(k => cc[k])
    .map(c => ({ name: c.name, amount: r2(c.amount), bills: c.bills, type: c.type }))
    .sort((a, b) => b.amount - a.amount).slice(0, 30);

  // ยอดปลีกรายชั่วโมง
  const hrs = []; for (let h = 0; h < 24; h++) hrs.push({ h: h, amount: 0, bills: 0 });
  rt.forEach(o => {
    const t = o['เวลา'];
    let h = -1;
    if (t instanceof Date) h = +Utilities.formatDate(t, CFG.TZ, 'H');
    else { const mm = String(t || '').match(/(\d{1,2})[:.]\d{2}/); if (mm) h = +mm[1]; }
    if (h < 0 || h > 23) return;
    hrs[h].amount += num_(o['หลังลด']) || num_(o['จำนวนเงิน']); hrs[h].bills++;
  });
  res.hours = hrs.map(x => ({ h: x.h, amount: r2(x.amount), bills: x.bills }));

  // ค้างรับ (ใบส่งของที่ยังไม่จ่าย)
  res.ar = ws.filter(o => num_(o['ค้างรับ']) > 0).map(o => ({
    iso: dkey_(o['วันที่ขาย']), branch: o['สาขา'], name: String(o['ชื่อลูกค้า'] || ''),
    doc: String(o['เลขที่ใบส่งของ'] || ''), amount: r2(num_(o['จำนวนเงิน'])), credit: r2(num_(o['ค้างรับ'])),
  })).sort((a, b) => (a.iso < b.iso ? -1 : 1)).slice(0, 200);

  return res;
}

/** ใบเสร็จรายจ่าย (ส่งผ่านปุ่มส่งบิล) ในไฟล์หลัก → แยกหมวด */
function dashExpenses_(y, m, branch) {
  const out = { total: 0, count: 0, byCat: [] };
  try {
    const sh = sheet_(MAIN.BILLS);
    if (!sh || sh.getLastRow() < 2) return out;
    const H = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const ix = (h) => H.indexOf(h);
    const iD = ix('วันที่บิล'), iT = ix('ซื้อ/ขาย'), iN = ix('ยอดสุทธิ'), iC = ix('หมวดบัญชี'), iU = ix('LINE userId'), iS = ix('สถานะ');
    if (iD < 0 || iN < 0) return out;
    let staffBr = {};
    if (branch) {
      const st = sheet_(MAIN.STAFF);
      if (st && st.getLastRow() > 1) st.getRange(2, 1, st.getLastRow() - 1, 3).getValues().forEach(r => staffBr[r[0]] = r[2]);
    }
    const pre = y + '-' + pad2_(m);
    const cat = {};
    sh.getRange(2, 1, sh.getLastRow() - 1, H.length).getValues().forEach(r => {
      const k = dkey_(r[iD]);
      if (!k || k.slice(0, 7) !== pre) return;
      if (iT >= 0 && String(r[iT]).indexOf('ซื้อ') < 0) return;      // เอาเฉพาะรายจ่าย
      if (iS >= 0 && String(r[iS]) === 'อาจซ้ำ') return;
      if (branch && iU >= 0 && staffBr[r[iU]] !== branch) return;
      const v = num_(r[iN]);
      const c = (iC >= 0 && String(r[iC])) || 'อื่นๆ';
      cat[c] = (cat[c] || 0) + v; out.total += v; out.count++;
    });
    out.total = Math.round(out.total * 100) / 100;
    out.byCat = Object.keys(cat).map(c => ({ cat: c, amount: Math.round(cat[c] * 100) / 100 })).sort((a, b) => b.amount - a.amount);
  } catch (e) { /* ไม่มีชีทก็คืนศูนย์ */ }
  return out;
}

/**
 * ยอดรวมรายเดือนสำหรับมุมมอง "รายปี": เดือน 1..(m-1) ของปีที่เลือกและปีก่อน
 * (เดือน m ใช้ข้อมูลรายวันจาก dashData อยู่แล้ว เพื่อเทียบถึงวันที่เดียวกัน)
 * คืน { cur: {'yyyy-MM': {...ผลรวมรายวัน}}, prev: {...} }
 */
function dashYear(code, ym, branch) {
  const who = dashAuth_(code);
  if (who.role !== 'แอดมิน') branch = who.branch;
  branch = branch || '';
  const m0 = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  const now = new Date();
  const y = m0 ? +m0[1] : +Utilities.formatDate(now, CFG.TZ, 'yyyy');
  const m = m0 ? +m0[2] : +Utilities.formatDate(now, CFG.TZ, 'MM');
  const ck = 'DASHY|' + y + '-' + m + '|' + branch;
  const cache = CacheService.getScriptCache();
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const sumMonth = (yy, mm) => {
    const mon = dashMonth_(yy, mm, branch, false), acc = dashEmptyDay_();
    Object.keys(mon.days || {}).forEach(k => Object.keys(acc).forEach(f => { acc[f] += Number(mon.days[k][f]) || 0; }));
    return acc;
  };
  const out = { cur: {}, prev: {} };
  for (let i = 1; i < m; i++) {
    out.cur[y + '-' + pad2_(i)] = sumMonth(y, i);
    out.prev[(y - 1) + '-' + pad2_(i)] = sumMonth(y - 1, i);
  }
  try { cache.put(ck, JSON.stringify(out), 300); } catch (e) { /* ข้าม */ }
  return out;
}
