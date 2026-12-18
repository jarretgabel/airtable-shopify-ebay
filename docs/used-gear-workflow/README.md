# Used Gear Workflow Docs

This folder contains the current authoritative documentation for the used-gear workflow.

## Use These For Current Work
- `original-requirements.md` - approved scope and guardrails
- `operator-guide.md` - current operator workflow and surface behavior
- `ui-surface-map.md` - active pages, queues, and route ownership
- `jotform-airtable-ingestion-plan.md` - implementation plan for moving JotForm intake into Airtable-backed workflow rows
- `intake-api.md` - `POST /api/intake/submissions`, the JotForm-compatible intake endpoint for a future custom form
- `release-smoke-test-checklist.md` - current regression and smoke coverage
- `data-model-and-approvals.md` - approved workflow data model and field rules
- `schema-update-approval-guide.md` - process for future Airtable field approvals
- `backfill-runbook.md` - current normalization and backfill guidance
- `publish-writeback-behavior.md` - current publish writeback behavior

## Historical Docs
Historical planning, phase, audit, and retired-surface docs now live in `history/`.

Do not use files in `history/` as the source of truth for new implementation work unless you are explicitly researching prior decisions or tracing how a behavior changed over time.
