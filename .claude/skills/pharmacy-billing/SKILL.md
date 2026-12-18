---
name: pharmacy-billing
description: Install, update, or customize the multi-branch pharmacy billing system in this repo (Google Apps Script + Gemini + Google Sheets). Staff upload photos of daily POS reports on a web page, an admin approves them, Gemini reads every row, and the system fills monthly Google Sheets (A4 summary form, cash/transfer/receivable views) and a dashboard. Optional LINE OA bot. Use when the user asks to set up, deploy, redeploy, update, fix, or adapt this billing system ("ติดตั้งระบบ billing", "deploy เวอร์ชันใหม่", "เพิ่มสาขา", "ปรับใช้กับร้านอื่น").
---

# Pharmacy billing system: install, update, customize

You are setting up or changing the system in this repository **exactly** as documented. The code in `apps-script/` is the
source of truth and is already tested. Do not rewrite, "improve", rename, or reformat it unless the user asks for a
change. Copy it byte-for-byte.

Docs to read as needed (Thai): `docs/02-install.md` (full click-by-click install), `docs/03-data-flow.md`,
`docs/04-data-model.md`, `docs/05-ai-reading.md`, `docs/06-web-pages.md`, `docs/08-maintenance.md`, `docs/09-customize.md`,
`docs/10-line-oa.md`. Talk to the user in the language they use (the shop staff are Thai).

## Hard rules (never break)

1. **Secrets stay with the owner.** The owner types the Gemini API key, the LINE token, and real staff/admin codes. Never
   ask them to paste these into chat, never type them yourself, never print them, never commit them. They go only into
   Apps Script → Project Settings → Script properties (keys) and the `Settings` file inside the Apps Script editor (codes).
2. **The owner signs in and clicks "Allow".** Do it for no one: Google sign-in, the OAuth consent screen ("Advanced → Go to … (unsafe) → Allow"),
   `clasp login`, LINE console.
3. **Never commit** `.clasp.json`, a `Settings.gs` with real codes, or photos of real reports/receipts (they contain
   customer names). `.gitignore` already covers `.clasp.json` and `samples/`.
4. **Never run `resetAllData`** on a system that is in real use. Only on a fresh install, and only after the user confirms.
5. **Redeploy = new version of the existing deployment.** Never create a second web-app deployment for an update, because the
   URL would change and staff links would break.
6. **Ask before deploying** to a system that is in real use. Run `node tests/run-all.js` first. It must end with `0 failed`.
7. Don't click purchase, upgrade, or storage offers. Don't change Google account settings.

## Decide the task

| User wants | Go to |
|---|---|
| Brand-new install for a shop | **A. Fresh install** |
| Push changed code to an existing install | **B. Update / redeploy** |
| Add a branch, change codes, set upload PIN, new handwriting word | **C. Settings change** |
| Different shop name, banks, manual-count fields, POS report layout | **D. Customize** (`docs/09-customize.md`) |
| Staff should send photos via LINE chat | **E. LINE (optional)** (`docs/10-line-oa.md`) |

## A. Fresh install

Do these in order. Don't skip the verification gates (✅).

1. **Prerequisites (owner):**
   - a Google account that will own everything
   - a Gemini API key from https://aistudio.google.com/apikey
   - branch names exactly as printed on the POS report header, in the form `สาขา <number>`
   - one unique code per branch (staff) and at least one hard-to-guess admin code
   Ask the user for the branch names. Tell them to decide the codes privately.
2. **Run tests locally:** `node tests/run-all.js` → ✅ `0 failed`.
3. **Create the Apps Script project and put the 7 files in.** Choose one path:
   - **Path 1, clasp (preferred when a terminal is available):**
     1. `npm i -g @google/clasp`
     2. Owner runs `clasp login`.
     3. Owner turns on the Apps Script API at https://script.google.com/home/usersettings.
     4. `clasp create --type standalone --title "LINE billing bot" --rootDir apps-script` (clasp v3: `clasp create-script …`).
     5. If clasp overwrote `apps-script/appsscript.json`, restore it with `git checkout apps-script/appsscript.json`.
     6. `clasp push --force`.
   - **Path 2, editor UI (browser automation or the user by hand):** follow `docs/02-install.md` "วิธี A".
     1. Project Settings: time zone `(GMT+07:00) Bangkok`, and tick "Show appsscript.json".
     2. Create these files with these exact names. Type the name without the extension:

        | Apps Script file | type | content from |
        |---|---|---|
        | `appsscript.json` | manifest | `apps-script/appsscript.json` |
        | `Code` | script | `apps-script/Code.gs` (~210 KB; the last line is `const RICHMENU_PNG = '…';`) |
        | `Settings` | script | `apps-script/Settings.gs` |
        | `UploadServer` | script | `apps-script/UploadServer.gs` |
        | `DashboardServer` | script | `apps-script/DashboardServer.gs` |
        | `app` | **HTML** | `apps-script/app.html` |
        | `dashboard` | **HTML** | `apps-script/dashboard.html` |

     3. Replace the whole content of each file (Ctrl+A, then paste). Save with Ctrl+S, then wait until the header says the project is saved ("บันทึกไปที่ไดรฟ์แล้ว").
     4. When pasting with automation, verify every file length afterwards. In the editor page run
        `monaco.editor.getModels().map(m => [m.uri.path, m.getValue().length])` and compare with the source files. Note that JS string
        length counts UTF-16 units, not bytes. ✅ All lengths match.
     - The HTML names `app` and `dashboard` are referenced by code and must be exact. Script file names are free, but a
       script and an HTML file must not share a name.
