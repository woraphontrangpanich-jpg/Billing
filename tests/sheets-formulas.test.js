const fs=require('fs');
let src=require('./load')();
function mkSheet(name){const d=[];const fm={};const s={name,d,fm,
 getName(){return name},getLastRow(){return d.length},getLastColumn(){return d[0]?d[0].length:0},getMaxRows(){return 1000},getMaxColumns(){return 26},
 hideColumns(){},hideSheet(){},showSheet(){},setRowHeight(){},setColumnWidth(){},setColumnWidths(){},setFrozenRows(){},setFrozenColumns(){},clear(){d.length=0},setName(n){ if(s.ss){delete s.ss.sheets[name]; s.ss.order[s.ss.order.indexOf(name)]=n; s.ss.sheets[n]=s;} name=n;},
 appendRow(r){d.push(r.slice())},
 getRange(a,b,c,e){const self=s; const chain={setNumberFormat(){return chain},setBackground(){return chain},setFontWeight(){return chain},setFontSize(){return chain},setFontColor(){return chain},setHorizontalAlignment(){return chain},setVerticalAlignment(){return chain},setWrap(){return chain},merge(){return chain},setBorder(){return chain},setDataValidation(){return chain},getValue(){return ''},setValue(v){return chain},
   setFormula(f){fm[typeof a==='string'?a:a+','+b]=f;return chain}, setFormulas(v){v.forEach((row,i)=>row.forEach((f,j)=>{if(f)fm[(a+i)+','+(b+j)]=f}));return chain}};
  if(typeof a==='string') return chain;
  const r0=a-1,c0=b-1,nr=c||1,nc=e||1; return Object.assign(chain,{
  getValues(){const o=[];for(let i=0;i<nr;i++){o.push([]);for(let j=0;j<nc;j++)o[i].push(d[r0+i]&&d[r0+i][c0+j]!==undefined?d[r0+i][c0+j]:'')}return o},
  setValues(v){v.forEach((row,i)=>{d[r0+i]=d[r0+i]||[];row.forEach((x,j)=>d[r0+i][c0+j]=x)});return chain}})}};return s}
function mkSS(){const sheets={};const order=[];const ss={sheets,order,
 getSheetByName(n){return sheets[n]||null},insertSheet(n){sheets[n]=mkSheet(n);sheets[n].ss=ss;order.push(n);return sheets[n]},getSheets(){return order.map(n=>sheets[n])},
 setActiveSheet(){},moveActiveSheet(){},deleteSheet(sh){delete sheets[sh.getName()]; order.splice(order.indexOf(sh.getName()),1)},getUrl(){return 'url'},getId(){return 'id1'},setSpreadsheetTimeZone(){}};return ss}
