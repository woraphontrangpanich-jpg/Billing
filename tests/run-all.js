// รันทดสอบทั้งหมด:  node tests/run-all.js   (ต้องมี Node.js 18 ขึ้นไป ไม่ต้องติดตั้งแพ็กเกจเพิ่ม)
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const dir = __dirname, root = path.join(dir, '..', 'apps-script');
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); c ? pass++ : fail++; };

// 1) โค้ดทุกไฟล์ต้อง parse ได้ (syntax ถูก) และชื่อฟังก์ชัน/ค่าคงที่ระดับบนต้องไม่ซ้ำกันข้ามไฟล์
const gs = fs.readdirSync(root).filter(f => f.endsWith('.gs'));
const seen = {};
gs.forEach(f => {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  try { new Function(src); ok(true, 'syntax ' + f); } catch (e) { ok(false, 'syntax ' + f + ': ' + e.message); }
  src.split('\n').forEach(l => { const m = l.match(/^(?:function\s+(\w+)|const\s+(\w+))/); if (m) { const n = m[1] || m[2]; (seen[n] = seen[n] || []).push(f); } });
});
const dups = Object.keys(seen).filter(n => seen[n].length > 1);
ok(!dups.length, 'no duplicate top-level names across .gs files' + (dups.length ? ': ' + dups.join(', ') : ''));

// 2) หน้า HTML: สคริปต์ parse ได้, app.html มี template แค่ page/baseUrl
['dashboard.html', 'app.html'].forEach(f => {
  const h = fs.readFileSync(path.join(root, f), 'utf8');
  const js = (h.match(/<script>([\s\S]*?)<\/script>/g) || []).map(s => s.replace(/<\/?script>/g, '')).join('\n')
    .replace(/'<\?= \w+ \?>'/g, "''");
  try { new Function(js); ok(true, 'page script parses ' + f); } catch (e) { ok(false, 'page script ' + f + ': ' + e.message); }
  if (f === 'app.html') ok((h.match(/<\?/g) || []).length === 2 && /<\?= page \?>/.test(h) && /<\?= baseUrl \?>/.test(h), 'app.html template tags = page, baseUrl only');
  else ok(!/<\?/.test(h), 'dashboard.html has no template tags (served as plain HTML)');
});

// 3) ไฟล์ทดสอบแต่ละชุด (จำลอง Apps Script ด้วย mock)
fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).sort().forEach(f => {
  let out = '', code = 0;
  try { out = execFileSync(process.execPath, [path.join(dir, f)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { out = (e.stdout || '') + (e.stderr || ''); code = e.status || 1; }
  const p = (out.match(/^PASS /gm) || []).length, x = (out.match(/^FAIL .*/gm) || []);
  ok(code === 0 && !x.length && p > 0, f + ' (' + p + ' pass' + (x.length ? ', ' + x.length + ' fail: ' + x.join(' | ') : '') + (code ? ', exit ' + code : '') + ')');
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
