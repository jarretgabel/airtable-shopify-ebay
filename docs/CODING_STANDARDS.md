# Coding standards

Additions to `CLAUDE.md`. If an older doc conflicts with these or with the code, say so and follow these.

## Stack
- npm; versions per `package.json` and `aws/package.json`. React 18 (not 19), React Router 7, Tailwind 4 (no config file), Zustand 5, axios, Vitest; `aws/`: Postgres (`pg`), AWS SDK v3.
- PDF export uses `html2canvas-pro`, not `html2canvas`.
- Approved, not yet installed: `motion` (import `motion/react`; respect reduced motion) for animation, `valibot` for new input validation. Add in a small PR when first needed; don't retrofit.
- Ask before adding or upgrading any other dependency.

## Code
- Read neighboring code first and copy its patterns. Change only what the task needs.
- Import across folders with `@/`, `@contracts/`, `@shared/`. Named exports. No new `any`.
- Logic in hooks and services; components render. New files: components ≤220 lines, hooks ≤180, services/stores ≤250.
- Zustand selectors return one value (or use `useShallow`).
- Browser calls third parties only through `src/services/app-api/*`. New `/api/*` routes also go in `scripts/start-local-api.mjs`.
- Preserve API payload shapes, data contracts and auth/page checks.

## UI
- Colors from CSS variables in `src/index.css`; no `dark:` classes. Check light and dark, mobile and desktop.
- Keep labels, keyboard support and visible focus. Reuse `src/components/app` and `tabs`.

## Git
- Never commit or push to `main`. Branch from updated `main`: `feat|fix|chore|docs/<short-name>`, one task each.
- Before editing, check the current branch; if it isn't for this task (or is `main`), create a new branch from updated `main` first.
- Small commits, imperative subjects. Update by merging `origin/main`; no force-push during review.
- Before pushing: the `CLAUDE.md` checks, `npm --prefix aws run typecheck`, `npm run build`.
- Open a PR with the template; note screenshots, new dependencies, env vars, migrations and manual steps. Jarret reviews and squash-merges.
- Keep PRs small (about 400 changed lines); separate refactors from behavior changes.
- Update `docs/PROJECT_REFERENCE_SUMMARY.md` when architecture or workflow changes.
- State what you couldn't run or verify.
- Don't log hours or keep a work log unless your local instructions say to.
