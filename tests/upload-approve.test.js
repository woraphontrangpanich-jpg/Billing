const fs=require('fs'),vm=require('vm');
const props={SHEET_ID:'main',FOLDER_ID:'root'};
const ok=(c,m)=>console.log((c?'PASS ':'FAIL ')+m);
// ---- in-memory sheet ----
function Sheet(name){this.name=name;this.rows=[];this.fmt={};}
Sheet.prototype={getLastRow(){return this.rows.length},getLastColumn(){return this.rows[0]?this.rows[0].length:0},
 appendRow(r){this.rows.push(r.slice())},
 getRange(r,c,n,w){const s=this;n=n||1;w=w||1;return{
  getValues:()=>{const o=[];for(let i=0;i<n;i++){const row=s.rows[r-1+i]||[];const a=[];for(let j=0;j<w;j++)a.push(row[c-1+j]===undefined?'':row[c-1+j]);o.push(a);}return o;},
  setValue:v=>{while(s.rows.length<r)s.rows.push([]);s.rows[r-1][c-1]=v;},
  setValues:vs=>{vs.forEach((vr,i)=>{while(s.rows.length<r+i)s.rows.push([]);vr.forEach((v,j)=>s.rows[r-1+i][c-1+j]=v);});},
  setNumberFormat:()=>({}),setFontWeight(){return this},setBackground(){return this},
  createTextFinder:t=>({matchEntireCell:()=>({findNext:()=>{for(let i=0;i<n;i++){const row=s.rows[r-1+i]||[];if(row[c-1]===t)return{getRow:()=>r+i};}return null;}})})};},
 clear(){this.rows=[]},setFrozenRows(){},hideSheet(){},setName(n){this.name=n}};
const sheets={};const getS=n=>sheets[n]||null;
const mainSS={getSheetByName:getS,insertSheet:n=>sheets[n]=new Sheet(n),getUrl:()=>'u'};
// ---- fake drive ----
let created=[];
function Folder(path){this.path=path;}
Folder.prototype={getFoldersByName(n){const p=this.path+'/'+n;return{hasNext:()=>!!Folder.exist[p],next:()=>new Folder(p)}},
 createFolder(n){const p=this.path+'/'+n;Folder.exist[p]=1;return new Folder(p)},
 createFile(b){const f={id:'F'+(created.length+1),name:b.getName(),folder:this.path,bytes:b.getBytes(),getId(){return this.id},getUrl(){return 'http://f/'+this.id},getBlob(){return{getContentType:()=>'image/jpeg',getBytes:()=>this.bytes}},moveTo(fo){this.folder=fo.path}};created.push(f);return f}};
Folder.exist={};
const ctx={console,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v})},
 SpreadsheetApp:{openById:()=>mainSS},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
 DriveApp:{getFolderById:()=>new Folder('root'),getFileById:id=>created.find(f=>f.id===id)},
 Utilities:{formatDate:(d,tz,f)=>{const s=new Date(d.getTime()+7*3600e3).toISOString();const m={'yyyy-MM-dd':s.slice(0,10),'yyMMdd-HHmmss':s.slice(2,4)+s.slice(5,7)+s.slice(8,10)+'-'+s.slice(11,13)+s.slice(14,16)+s.slice(17,19),'HHmmss':s.slice(11,13)+s.slice(14,16)+s.slice(17,19),'yyyyMMdd':s.slice(0,4)+s.slice(5,7)+s.slice(8,10),'yyyy':s.slice(0,4),'MM':s.slice(5,7),'yyyy-MM-dd HH:mm':s.slice(0,10)+' '+s.slice(11,16)};return m[f]||s;},
  sleep(){},base64Decode:s=>Array.from(Buffer.from(s,'base64')),newBlob:(b,m,n)=>({getBytes:()=>b,getContentType:()=>m,getName:()=>n,setName(x){n=x;return this}}),
  computeDigest:(a,b)=>Array.from(require('crypto').createHash('sha256').update(Buffer.from(b)).digest()).map(x=>x>127?x-256:x),
  base64Encode:b=>Buffer.from(b).toString('base64'),DigestAlgorithm:{SHA_256:1}},
 CacheService:{getScriptCache:()=>({get:()=>null,put(){}})},HtmlService:{},ContentService:{},ScriptApp:{getService:()=>({getUrl:()=>'https://x/exec'})},
 Session:{getActiveUser:()=>({getEmail:()=>''}),getEffectiveUser:()=>({getEmail:()=>'me@x'})}};
