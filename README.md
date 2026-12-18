# ระบบบันทึกยอดขายร้านขายยาหลายสาขา (Billing)

ระบบนี้ใช้กับร้านขายยาที่มีหลายสาขาและปิดยอดทุกวันจากรายงานที่พิมพ์ออกมาจากโปรแกรม POS

1. พนักงานถ่ายรูปรายงานปิดร้าน แล้วอัปโหลดผ่านหน้าเว็บ
2. แอดมินตรวจรูปแล้วกด "อนุมัติ"
3. Gemini อ่านตัวเลขทุกแถวจากรูป ระบบตรวจยอดแล้วเขียนลง Google Sheets แยกไฟล์ละเดือน ตามแบบฟอร์มสรุป A4 ของร้าน
4. แดชบอร์ดแสดงยอดรายวัน รายสัปดาห์ รายเดือน และรายปี เทียบกับช่วงก่อน (MoM / YoY)

ทั้งระบบรันบน **Google Apps Script** ในบัญชี Google ของร้าน ไม่มีค่าเซิร์ฟเวอร์ ค่าใช้จ่ายมีแค่ Gemini API ซึ่งใช้รุ่นที่ถูกที่สุด (flash-lite)
ส่วน LINE OA เป็นทางเลือกเสริม ไม่มีก็ใช้งานได้

```
พนักงาน ──อัปโหลดรูป──▶ หน้าเว็บ ?p=upload ──▶ Google Drive /รออนุมัติ/<สาขา>/<วันที่>/
                                                    │
แอดมิน ──กดอนุมัติ──▶ หน้าเว็บ ?p=admin ─────────────┘
                          │
                          ▼
                   Gemini อ่านรูป → ตรวจยอด → Google Sheets (ไฟล์รายเดือน)
                          │                          │
                          ▼                          ▼
          Drive /<ปี-เดือน>/<สาขา>/<วันที่>/      แดชบอร์ด ?p=dash
```

## ใช้กับ AI Coding Agent (วิธีที่แนะนำ)

repo นี้มี skill สำหรับ AI อยู่ที่ [`.claude/skills/pharmacy-billing/SKILL.md`](.claude/skills/pharmacy-billing/SKILL.md)

- **Claude Code:** เปิดโฟลเดอร์ repo นี้แล้วพิมพ์ `/pharmacy-billing` หรือสั่งว่า "ติดตั้งระบบ billing ให้ร้านของฉัน"
  - ถ้าต้องการให้ skill ใช้ได้ทุกโปรเจกต์ ให้คัดลอกโฟลเดอร์ `.claude/skills/pharmacy-billing` ไปไว้ที่ `~/.claude/skills/`
- **AI ตัวอื่น (Codex, Gemini CLI, Cursor ฯลฯ):** ให้อ่าน [`AGENTS.md`](AGENTS.md) แล้วทำตาม SKILL.md ทีละขั้น

## ติดตั้งเอง

อ่านตามลำดับ:

| ไฟล์ | เนื้อหา |
|---|---|
| [docs/01-overview.md](docs/01-overview.md) | ภาพรวม ส่วนประกอบ และสิ่งที่ต้องมีก่อนเริ่ม |
| [docs/02-install.md](docs/02-install.md) | **ติดตั้งทีละขั้น** ตั้งแต่ศูนย์จนใช้งานได้ |
| [docs/03-data-flow.md](docs/03-data-flow.md) | ข้อมูลไหลอย่างไร ตั้งแต่ถ่ายรูปจนขึ้นแดชบอร์ด |
| [docs/04-data-model.md](docs/04-data-model.md) | โครงสร้างชีต คอลัมน์ ไฟล์รายเดือน โฟลเดอร์ Drive และ Script properties |
| [docs/05-ai-reading.md](docs/05-ai-reading.md) | Gemini อ่านรูปอย่างไร (prompt, schema, การตรวจตัวเลข, การแก้วันที่) |
| [docs/06-web-pages.md](docs/06-web-pages.md) | หน้าเว็บทั้ง 3 หน้า: หน้าตา การทำงาน และ API ที่เรียก |
| [docs/07-daily-use.md](docs/07-daily-use.md) | คู่มือใช้งานประจำวันของพนักงานและแอดมิน |
| [docs/08-maintenance.md](docs/08-maintenance.md) | แก้ตั้งค่า, deploy เวอร์ชันใหม่, ฟังก์ชันดูแลระบบ, แก้ปัญหา |
| [docs/09-customize.md](docs/09-customize.md) | ปรับใช้กับร้านอื่นหรือรายงานรูปแบบอื่น |
| [docs/10-line-oa.md](docs/10-line-oa.md) | (ทางเลือก) เชื่อม LINE OA ให้พนักงานส่งรูปทางแชต |

## โครงสร้าง repo

```
apps-script/            ← ไฟล์ที่ต้องใส่ในโปรเจกต์ Apps Script (คัดลอกทั้งหมด)
  Code.gs               ← โค้ดหลัก: อ่านรูป บันทึกชีต สรุปยอด งานตามเวลา และ LINE (ถ้าใช้)
  Settings.gs           ← ตั้งค่าร้าน: สาขา รหัสพนักงาน/แอดมิน คำลายมือวิธีชำระ  ← ร้านต้องแก้ไฟล์นี้
  UploadServer.gs       ← ฝั่งเซิร์ฟเวอร์ของหน้าอัปโหลดและหน้าอนุมัติ
  DashboardServer.gs    ← ฝั่งเซิร์ฟเวอร์ของแดชบอร์ด
  app.html              ← หน้าเว็บอัปโหลด (?p=upload) และหน้าอนุมัติ (?p=admin) อยู่ในไฟล์เดียว
  dashboard.html        ← หน้าแดชบอร์ด (?p=dash)
  appsscript.json       ← manifest (timezone, สิทธิ์เว็บแอป)
assets/richmenu.png     ← รูปเมนู LINE (ฝังไว้ใน Code.gs แล้ว ไฟล์นี้เก็บไว้ดูเฉย ๆ)
tests/                  ← ชุดทดสอบที่รันในเครื่องได้ด้วย Node.js (จำลอง Apps Script)
docs/                   ← คู่มือ
.claude/skills/pharmacy-billing/SKILL.md  ← skill สำหรับ AI
```

## ทดสอบโค้ดในเครื่อง

```bash
node tests/run-all.js
```

ต้องได้ `0 failed` ทุกครั้งก่อนนำโค้ดขึ้น Apps Script (ต้องใช้ Node.js 18 ขึ้นไป ไม่ต้องติดตั้งแพ็กเกจเพิ่ม)

## ความปลอดภัยและความเป็นส่วนตัว

- **ห้าม commit** API key, LINE token, รหัสจริงของร้าน หรือรูปรายงานจริง (รูปรายงานมีชื่อลูกค้า)
  - key กับ token เก็บใน Script properties ของ Apps Script เท่านั้น
- `Settings.gs` ใน repo ใช้รหัสตัวอย่าง (`222222`, `ADMIN-CHANGE-ME`) ต้องเปลี่ยนเป็นรหัสของร้านก่อนใช้งานจริง
- ฟังก์ชันอันตราย เช่น `setup` และ `resetAllData` รันได้เฉพาะเจ้าของโปรเจกต์จากหน้าแก้ไขโค้ด คนที่เปิดหน้าเว็บเรียกไม่ได้
