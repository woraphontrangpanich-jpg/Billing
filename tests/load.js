// รวมไฟล์ .gs ทั้งหมดใน apps-script/ เป็นสคริปต์เดียว (เหมือนที่ Apps Script โหลดทุกไฟล์เข้า global scope เดียวกัน)
// ปกติจะแทนรหัสตัวอย่างใน Settings.gs ด้วยรหัสทดสอบ (222222 / ADMIN-TEST) — load({ example: true }) = ใช้ไฟล์ตัวอย่างตามที่เป็นจริง
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', 'apps-script');
module.exports = function load(opts) {
  const src = ['Code.gs', 'Settings.gs', 'DashboardServer.gs', 'UploadServer.gs']
    .map(f => fs.readFileSync(path.join(DIR, f), 'utf8')).join('\n');
  if (opts && opts.example) return src;
  return src + "\nSETTINGS.BRANCHES = { 'สาขา 2': '222222' }; SETTINGS.ADMIN_CODES = ['ADMIN-TEST'];\n";
};
