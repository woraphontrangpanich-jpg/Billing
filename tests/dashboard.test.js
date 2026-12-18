const fs=require('fs'),vm=require('vm');
const props={'MS_2026-12':'cur','MS_2026-11':'prev','SHEET_ID':'main'};
const mkSheet=(H,rows)=>({getLastRow:()=>rows.length+1,getLastColumn:()=>H.length,
  getRange:(r,c,n,w)=>({getValues:()=>r===1?[H.slice(c-1,c-1+w)]:rows.slice(r-2,r-2+n).map(x=>{const a=new Array(w).fill('');x.slice(c-1,c-1+w).forEach((v,i)=>a[i]=v);return a;})})});
let files={}, opened=[];
const ctx={console,
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null})},
  SpreadsheetApp:{openById:id=>{opened.push(id);if(!files[id])throw new Error('nf');return files[id];}},
  CacheService:{getScriptCache:()=>({get:()=>null,put:()=>{}})},
  Utilities:{formatDate:(d,tz,f)=>{const s=new Date(d.getTime()+7*3600e3).toISOString();return f==='yyyy'?s.slice(0,4):f==='MM'?s.slice(5,7):f==='H'?String(+s.slice(11,13)):f==='yyyy-MM-dd'?s.slice(0,10):s.slice(0,10)+' '+s.slice(11,19);},sleep:()=>{}},
  HtmlService:{}, ContentService:{}};
vm.createContext(ctx);
vm.runInContext(require('./load')()+';this.T={dashData,dashLogin,dashYear,WS_H,RT_H,CD_H,MAN_H,TOT_H,IMG_H,SH,MAIN,BILL_HEADERS,STAFF_H};',ctx);
const T=ctx.T, ok=(c,m)=>console.log((c?'PASS ':'FAIL ')+m);
const row=(H,o)=>H.map(h=>o[h]!==undefined?o[h]:'');
const month=(ws,rt,cd,man)=>{const sh={};sh[T.SH.WS]=mkSheet(T.WS_H,ws.map(o=>row(T.WS_H,o)));sh[T.SH.RT]=mkSheet(T.RT_H,rt.map(o=>row(T.RT_H,o)));
  sh[T.SH.CD]=mkSheet(T.CD_H,cd.map(o=>row(T.CD_H,o)));sh[T.SH.MANUAL]=mkSheet(T.MAN_H,man.map(o=>row(T.MAN_H,o)));return {getSheetByName:n=>sh[n]||null};};
const B2='สาขา 2',B1='สาขา 1';
files.cur=month(
 [{'วันที่ขาย':'2026-12-09','สาขา':B2,'ชื่อลูกค้า':'คลินิก A','เลขที่ใบส่งของ':'N1','จำนวนเงิน':1000,'จ่ายแล้ว':1000,'ค้างรับ':0,'วิธีชำระ':'โอน BBL'},
  {'วันที่ขาย':'2026-12-09','สาขา':B2,'ชื่อลูกค้า':'คลินิก A','เลขที่ใบส่งของ':'N2','จำนวนเงิน':500,'จ่ายแล้ว':0,'ค้างรับ':500,'วิธีชำระ':'ไม่ระบุ'},
  {'วันที่ขาย':'2026-12-09','สาขา':B2,'ชื่อลูกค้า':'ร้าน B','เลขที่ใบส่งของ':'N3','จำนวนเงิน':300,'จ่ายแล้ว':300,'ค้างรับ':0,'วิธีชำระ':'เงินสด'},
  {'วันที่ขาย':'2026-12-10','สาขา':B1,'ชื่อลูกค้า':'ร้าน C','เลขที่ใบส่งของ':'X1','จำนวนเงิน':700,'จ่ายแล้ว':700,'ค้างรับ':0,'วิธีชำระ':'โอน ออมสิน'}],
 [{'วันที่ขาย':'2026-12-09','สาขา':B2,'เลขที่บิล':'R1','เวลา':'09:15','จำนวนเงิน':2100,'หลังลด':2000},
  {'วันที่ขาย':'2026-12-09','สาขา':B2,'เลขที่บิล':'R2','เวลา':'14:40','จำนวนเงิน':1000,'หลังลด':1000}],
 [{'วันที่ขาย':'2026-12-09','สาขา':B2,'เลขที่บิล':'R2','จำนวนเงิน':1000,'ชื่อลูกค้า':'สมหญิง','ประเภทบัตร':'พร้อมเพย์','รวมทั้งหมด':1000}],
 [{'วันที่':'2026-12-09','สาขา':B2,'คชจ.ปลีก':120,'คชจ.ขายส่ง':30,'เงินสดเก๊ะปลีก (รวม พนง.)':1880}]);
