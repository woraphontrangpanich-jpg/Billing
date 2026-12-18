# CLAUDE.md

This repo is a multi-branch pharmacy billing system on Google Apps Script + Gemini + Google Sheets.

- For install, deploy, redeploy, settings changes, or customization, follow the skill
  `.claude/skills/pharmacy-billing/SKILL.md` step by step. It is the procedure of record.
- Code lives in `apps-script/` (the files pushed to Apps Script). Docs (Thai) are in `docs/`.
- Before any deploy, run `node tests/run-all.js`. It must end with `0 failed`.
- Never commit secrets, real staff/admin codes, `.clasp.json`, or photos of real reports (customer names).