vm.createContext(ctx);
vm.runInContext(require('./load')(),ctx);
const g=n=>vm.runInContext(n,ctx);
// stubs for main-flow pieces that need real sheets / Gemini
vm.runInContext(`
var __saved=[], __hash=[], __manual=[];
ensureSheet_=function(ss,name,H){let s=ss.getSheetByName(name);if(!s){s=ss.insertSheet(name);s.rows=[H.slice()];}return s;};
findHash_=function(h){return __hash.indexOf(h)>=0?{when:'01/01',result:'x'}:null;};
saveHash_=function(h){__hash.push(h);};
branches_=function(){return ['สาขา 2','สาขา 1'];};
settings_=function(){return {ADMIN_CODES:['ADMIN-TEST'],BRANCHES:{'สาขา 2':'222222'},UPLOAD_PIN:globalThis.__pin||''};};
readDoc_=function(){return globalThis.__doc;};
processReport_=function(doc,ctx){__saved.push(ctx);return {out:{rows:3},branch:doc.branch?'สาขา 2':ctx.fallbackBranch,iso:doc.iso||'2026-12-17',dateWarn:''};};
reportPageMessage_=function(no,doc,out,b){return 'รายงาน '+b+' '+out.rows+' แถว';};
finishReports_=function(){return ['ตรวจยอดแล้ว'];};
KIND_LABEL['wholesale_delivery_report']=1;
`,ctx);
(async()=>{
const b64=Buffer.from('fake-image-bytes-1').toString('base64'), b64b=Buffer.from('fake-image-bytes-2').toString('base64');
const today=g("upToday_()");
const P={name:'สมชาย',branch:'สาขา 2',date:today,b64,mime:'image/jpeg'};
let r=g('upSend')(P); ok(r.id&&r.status==='รออนุมัติ','upSend ok '+JSON.stringify(r));
ok(created[0].folder==='root/รออนุมัติ/สาขา 2/'+today,'pending folder '+created[0].folder);
let r2=g('upSend')(P); ok(r2.dup===true,'duplicate pending rejected');
const rd=(f)=>{try{f();return ''}catch(e){return e.message}};
ok(/สาขา/.test(rd(()=>g('upSend')(Object.assign({},P,{branch:'สาขา 9',b64:b64b})))),'bad branch rejected');
ok(/ชื่อ/.test(rd(()=>g('upSend')(Object.assign({},P,{name:'  ',b64:b64b})))),'empty name rejected');
ok(/วันที่/.test(rd(()=>g('upSend')(Object.assign({},P,{date:'2020-01-01',b64:b64b})))),'old date rejected');
ok(/JPG/.test(rd(()=>g('upSend')(Object.assign({},P,{mime:'application/pdf',b64:b64b})))),'non-image rejected');
vm.runInContext("globalThis.__pin='1234'",ctx);
ok(/รหัสอัปโหลด/.test(rd(()=>g('upSend')(Object.assign({},P,{b64:b64b})))),'PIN required');
r2=g('upSend')(Object.assign({},P,{b64:b64b,pin:'1234'})); ok(!!r2.id,'PIN accepted');
vm.runInContext("globalThis.__pin=''",ctx);
const m=g('upSendManual')({name:'มาลี',branch:'สาขา 1',date:today,vals:{drawer:'16221',kshop:'17240',foo:9}}); ok(m.id,'manual queued');
ok(/ตัวเลข/.test(rd(()=>g('upSendManual')({name:'a',branch:'สาขา 1',date:today,vals:{drawer:'abc'}}))),'manual bad number');
ok(/อย่างน้อย/.test(rd(()=>g('upSendManual')({name:'a',branch:'สาขา 1',date:today,vals:{}}))),'manual empty rejected');
// status
let st=g('upStatus')([r.id,'nope']); ok(st.length===1&&st[0].status==='รออนุมัติ','upStatus ' + JSON.stringify(st));
// admin auth
ok(/รหัส/.test(rd(()=>g('adList')('WRONG'))),'admin wrong code');
ok(/แอดมิน/.test(rd(()=>g('adList')('222222'))),'branch code is not admin');
let L=g('adList')('admin-test'); ok(L.pending.length===3,'pending list '+L.pending.length);
ok(L.pending.some(x=>x.type==='ยอดนับมือ'&&x.vals.drawer===16221&&x.vals.foo===undefined),'manual vals');
const img=g('adImage')('ADMIN-TEST',r.id); ok(/^data:image\/jpeg;base64,/.test(img),'adImage data url');
// edit
g('adEdit')('ADMIN-TEST',r.id,'สาขา 1',today); ok(created[0].folder==='root/รออนุมัติ/สาขา 1/'+today,'edit moves file '+created[0].folder);
// approve image
vm.runInContext("globalThis.__doc={doc_kind:'wholesale_delivery_report',branch:'สาขา 2',iso:'2026-12-17'}",ctx);
let ap=g('adApprove')('ADMIN-TEST',r.id);
ok(ap.ok&&/สาขา 2/.test(ap.message),'approve ok '+ap.message);
ok(ap.warns.some(w=>/ไม่ตรง/.test(w)),'date-mismatch warning '+JSON.stringify(ap.warns));
ok(ap.warns.some(w=>/ผู้ส่งเลือก/.test(w)),'branch-mismatch warning');
ok(created[0].folder==='root/2026-12/สาขา 2/2026-12-17','approved folder '+created[0].folder);
ok(g('adList')('ADMIN-TEST').pending.length===2,'approved leaves pending');
ok(/ดำเนินการไปแล้ว/.test(rd(()=>g('adApprove')('ADMIN-TEST',r.id))),'double approve blocked');
// failing read keeps retryable
vm.runInContext("globalThis.__doc=null; readDoc_=function(){throw new Error('429')};",ctx);
ap=g('adApprove')('ADMIN-TEST',r2.id); ok(!ap.ok&&/อ่านรูปไม่สำเร็จ/.test(ap.message),'gemini failure reported');
L=g('adList')('ADMIN-TEST'); ok(L.pending.some(x=>x.id===r2.id&&x.status==='อ่านไม่สำเร็จ'),'failed item stays pending');
// reject
g('adReject')('ADMIN-TEST',r2.id,'รูปเบลอ'); ok(created[1].folder==='root/ไม่ผ่าน/สาขา 2/'+today,'reject folder '+created[1].folder);
st=g('upStatus')([r2.id]); ok(st[0].status==='ไม่ผ่าน'&&st[0].reason==='รูปเบลอ','staff sees reject reason');
// same image can be re-sent after reject
ok(!!g('upSend')(Object.assign({},P,{b64:b64b,pin:''})).id,'rejected image can be re-sent');
// manual approve
vm.runInContext("monthSS_=function(){return {}};saveManual_=function(ss,b,iso,v,who){return {'เงินสดเก๊ะปลีก (รวม พนง.)':v.drawer,'โอน K SHOP (จริง)':v.kshop}};addBranch_=function(){};dayMessage_=function(){return 'วัน OK'};",ctx);
ap=g('adApprove')('ADMIN-TEST',m.id); ok(ap.ok&&/16,221|16221/.test(ap.message),'manual approve '+ap.message);
// owner guard
ok(/เจ้าของ/.test(rd(()=>g('resetAllData')())),'resetAllData blocked from web');
ok(/เจ้าของ/.test(rd(()=>g('setup')())),'setup blocked from web');
})();

