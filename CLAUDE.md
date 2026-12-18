# CLAUDE.md

Airtable → Shopify/eBay listing sync tool for Resolution Audio Video (RAV).

## Copy
- Customer-facing text (listings, pages, meta, alt text): read ~/Sites/RAV-BRAND-VOICE.md first. Never invent facts/specs/quotes/years; mark unsure [CHECK]. Adam reviews copy; never publish automatically.

## Layout
- `src/` React 18 + Vite + TS + Tailwind + Zustand frontend. `aws/src/` SAM Lambda backend. Node 24 (`.nvmrc`).
- `src/components/{domain}/`, `src/stores/{domain}/`, `src/hooks/`, `src/services/{platform}/` (split `*Config/*Request/*Mappers/*Types`). Unsure where code goes → `.github/quick-decisions.md`.
- `scripts/` one-off data/ops scripts, run via `npm run <name>`.

## Commands
- Setup check: `npm run onboard`. Full local stack: `npm run dev:full`.
- Before done: `npm run typecheck && npm run lint && npm test` (`test` = vitest `test:web` + node `test:aws`); add `npm run build` for larger changes.
- Data scripts: run `plan`/dry-run first. Never run `apply`/`--confirm`, `deploy:*`, webhook, seed or cleanup commands unless Jarret asks; they can change live data.

## Constraints
- Shopify and eBay listing forms stay structurally aligned; isolate channel differences in small helpers.
- Read env via `src/config/runtimeEnv.ts`. Secrets stay in backend/`.env.local`, never in `public/runtime-config.json` or the frontend build.
- Tailwind only; no new global CSS.
- Tests in `tests/unit/` mirroring `src/` or `aws/src/`, named `*.test.ts(x)`.
- Listing images (watermark, filenames, alt text): follow `docs/IMAGE_STANDARDS.md`.

## Issues
- File an issue for major features/plans and any deferred work (not small fixes; not Drive Action Items):
  `node --env-file=.env.local --import tsx scripts/create-issue.ts --site rav|stereo_buyers|signal_path --kind feature|bug|question --title "..." --description "..." --priority low|normal|high|urgent --area "..."` (or `--file items.json`). Writes to staging DB; cite the issue number.

## More
@docs/CODING_STANDARDS.md
- `docs/architecture-conventions.md`, `docs/GOTCHAS_AND_FAQ.md`, `docs/ARCHITECTURE_AND_DATA_FLOW.md`.