4. **Shop settings (owner, in the editor's `Settings` file):**
   - `BRANCHES: {'สาขา 1': '<code>', …}` and `ADMIN_CODES: ['<code>']`.
   - Optional: `UPLOAD_PIN: '<pin>'`.
   - Must not keep any `CHANGE-ME…` code (`setup` / `checkSettings` refuse). `Settings.gs` lists branches 1–10: change the codes of the branches that exist and delete the lines of those that do not.
   - Save and wait for the saved state.
5. **Script properties (owner):** `GEMINI_API_KEY` (required). Optional: `LINE_TOKEN`, `RETENTION_DAYS`, `REMIND_HOUR`,
   `MORNING_HOUR`, `SHOP_NAMES`. Never set `SHEET_ID`, `FOLDER_ID`, `GEMINI_MODEL`, or `MS_*` by hand on a fresh install.
6. **Run `setup`** from the editor: open file `Code`, choose function `setup` in the toolbar, then Run. The owner grants permissions.
   ✅ The Execution log shows `ตั้งค่าเสร็จ` with lines for the main file, Drive, the Gemini model, the codes, this month's file, and the triggers.
   On an error, look it up in the table in `docs/08-maintenance.md` → แก้ปัญหา, fix it, and run again. `setup` is safe to rerun.
7. **Deploy:**
   1. Deploy → New deployment → ⚙️ Web app.
   2. **Execute as: Me**, **Who has access: Anyone** → Deploy.
   3. Copy the `/exec` URL.
   - With clasp: `clasp deploy -d "v1"` creates it. The access settings come from `appsscript.json` (`ANYONE_ANONYMOUS`, `USER_DEPLOYING`).
8. **Verify end to end.** Do all 11 checks in `docs/02-install.md` "ขั้น 9". Minimum:
   - `GET URL` (no `?p=`) → the home page with 3 cards (upload, admin, dashboard).
   - `URL?p=upload` shows the branch list.
   - Upload 1 real report photo → status `รออนุมัติ`. A file appears in Drive at `รออนุมัติ/<สาขา>/<วันที่>/`.
   - `URL?p=admin`: the owner logs in → approve → green result with "อ่านได้ N แถว". Data is in the monthly sheet. The file moved to `<yyyy-MM>/<สาขา>/<วันที่>/`.
   - `URL?p=dash` shows the day.
   - Right after a deploy, Google can serve the old version for 10–30 s. Wait and retry before you call it broken.
9. **Hand-off:** give the user the three links (`?p=upload` for staff, `?p=admin` and `?p=dash` for admins), point them to
   `docs/07-daily-use.md`, and offer `resetAllData` only if they want to wipe test data before go-live (rule 4).

## B. Update / redeploy existing install

1. Make the code change in `apps-script/`, add or adjust tests in `tests/`, then run `node tests/run-all.js` → ✅ `0 failed`.
2. Get the user's go-ahead to deploy (rule 6).
3. Put the changed files into the project:
   - `clasp push --force`, or paste them in the editor.
   - **Never overwrite the editor's `Settings` file** with the repo's example. It holds the shop's real codes.
   - The editor may show the existing files with Thai names (e.g. `รหัส.gs` = Code, `ตั้งค่า.gs` = Settings, `แดชบอร์ด.gs` = DashboardServer). Map by content, not by name.
4. Save and **wait for the saved state**.
5. Deploy → Manage deployments → ✏️ Edit the existing web app → Version: **New version** → Deploy. With clasp: `clasp deploy -i <deploymentId> -d "<what changed>"`.
   - The version dropdown sometimes needs a second click. Confirm it shows "New version" before you click Deploy.
6. ✅ Verify the changed behaviour live, and check that `?p=upload`, `?p=admin`, and `?p=dash` still load.
7. Time-based triggers run the latest saved code (HEAD). The web app runs the deployed version. So always deploy after saving.

## C. Settings change (no code change)

The owner edits the `Settings` file in the editor, then:

1. Run `checkSettings`. ✅ The log shows `ตั้งค่าถูกต้อง`. This also refreshes the branch dropdowns in the monthly files.
2. Redeploy as in B.5. Settings are read by the deployed version too.

## D. Customize for another shop

Follow `docs/09-customize.md` level by level. Change the code, the sheet headers (`*_H` constants), the formulas
(`buildSummary_`, `buildViews_`), `dayTotals_`, the dashboard aggregation (`dashMonth_`), and the tests together, then run
`refreshMonthFormulas` after deploy. Changing a header constant makes `ensureSheet_` move the old tab to `<name>_old_<time>`, so
prefer doing it at the start of a month. Keep real report photos local and uncommitted. Test reading with the `testReports`
function (Drive folder `ตัวอย่างรายงาน`).

## E. LINE OA (optional)

Follow `docs/10-line-oa.md`:

1. The owner creates the OA and enables the Messaging API, then issues a long-lived channel access token.
2. Set the webhook URL to the `/exec` URL and turn "Use webhook" on. Turn auto-reply and greeting off.
3. Add the `LINE_TOKEN` script property.
4. Rerun `setup`. It creates the rich menu.
5. Redeploy.

Staff register by sending `ลงทะเบียน <code>`.

## How the system works (short)

- **Upload** (`upSend`): the browser resizes to ≤2000 px JPEG. The server checks name, branch, date (from 62 days back to tomorrow), and PIN. It rejects duplicates by SHA-256 (sheet `รูปที่รับแล้ว` plus the upload queue, except rejected items) and enforces a cap of 600 per day. The file goes to `รออนุมัติ/<สาขา>/<date>/`, and a row is added to the main sheet `อัปโหลดเว็บ` with status `รออนุมัติ`.
- **Approve** (`adApprove`):
  1. Status `กำลังอ่าน`.
  2. `readDoc_` (Gemini, JSON schema, temperature 0) classifies the image as wholesale_delivery_report, retail_tax_invoice_report, retail_card_report, single_bill, or other, and reads every row.
  3. `processReport_` → `fixDocDates_` (fixes Buddhist/Gregorian year mix-ups and wrong years) → `saveReport_` upserts the rows by key `สาขา|วันที่|เลขที่` into the raw sheets of that month's file, with per-row arithmetic checks in `ตรวจแถว`.
  4. The admin gets warnings if the branch or date printed on the report differs from what the uploader chose. The report's value wins.
  5. The file moves to `<yyyy-MM>/<สาขา>/<date>/`.
  6. If Gemini fails, the status becomes `อ่านไม่สำเร็จ` and the admin can retry.
- **Manual counts** are 5 fields (K SHOP actual, retail expenses, drawer cash, coupons, wholesale expenses). They are approved the same way and merged into one row per branch and day in `ยอดนับมือ`.
- **Monthly file** `รายงานประจำวัน <เดือน> <พ.ศ.>`: the `สรุปยอด` A4 form (all formulas, branch picker in B2), `บิลขายปลีก`, `ใบส่งของขายส่ง`, `ค้างรับ`, `เงินสด`, and `เงินโอน`, plus the hidden raw sheets `ขายส่ง`, `ขายปลีก`, `ขายปลีก_โอน`, `ยอดท้ายรายงาน`, and `ประวัติรูป`. It is created on first use and pre-created on the last night of the month.
- **Reconciliation:**
  - retail over/short = (K SHOP actual + retail expenses + drawer cash) − retail system total
  - wholesale over/short = (BBL + ออมสิน + wholesale cash + wholesale expenses + receivable + other channels) − wholesale system total
- **Dashboard** (`dashData`, `dashYear`): read-only, cached for 60 s / 300 s. A branch code is forced to its own branch on the server.
- **Security:** `setup`, `setupRichMenu`, the test functions, `refreshMonthFormulas`, and `resetAllData` call `ownerOnly_()`. `nightlyJob` and `morningJob` accept only a real `triggerUid` of this project, or the owner. All admin endpoints check the admin code, and a wrong code sleeps 1.5 s.

## Done means

- `node tests/run-all.js` → `0 failed`.
- The deployed URL serves all three pages, and one real photo went upload → approve → sheet → dashboard.
- No secrets, real codes, `.clasp.json`, or customer photos are in git.
- The user has the three links and knows how to redeploy (B.5).
