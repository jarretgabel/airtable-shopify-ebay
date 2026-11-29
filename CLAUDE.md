# CLAUDE.md

Airtable → Shopify/eBay listing sync tool for Resolution Audio Video (RAV).

## Client and copy
- Client RAV (billable). Log work to "RAV · Tracker" (Autotune Second Brain / Clients / RAV); don't infer client from folder name. Default role: Dev.
- Follow the end-of-session routine in ~/.claude/CLAUDE.md.
- Customer-facing text (listings, pages, meta, alt text): read ~/Sites/RAV-BRAND-VOICE.md first. Never invent facts/specs/quotes/years; mark unsure [CHECK]. Adam reviews copy; never publish automatically.

## Layout
- `src/` React 18 + Vite + TS + Tailwind + Zustand frontend. `aws/src/` SAM Lambda backend. Node 24 (`.nvmrc`).
- `src/components/{domain}/`, `src/stores/{domain}/`, `src/hooks/`, `src/services/{platform}/` (split `*Config/*Request/*Mappers/*Types`). Unsure where code goes → `.github/quick-decisions.md`.
- `scripts/` one-off data/ops scripts, run via `npm run <name>`.

## Commands
- Setup check: `npm run onboard`. Full local stack: `npm run dev:full`.
- Before done: `npm run typecheck && npm run lint && npm test` (`test` = vitest `test:web` + node `test:aws`); add `npm run build` for larger changes.
- Data scripts: run `plan`/dry-run first. Never run `apply`/`--confirm` or `deploy:*` unless asked.

## Constraints
- Shopify and eBay listing forms stay structurally aligned; isolate channel differences in small helpers.
- Read env via `src/config/runtimeEnv.ts`. Secrets stay in backend/`.env.local`, never in `public/runtime-config.json` or the frontend build.
- Tailwind only; no new global CSS.
- Tests in `tests/unit/` mirroring `src/` or `aws/src/`, named `*.test.ts(x)`.
- Listing images (watermark, filenames, alt text): follow `docs/IMAGE_STANDARDS.md`.

## Issues and work log
- File an issue for major features/plans and any deferred work (not small fixes; not Drive Action Items):
  `node --env-file=.env.local --import tsx scripts/create-issue.ts --kind feature|bug|question --title "..." --description "..." --priority low|normal|high|urgent --area "..."` (or `--file items.json`). Writes to staging DB; cite the issue number.
- After each session, update the day's row in `docs/WORK_LOG.md` (summary + hours). New row only if none for the date; never invent work. Hours: user's number, else estimate from commits (<2h apart = one session, first-to-last + 30 min, round to 0.25h) prefixed `~`.

## More
- `docs/architecture-conventions.md`, `docs/GOTCHAS_AND_FAQ.md`, `docs/ARCHITECTURE_AND_DATA_FLOW.md`.