const props={FOLDER_ID:'f',BRANCHES:'["สาขา 2"]'};
const MSS=mkSS(); MSS.insertSheet('Sheet1');
const MAINSS=mkSS(); ['พนักงาน','ไฟล์รายเดือน','bills','items','errors'].forEach(n=>MAINSS.insertSheet(n));
const ctx={
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v,getProperties:()=>props,deleteProperty:k=>delete props[k]})},
 SpreadsheetApp:{create:()=>MSS,openById:(id)=>id==='main'?MAINSS:MSS,newDataValidation:()=>({requireValueInList(){return this},requireNumberBetween(){return this},requireNumberGreaterThan(){return this},setHelpText(){return this},setAllowInvalid(){return this},build(){return{}}}),BorderStyle:{SOLID:1}},
 DriveApp:{getFileById:()=>({moveTo(){}}),getFolderById:()=>({getFoldersByName:()=>({hasNext:()=>false}),createFolder:()=>({})})},
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
 CacheService:{getScriptCache:()=>({get:()=>null,put(){},remove(){}})},
 Utilities:{formatDate:(d,tz,f)=>{const t=new Date(d.getTime()+7*3600e3).toISOString();return f==='yyyy'?t.slice(0,4):f==='M'?String(+t.slice(5,7)):f==='yyyy-MM-dd'?t.slice(0,10):t}},
 Logger:{log:console.log},console
};
props.SHEET_ID='main';
const M=new Function(...Object.keys(ctx),src+';return {parseManual_,monthSS_,processReport_,saveManual_,dayMessage_,dayTotals_,SH};')(...Object.values(ctx));
console.log(JSON.stringify(M.parseManual_('เก๊ะ 16,221 kshop 17240 คชจปลีก 0 คชจส่ง 0 คูปอง 2')));
console.log(JSON.stringify(M.parseManual_('K SHOP=17240 เงินสด 16221 วันที่ 9/12')));
console.log(JSON.stringify(M.parseManual_('สวัสดีครับ')));
const ss=M.monthSS_(2026,12);
// formula sanity
const bal=f=>{let n=0,q=false;for(const ch of f){if(ch=='"')q=!q;else if(!q){if(ch=='(')n++;if(ch==')')n--; if(n<0)return false}}return n===0&&!q};
let bad=0,cnt=0;Object.values(MSS.sheets).forEach(sh=>Object.entries(sh.fm).forEach(([k,f])=>{cnt++; if(!bal(f)){bad++;console.log('UNBAL',sh.name,k,f.slice(0,200))}}));
console.log('formulas',cnt,'unbalanced',bad);
console.log('CASH A4:',MSS.sheets['เงินสด'].fm['A4'].slice(0,400));
console.log('SUM B14:',MSS.sheets['สรุปยอด'].fm['14,2']); console.log('SUM D14:',MSS.sheets['สรุปยอด'].fm['14,4']);
// save data
const W=[["ลูกค้าทดสอบ ก","N261200964",716.98,716.98,0,"โอน BBL"],["ลูกค้าทดสอบ ข","N261201245",120,120,null,"เงินสด"],["X","N1",1000,null,1000,"ไม่ระบุ"]];
M.processReport_({doc_kind:'wholesale_delivery_report',report_date:'2026-12-09',branch:'สาขา 2ร้านทดสอบ',page_no:1,page_total:2,wholesale_rows:W.map((r,i)=>({line_no:i+1,customer:r[0],doc_no:r[1],sale_date:'2026-12-09',amount:r[2],paid:r[3],outstanding:r[4],pay_method:r[5]})),totals:null},{session:'T',no:1,sender:'x',url:'u'});
M.processReport_({doc_kind:'retail_tax_invoice_report',report_date:'2026-12-09',retail_rows:[{bill_no:'0693242',sale_date:'2026-12-09',after_discount:220,amount:220,pre_vat:205.61,vat:14.39},{bill_no:'0693244',sale_date:'2026-12-09',after_discount:50,amount:50,pre_vat:46.73,vat:3.27}],totals:{after_discount:270}},{fallbackBranch:'สาขา 2',session:'T',no:2});
M.processReport_({doc_kind:'retail_card_report',report_date:'2026-12-09',card_rows:[{bill_no:'0693242',sale_date:'2026-12-09',amount:220,total:220}]},{fallbackBranch:'สาขา 2',session:'T',no:3});
M.processReport_({doc_kind:'wholesale_delivery_report',report_date:'2026-12-09',branch:'สาขา 2',wholesale_rows:[{doc_no:'N9',sale_date:'2026-12-09',amount:5,paid:0,outstanding:5,pay_method:'ไม่ระบุ'}]},{session:'T',no:4,url:'u2'});
M.saveManual_(ss,'สาขา 2','2026-12-09',{kshop:220,drawer:49,expR:0},'me');
M.saveManual_(ss,'สาขา 2','2026-12-09',{expW:0,coupon:1},'me');
console.log(M.dayMessage_(ss,'สาขา 2','2026-12-09'));
console.log('MANUAL rows',JSON.stringify(MSS.sheets['ยอดนับมือ'].d));
['บิลขายปลีก','ใบส่งของขายส่ง','ค้างรับ'].forEach(n=>console.log(n, JSON.stringify(MSS.sheets[n].fm).slice(0,700)));