// ---- งานตามเวลา กันคนนอกเรียก ----
setTimeout(()=>{
  vm.runInContext("ScriptApp.getProjectTriggers=function(){return [{getUniqueId:function(){return 'T123'}}]};",ctx);
  const rd2=(f)=>{try{f();return ''}catch(e){return e.message}};
  vm.runInContext("monthSS_=function(){return {}};updateBranchLists_=function(){};staffList_=function(){return []};cleanupImages_=function(){return 0};",ctx);
  ok(/เจ้าของ/.test(rd2(()=>g('nightlyJob')())),'nightlyJob blocked when called from web');
  ok(/เจ้าของ/.test(rd2(()=>g('morningJob')({triggerUid:'FAKE'}))),'morningJob blocked with fake trigger id');
  ok(rd2(()=>g('morningJob')({triggerUid:'T123'}))==='','morningJob runs from real trigger');
  ok(/เจ้าของ/.test(rd2(()=>g('setupRichMenu')())),'setupRichMenu blocked from web');
},0);

// ---- หน้าแรกรวมลิงก์ ----
setTimeout(()=>{
  vm.runInContext("ScriptApp.getService=function(){return {getUrl:function(){return 'https://x/exec'}}};HtmlService.createHtmlOutput=function(h){var o={html:h,setTitle:function(){return o},addMetaTag:function(){return o}};return o};",ctx);
  const out=g('doGet')({parameter:{}});
  ok(out.html && /\?p=upload/.test(out.html) && /\?p=admin/.test(out.html) && /\?p=dash/.test(out.html),'home page links all 3 pages');
},0);

// ---- หน้าแรก: ลิงก์ Excel เฉพาะแอดมิน ----
setTimeout(()=>{
  vm.runInContext("PropertiesService.getScriptProperties=function(){return {getProperty:function(k){return k==='FOLDER_ID'?'F':null},getProperties:function(){return {'MS_2026-11':'idNOV','MS_2026-12':'idDEC','SHEET_ID':'main','GEMINI_API_KEY':'secret'}}}};monthFolder_=function(){return {getUrl:function(){return 'https://drive/folder'}}};Utilities.sleep=function(){};",ctx);
  const out=g('homeSheets')('ADMIN-TEST');
  ok(out.months.length===2&&out.months[0].url==='https://docs.google.com/spreadsheets/d/idDEC/edit'&&out.folder==='https://drive/folder','homeSheets lists month files newest first');
  ok(!JSON.stringify(out).includes('secret')&&!JSON.stringify(out).includes('main'),'homeSheets exposes no other properties');
  let e1='';try{g('homeSheets')('222222')}catch(e){e1=e.message}ok(/แอดมิน/.test(e1),'branch code cannot list Excel files');
  let e2='';try{g('homeSheets')('wrong')}catch(e){e2=e.message}ok(/ไม่ถูกต้อง/.test(e2),'wrong code rejected');
  const html=g('doGet')({parameter:{}}).html;
  ok(!/docs\.google\.com|idDEC/.test(html),'public home page embeds no Excel links');
  const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  let perr='';try{new Function(js)}catch(e){perr=e.message}ok(perr==='','home page script parses '+perr);
},0);
