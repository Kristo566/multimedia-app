# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Schedule app for a church multimedia team (GKI Depok), replacing a monthly Excel file. React 18 + Vite + Supabase, plain JavaScript, no backend of its own. Visitors read without logging in; admins log in to edit.

File names, folder names and code identifiers are in English. UI text, code comments and the README are in Indonesian. Database names stay Indonesian (tables, columns, RPCs and their params and JSON keys), so object properties that mirror them do too: `petugas` = volunteer, `hari` = day, `sesi` = session, `penugasan` = assignment, `posisi` = position, `bidang` = skill area. Routes, localStorage keys and the bot's chat commands are also unchanged.

## Commands

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # output in dist/
npm run preview   # serve the built dist/
```

There is no test runner, linter or type checker. `npm run build` is the only automated check. `src/lib.js` has no imports, so its pure functions can be exercised directly with `node`.

`.env` needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see `.env.example`). Without them the app renders only a setup notice.

Import another month from the old Excel file (needs `openpyxl`), then run the output in the Supabase SQL Editor:

```bash
python3 -I scripts/make_seed.py "Jadwal Petugas Multimedia.xlsx" 01_2027 supabase/seed_01_2027.sql
```

## Architecture

**Data access.** There is no API or data layer: pages and editor components call `supabase` (from [src/supabase.js](src/supabase.js)) directly and reload with their own `loadData()` after a write. No client-side cache or global store; the only contexts are auth ([src/auth.jsx](src/auth.jsx)) and dialogs ([src/components/Dialog.jsx](src/components/Dialog.jsx)).

**Security lives in the database.** [supabase/schema.sql](supabase/schema.sql) enables RLS: writes require `is_admin()` (a row in `admin_users`). Master tables are publicly readable; `hari`, `sesi` and `penugasan` are public only for months listed in `publikasi` (other months are drafts). `isAdmin` in React only hides controls. Anything stored is readable by anyone with the anon key, including `catatan` fields that the UI shows only to admins.

**Schema changes** have no migration tool. `schema.sql` is run by hand in the SQL Editor, and its `create policy` statements fail on a second run, so a change to an existing project needs a separate SQL snippet as well as the `schema.sql` edit.

**Data model.** `hari` (one row per date) → `sesi` → `penugasan` → `petugas`. Master tables are `posisi` and `template_sesi`. Some links are copied text, not foreign keys:

- `sesi.nama` is a copy of the template name. Renaming a template offers to rename matching sessions.
- `penugasan.posisi` is a copy of `posisi.nama`.
- `template_sesi.jam` holds several times as one comma-separated string (`"06.00, 18.00"`); use `timeList` / `joinTimes`. Times are `HH.MM` text; compare them with `timeMinutes`, not as strings.

Saving a session in `SessionEditor` goes through the `simpan_sesi` RPC: one transaction, assignment ids are kept, and it raises `KONFLIK_VERSI` when `sesi.versi` changed since the page loaded. Triggers write `audit_log`.

The WhatsApp bot is a Supabase Edge Function in `supabase/functions/` (mock gateway mode only, read-only). See [supabase/BOT_GUIDE.md](supabase/BOT_GUIDE.md); test with `node --test tests/bot.test.js`.

**Domain logic** is in [src/lib.js](src/lib.js). Behavior that depends on session or template *names*:

- `ROUTINE_SERVICES` defines the Sunday services created by "Muat ibadah rutin". Templates are matched by current or old name, then by default time plus position set, then a hardcoded fallback. Loading is additive: an existing session at the same time is left alone.
- `GENERAL_SERVICE` (regex) decides which sessions appear as a time only in the WhatsApp message built by `buildMessage`.
- `SessionEditor` special-cases the template named `Natal / Event Khusus` to leave the session name blank.

The two exports are separate implementations over the same month data: the WhatsApp text (`buildMessage`) and the workbook in [src/exportExcel.js](src/exportExcel.js), which imports `exceljs` lazily to keep it out of the main bundle. A change to what a schedule contains may need both.

## UI conventions

- Use `useDialog()` for confirm/alert and `components/Select.jsx` for dropdowns, not the browser's native ones.
- Parse dates with `parseDate` / `toISO`; `new Date('YYYY-MM-DD')` shifts across time zones.
- `loadData()` deliberately avoids resetting to a loading state on reload so the scroll position is kept.
- All styling is in [src/styles.css](src/styles.css), and later blocks override earlier ones (the glass theme and the mobile/desktop fix-ups come near the end). Check for a later rule before editing an earlier one, and check both sides of the 640px breakpoint.

## Deployment

Static hosting of `dist/` with the two `VITE_` variables set. [vercel.json](vercel.json) rewrites all paths to `index.html` for client-side routing.