files.prev=month([],[{'วันที่ขาย':'2026-11-09','สาขา':B2,'เลขที่บิล':'Q1','เวลา':'10:00','หลังลด':1500}],[],[]);
const bills=[row(T.BILL_HEADERS,{'วันที่บิล':'2026-12-05','ซื้อ/ขาย':'ซื้อ','ยอดสุทธิ':450,'หมวดบัญชี':'ค่าขนส่ง','LINE userId':'U2'}),
  row(T.BILL_HEADERS,{'วันที่บิล':'2026-12-06','ซื้อ/ขาย':'ซื้อ','ยอดสุทธิ':99,'หมวดบัญชี':'ค่าขนส่ง','LINE userId':'U2','สถานะ':'อาจซ้ำ'}),
  row(T.BILL_HEADERS,{'วันที่บิล':'2026-11-05','ซื้อ/ขาย':'ซื้อ','ยอดสุทธิ':800,'LINE userId':'U2'})];
const staff=[['U2','x',B2],['U1','y',B1]];
files.main={getSheetByName:n=>n===T.MAIN.BILLS?mkSheet(T.BILL_HEADERS,bills):n===T.MAIN.STAFF?mkSheet(T.STAFF_H,staff):null};

let err=''; try{T.dashLogin('WRONG');}catch(e){err=e.message;} ok(err==='รหัสไม่ถูกต้อง','wrong code rejected');
const adm=T.dashLogin('admin-change-me'); ok(adm.role==='แอดมิน'&&adm.lockBranch==='','admin login (case-insensitive)');
const st=T.dashLogin('222222'); ok(st.lockBranch===B2&&st.branches.length===1,'branch code locked to สาขา 2');

opened=[];
const all=T.dashData('ADMIN-CHANGE-ME','2026-12','');
ok(!opened.some(i=>i==='yoy')&&all.yoy.exists===false,'missing yoy month -> exists false, no create');
const d9=all.cur.days['2026-12-09'];
ok(d9.retail===3000&&d9.pp===1000&&d9.retailCash===2000,'retail/pp/retailCash '+JSON.stringify([d9.retail,d9.pp,d9.retailCash]));
ok(d9.ws===1800&&d9.credit===500&&d9.bbl===1000&&d9.cashWs===300,'wholesale split');
ok(d9.expR===120&&d9.expW===30&&d9.hasManual===1,'manual expenses');
ok(all.cur.days['2026-12-10'].gsb===700,'สาขา 1 included in ทุกสาขา');
ok(all.cur.branches[B2].revenue===4800&&all.cur.branches[B2].cash===2300&&all.cur.branches[B2].transfer===2000,'branch totals '+JSON.stringify(all.cur.branches[B2]));
ok(all.cur.customers[0].name==='คลินิก A'&&all.cur.customers[0].amount===1500&&all.cur.customers[0].credit===500,'top customer');
ok(all.cur.ar.length===1&&all.cur.ar[0].doc==='N2','AR list');
ok(all.cur.hours[9].amount===2000&&all.cur.hours[14].amount===1000,'hourly');
ok(all.cur.cardCustomers[0].name==='สมหญิง','card customers');
ok(all.prev.days['2026-11-09'].retail===1500,'prev month');
ok(all.expenses.total===450&&all.expenses.count===1,'expense bills (skip dup, other month) '+JSON.stringify(all.expenses));
const b1=T.dashData('ADMIN-CHANGE-ME','2026-12',B1);
ok(!b1.cur.days['2026-12-09']&&b1.cur.days['2026-12-10'].gsb===700&&b1.expenses.total===0,'filter สาขา 1');
const forced=T.dashData('222222','2026-12',B1);
ok(forced.branch===B2&&forced.cur.days['2026-12-09'],'staff cannot view other branch');
const empty=T.dashData('ADMIN-CHANGE-ME','2025-01','');
ok(!empty.cur.exists&&Object.keys(empty.cur.days).length===0&&empty.cur.hours.length===0,'empty month zeros');
ok(JSON.stringify(all).length<90000,'payload size '+JSON.stringify(all).length);
const yr=T.dashYear('ADMIN-CHANGE-ME','2026-12','');
ok(Object.keys(yr.cur).length===11&&Object.keys(yr.prev).length===11,'dashYear month keys '+Object.keys(yr.cur).length);
ok(yr.cur['2026-11'].retail===1500&&yr.cur['2026-01'].retail===0,'dashYear sums prev month '+yr.cur['2026-11'].retail);
const yrb=T.dashYear('222222','2026-12',B1);
ok(yrb.cur['2026-11'].retail===1500,'dashYear staff forced to own branch');