// ---- ตรวจผลแบบอัตโนมัติ ----
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
ok(cnt>500&&bad===0,'formulas in monthly file are balanced ('+cnt+')');
ok(M.parseManual_('เก๊ะ 16,221 kshop 17240 คชจปลีก 0 คชจส่ง 0 คูปอง 2').vals.drawer===16221,'parse manual counts (LINE text)');
ok(M.parseManual_('สวัสดีครับ')===null,'non-count text ignored');
const dm=M.dayMessage_(ss,'สาขา 2','2026-12-09');
ok(/ขายปลีก 270\.00 ✓/.test(dm),'retail total matches printed total');
ok(/ขายส่ง 1,841\.98/.test(dm)&&/BBL 716\.98/.test(dm)&&/สด 120\.00/.test(dm),'wholesale split by pay method');
ok(/ขาด\/เกิน ส่ง 0\.00 ✓/.test(dm),'wholesale reconciliation = 0');
ok(/ขาด 1\.00/.test(dm),'retail shortage detected (220+0+49-270)');
ok(MSS.sheets['ยอดนับมือ'].d.length===2,'manual counts merged into one row per branch/day');

// ---- ฟอร์มสรุปฉบับ 17 ธ.ค. 69 + ชีตปรับยอด ----
const SUM=MSS.sheets['สรุปยอด'], ADJ=MSS.sheets['ปรับยอด'];
ok(!!ADJ && JSON.stringify(ADJ.d[0])===JSON.stringify(['วันที่ (1-31)','สาขา','ประเภทการปรับ','จำนวนเงินที่หัก','หมายเหตุ / อ้างอิง']),'ปรับยอด sheet created with headers');
ok(/^=IF\(AND\(B14="",I14=""\),"",SUM\(B14,I14\)\)$/.test(SUM.fm['14,17']),'col Q = รวมยอดขาย ปลีก+ส่ง');
ok(/^=IF\(AND\(G14="",P14=""\),"",SUM\(G14,P14\)\)$/.test(SUM.fm['14,18']),'col R = ขาด/เกิน รวมร้าน');
ok(/DAY\(\$A14\)/.test(SUM.fm['14,3'])&&/PP หักจ่ายสด/.test(SUM.fm['14,3']),'PP column subtracts adjustments');
ok(/BBL หักรายการอื่น/.test(SUM.fm['14,10'])&&/ค้างรับหักที่โอนแล้ว/.test(SUM.fm['14,14']),'BBL and receivable columns subtract adjustments');
ok(!/\$R\$2/.test(Object.values(SUM.fm).join('')),'branch filter moved out of column R (R is now a visible column)');
ok(/\$T\$2/.test(SUM.fm['14,2'])&&SUM.fm['T2']&&/\$B\$2/.test(SUM.fm['T2']),'branch filter lives in hidden column T');
ok(/UNIQUE|TEXTJOIN/.test(SUM.fm['A43']||''),'adjustment note formula present (row 43)');
ok(/หลังบ้าน/.test(JSON.stringify(SUM.d[3]))&&/เฉพาะ พนง\./.test(JSON.stringify(SUM.d[3]))&&/สุทธิหักสด/.test(JSON.stringify(SUM.d[3])),'headers follow the 17 Dec form');
// ปรับยอด ใช้ในข้อความกระทบยอด: BBL 716.98 หัก 300 -> ขาด 300
const before=M.dayTotals_(ss,'สาขา 2','2026-12-09');
ADJ.d.push([9,'สาขา 2','BBL หักรายการอื่น',300,'ค่าเช่า']);
ADJ.d.push([9,'สาขา 2','ค้างรับหักที่โอนแล้ว',141,'']);
ADJ.d.push([10,'สาขา 2','BBL หักรายการอื่น',999,'คนละวัน']);
ADJ.d.push([9,'สาขา 3','BBL หักรายการอื่น',888,'คนละสาขา']);
const after=M.dayTotals_(ss,'สาขา 2','2026-12-09');
ok(after.adj.bbl===300&&after.adj.credit===141&&after.adj.pp===0,'adjustments filtered by branch and day');
ok(Math.abs((after.bblNet)-(before.bbl-300))<0.005&&Math.abs(after.creditNet-(before.credit-141))<0.005,'net BBL/receivable after adjustments');
ok(Math.abs(after.diffW-(before.diffW-300-141))<0.005,'wholesale diff uses net values');
const dm2=M.dayMessage_(ss,'สาขา 2','2026-12-09');
ok(/ปรับยอด: BBL หักรายการอื่น 300\.00 \(ค่าเช่า\)/.test(dm2)&&/ขายส่ง 1,841\.98/.test(dm2)&&/BBL 416\.98 \(หัก 300\.00\)/.test(dm2),'message lists adjustments; printed-total checks still use raw totals');
