// รวมไฟล์ .gs ทั้งหมดใน apps-script/ เป็นสคริปต์เดียว (เหมือนที่ Apps Script โหลดทุกไฟล์เข้า global scope เดียวกัน)
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', 'apps-script');
module.exports = function load() {
  return ['Code.gs', 'Settings.gs', 'DashboardServer.gs', 'UploadServer.gs']
    .map(f => fs.readFileSync(path.join(DIR, f), 'utf8')).join('\n');
};
