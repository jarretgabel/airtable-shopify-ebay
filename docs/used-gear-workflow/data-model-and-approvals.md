#> Note: `Awaiting Pre-Listing Review` is displayed as "Ready to List"; `Approved for Publish` is a legacy equivalent and no longer written. There is no separate approval step.

# Data Model And Approvals

This document is the approval-focused companion to the master workflow plan.

### Purpose
- Record the approved Airtable/workflow data model.
- Record which Airtable field additions were proposed, approved, rejected, or deferred.
- Record grouped-record identity rules, transition guards, and backfill decisions.

### Constraints
- The only Airtable table in direct scope is `tbl0K0nFQL64jQMx8`.
- Any new Airtable fields require explicit user approval before being added or relied on.
- App-owned forms/pages may add site-side fields and controls as needed to remain aligned with the approved data model.
- Any additional tables require separate approval and must be reference-only, not duplicated data stores.

### Sections To Maintain
1. Proposed Airtable fields.
2. Approved Airtable fields.
3. Rejected/deferred Airtable fields.
4. Workflow statuses and allowed transitions.
5. Acceptance-gate requirements for Lot 2 routing.
6. Record identity strategy for submission id, pick-up id, and per-item row id.
7. Offer amount vs paid amount behavior.
8. Grand-total allocation rules.
9. Backfill/normalization plan for existing rows.

### Initial Open Items
- [x] Finalize the proposed Airtable field list.
- [x] Get approval for any new Airtable fields before implementation.
- [x] Finalize workflow statuses and transition guards.
- [x] Finalize grouped-record identity rules.
- [x] Finalize offer/paid/allocation behavior.
- [x] Finalize backfill/normalization strategy.

### Draft Proposal Status
- [x] Draft initial field/status proposal for review.
- [x] Draft initial grouped-record identity proposal for review.
- [x] Draft initial offer/paid/allocation proposal for review.
- [x] Convert this draft into the approved implementation model.

### Approval Checklist

Use this checklist to approve, reject, or revise the proposed Airtable/workflow model one decision at a time.

#### Workflow And Routing Fields
- [x] Approve `Workflow Source`
- [x] Approve `JotForm Submission ID`
- [x] Approve `Pick Up ID`
- [x] Approve `Trash Status`

#### Workflow Ownership And Handoff Fields
- [x] Approve `Workflow Owner`
- [x] Approve `Workflow Owner Assigned At`
- [x] Approve `Accepted By`
- [x] Approve `Accepted At`
- [x] Approve `Processing Signed By`
- [x] Approve `Processing Signed At`
- [x] Approve `Testing Signed By`
- [x] Approve `Testing Signed At`
- [x] Approve `Photography Signed By`
- [x] Approve `Photography Signed At`
- [x] Approve `Pre-Listing Reviewed By`
- [x] Approve `Pre-Listing Reviewed At`

#### Acceptance Gate And Qualification Fields
- [x] Approve `Qualification Notes`
- [x] Approve `Qualification Complete`
- [x] Approve `Unqualified Reason`

#### Customer-Submitted Reference Fields
- [x] Approve `Customer Cosmetic Notes`
- [x] Approve `Customer Functional Notes`
- [x] Approve `Customer Inclusion Notes`
- [x] Approve `Customer Submitted Photos Notes`

#### Internal Assessment Fields
- [x] Approve `Internal Cosmetic Notes`
- [x] Approve `Internal Functional Notes`
- [x] Approve `Internal Inclusion Notes`

#### Offer, Paid, And Allocation Fields
- [x] Approve `Offer Amount`
- [x] Approve `Paid Amount`
- [x] Approve `Confirmed Grand Total`
- [x] Approve `Allocation Mode`
- [x] Approve `Allocation Notes`

#### Lifecycle Fields
- [x] Approve `Workflow Status`
- [x] Approve `Awaiting Pre-Listing Review At`
- [x] Approve `Approved For Publish At`
- [x] Approve `Listed At`
- [x] Approve `Stale Listing At`
- [x] Approve `Stale Recovery Status`
- [x] Approve `Stale Recovery Notes`
- [x] Approve `Stale Recovery Updated At`
- [x] Approve `Relisted At`
- [x] Approve `Sold Ready To Ship At`
- [x] Approve `Shipment Follow-Through Notes`
- [x] Approve `Shipment Follow-Through Updated At`
- [x] Approve `Shipped At`

#### Workflow Status Model
- [x] Approve `Pending Review`
- [x] Approve `Unqualified`
- [x] Approve `Accepted - Awaiting Arrival`
- [x] Approve `Accepted - Arrived, Awaiting SKU`
- [x] Approve `Accepted - Arrived, Awaiting Missing Item`
- [x] Approve `Testing In Progress`
- [x] Approve `Photography In Progress`
- [x] Approve `Awaiting Pre-Listing Review`
- [x] Approve `Approved for Publish`
- [x] Approve `Listed, Shopify`
- [x] Approve `Listed, eBay`
- [x] Approve `Stale Listing, Shopify`
- [x] Approve `Stale Listing, eBay`
- [x] Approve `Sold - Ready to Ship`
- [x] Approve `Shipped`

#### Workflow Status History (Postgres only)
No new Airtable fields (decided 2026-12-18, issue #29). Every save that changes `Workflow Status` writes a row to the Postgres table `workflow_status_events` (`from_status`, `to_status`, `changed_at`, `changed_by`, `changed_by_email`) in the same transaction (`aws/src/db/workflowStatusEvents.ts`). Webhook and other system writes have no `changed_by`.
- Moving forward out of a stage sets that stage's complete fields to the latest time and user: Accepted - * → `Processing Signed At/By`, Testing → `Testing Signed At/By`, Photography → `Photography Signed At/By`, Awaiting Pre-Listing Review → `Pre-Listing Reviewed At/By`. Fields the save already sets are kept.
- Moving backward, or into or out of `Unqualified`, never sets or clears them.
- Reads add two derived, read-only fields from the latest event, only when it led to the current status: `Workflow Status Changed At` and `Workflow Status Changed By` (`aws/src/store/workflowStatusReadFields.ts`). They are never stored or written. Stage aging and "last touched" use them, and fall back to the stage signoff fields for records with no logged move. Until migration `0026` is applied, reads skip them.

#### Phase-1 Post-Sale Decisions
- [x] Approve `Post-Sale Outcome`
- [x] Approve `Post-Sale Outcome At`
- [x] Approve `Post-Sale Notes`
- [x] Approve `Refund Amount`
- [x] Approve `Refund Reason`
- [x] Approve `Return Received At`
- [x] Approve `Restock Disposition`
- [x] Approve `Post-Sale Outcome` values: `Cancelled`, `Refunded`, `Returned`, `Partial Refund`.
- [x] Approve `Restock Disposition` values: `Relist Candidate`, `Needs Re-Intake`, `Parts / Damaged`, `Archive Only`.
- [x] Approve keeping `Workflow Status` unchanged through `Shipped` while deriving post-sale visibility from the new fields.
- [x] Approve Post-Publish and Archive as the owning app surfaces for post-sale workflow and shipped lookup.
- [x] Approve that returned/refunded items must not auto-relist.
- [x] Approve repeated multi-event post-sale history as out of scope for phase 1.

#### Phase 3: Webhook Writeback And Post-Sale Order Tracking
- [x] Approve `Shopify Order ID`
- [x] Approve `Shopify Order Name`
- [x] Approve `Shopify Last Webhook Event ID`
- [x] Approve `Shopify Last Webhook At`
- [x] Approve `Shopify Last Webhook Event`
- [x] Approve `Shopify Sync Locked`

#### Workflow Logic Decisions
- [x] Approve the acceptance-gate requirements for moving from Lot 1 to Lot 2.
- [x] Approve deriving intake decision from `Workflow Status` instead of storing it as a separate field.
- [x] Approve handling manual-entry routing as an app-side creation choice instead of storing `Manual Entry Route` as a separate Airtable field.
- [x] Approve deriving next-team routing from `Workflow Status` plus incomplete stage signoffs instead of storing `Next Team` as a separate Airtable field.
- [x] Approve keeping stage signoff fields as explicit audit metadata instead of trying to derive them from status alone.
- [x] Approve allowing testing and photography to proceed concurrently after processing is complete.
- [x] Approve one-row-per-sellable-item as the record identity model.
- [x] Approve `Pick Up ID` as the grouping model.
- [x] Approve `Offer Amount` and `Paid Amount` as distinct values.
- [x] Approve equal split as the default grand-total allocation mode.
- [x] Approve manual override after allocation.
- [x] Approve the proposed backfill/normalization approach for existing rows.

### Proposed Airtable Fields For Approval

These are proposed additions or formalized workflow fields for `tbl0K0nFQL64jQMx8`. Do not implement any new Airtable field until the user explicitly approves it.

#### Workflow And Routing
- `Workflow Source`
	- Purpose: identify the external or operator source that created the row.
	- Suggested values: `JotForm`, `Manual Entry`.
	- Sample values: `JotForm`, `Manual Entry`.
	- Rule: set once at row creation and do not reuse it to describe current state or routing.
	- When to use it: use this when you need to answer "where did this row originate?"

#### Shopify Product Shipping Data
- `Shipping Weight`
	- Shopify mapping: native variant `inventoryItem.measurement.weight`, with the supported unit retained.
	- Bare canonical weight values retain the pounds default. Explicit variant fields take precedence; unsupported, conflicting or missing units are errors, not an omitted measurement. Explicit zero is preserved.
	- Flat drafts can recover a labeled leading legacy weight such as `70lbs (27x25x12)` when explicit weight fields are blank. Per-variant JSON weights remain independent; legacy record weight is not broadcast to all JSON variants.
- `Shipping Width`
	- Purpose: store the product's shipping width as a separate numeric value in inches.
	- Shopify mapping: product metafield `custom.shipping_width_inches` with type `number_decimal`.
- `Shipping Depth`
	- Purpose: store the product's shipping depth as a separate numeric value in inches.
	- Shopify mapping: product metafield `custom.shipping_depth_inches` with type `number_decimal`.
- `Shipping Height`
	- Purpose: store the product's shipping height as a separate numeric value in inches.
	- Shopify mapping: product metafield `custom.shipping_height_inches` with type `number_decimal`.
	- Compatibility: generated width/depth/height keys use `_inches`, while old Airtable source aliases still work. Existing non-`_inches` Shopify values are not deleted, overwritten, or migrated automatically. A separately approved copy uses the new target definitions/digests and can omit native weight entirely.
- `Shipping Dims`
	- Compatibility: retain as a legacy bundled source for existing rows; it is not the canonical representation for new records.
	- A leading labeled weight is excluded before the existing positional width/depth/height fallback. For `70lbs (27x25x12)`, the weight is not the width. Separate dimension fields take precedence.
	- These fields are product data only and are not used for automatic package or carrier-rate calculations.
- Native Shopify Packed product size
	- Intended alongside, not instead of, the custom dimension metafields. This is distinct from **Package when shipped alone**, which must remain unchanged.
	- Contains outer packed length, width, height, and an inch/centimeter unit. Confirm axis mapping from the source width/depth/height contract before writing; do not silently relabel width as length.
	- The inspected public API 2025-10 inventory/variant inputs do not expose these native dimensions. Current public `InventoryItemMeasurementInput` documentation lists weight and package ID only. Automatic native-size synchronization is blocked pending a supported write/readback path; custom metafields do not populate this control.
	- Shopify documents admin/CSV editing for Packed product size. A separately approved CSV workflow must supply all four packed-size columns or omit all four. Empty packed-size columns on a variant-data row clear saved size; setting `Requires shipping` to false also clears it. Do not use CSV as a silent fallback.
- `JotForm Submission ID`
	- Purpose: store the exact external JotForm submission identity for webhook idempotency, audit, and replay-safe updates.
	- Plain-language meaning: this is the source submission id that came from JotForm itself; it is separate from workflow grouping so replay/idempotency remains stable even when pickup grouping changes later.
	- Example: one JotForm submission creates three sellable rows. All three rows carry their own per-slot `JotForm Submission ID` values (for example `sub-123-slot1`, `sub-123-slot2`, `sub-123-slot3`) and are initially grouped through `Pick Up ID` seeding.
	- Suggested format: exact JotForm submission id as delivered by the JotForm API.
	- Sample values: `6132456789012345678`, `6132456789012345689`.
	- Rule: set at creation for `Workflow Source = JotForm` rows and do not mutate it later. Manual-entry rows should leave it blank.
	- When to use it: use this when you need to answer "which exact JotForm submission created or last synced this workflow row?"
- `Pick Up ID`
	- Purpose: group item rows for workflow handling.
	- Plain-language meaning: if multiple rows should move together, they share the same `Pick Up ID`.
	- Example: one seller submits three items in one intake. The workflow seeds `Pick Up ID` from the submission identity so the rows group together immediately; if physical arrivals later split across separate handoffs, operators can update `Pick Up ID` to match each real-world batch.
	- Suggested format: stable pickup or arrival key such as `PU-20260507-001`.
	- Sample values: `PU-20260507-001`, `PU-20260507-JOHNSMITH`, `ARR-2026-05-07-02`, `PICKUP-NYC-20260507-AM`.
	- Rule: use only when items share a real-world pickup or arrival event. Leave blank for standalone intake rows that are not part of a pickup group.
	- When to use it: use this when you need to answer "which rows physically arrived together?"
- `Trash Status`
	- Purpose: distinguish active trash, restored items, and permanently deleted candidates.
	- Suggested values: `Active Trash`, `Restored`, `Ready for Deletion`.
	- Sample values: `Active Trash`, `Restored`, `Ready for Deletion`.
	- Rule: only use when `Workflow Status` is `Unqualified` or the row is being restored from that state.
	- When to use it: use this when you need to answer "what stage is this row in inside the trash workflow?"

#### Workflow Ownership And Handoffs
- `Workflow Owner`
	- Purpose: record the current accountable operator for queue follow-through when the team wants ownership beyond signoff timestamps.
	- Rule: optional for any active workflow row; overwrite when ownership changes and clear it when the row returns to an unowned shared queue.
- `Workflow Owner Assigned At`
	- Purpose: capture when the current workflow owner was assigned.
	- Rule: paired with `Workflow Owner`; update it when ownership changes and clear it when `Workflow Owner` is cleared.
- `Accepted By`
	- Rule: required when `Workflow Status` first enters the accepted workflow family.
- `Accepted At`
	- Rule: timestamp paired with `Accepted By`; do not use it for physical arrival time.
- `Processing Signed By`
	- Rule: set when processing is completed and the record is handed off out of processing. Do not overwrite for later stages.
- `Processing Signed At`
	- Rule: paired timestamp for `Processing Signed By`.
- `Testing Signed By`
	- Rule: set when testing is completed, whether or not photography is already complete. Do not overwrite for later stages.
- `Testing Signed At`
	- Rule: paired timestamp for `Testing Signed By`.
- `Photography Signed By`
	- Rule: set when photography is completed, whether or not testing is already complete.
- `Photography Signed At`
	- Rule: paired timestamp for `Photography Signed By`.
- `Pre-Listing Reviewed By`
	- Rule: set when pre-listing review is completed and the record enters `Approved for Publish`.
- `Pre-Listing Reviewed At`
	- Rule: paired timestamp for `Pre-Listing Reviewed By`.

#### Acceptance Gate And Intake Qualification
- `Qualification Notes`
	- Purpose: capture the required qualifying information recorded before acceptance to Lot 2.
	- Rule: use for narrative notes or missing-detail follow-up, not for the pass/fail decision itself.
- `Qualification Complete`
	- Purpose: boolean gate indicating the required qualifying information has been supplied.
	- Rule: this is the gate field the workflow checks before allowing accepted records into Lot 2.
- `Unqualified Reason`
	- Purpose: capture why the intake was routed to trash.
	- Rule: required when `Workflow Status` is `Unqualified`.

#### Customer-Submitted Reference Layer
- `Customer Cosmetic Notes`
- `Customer Functional Notes`
- `Customer Inclusion Notes`
- `Customer Submitted Photos Notes`
	- Purpose: preserve customer-origin information separately from staff assessment.

#### Internal Assessment Layer
- `Internal Cosmetic Notes`
- `Internal Functional Notes`
- `Internal Inclusion Notes`
	- Purpose: separate internal assessment values from customer-origin data.

#### Workflow Stage Cosmetic Notes
- `Testing Cosmetic Notes`
- `Photography Cosmetic Notes`
	- Purpose: keep stage-owned cosmetic findings distinct so testing and photography can each record and review their own notes without overwriting the other stage.

#### Offer, Paid, And Allocation
- `Offer Amount`
	- Purpose: item-level offer amount proposed to the seller.
	- Rule: editable during intake review and may differ from final paid value.
- `Paid Amount`
	- Purpose: item-level final paid amount when distinct from the offer.
	- Rule: leave blank until finalized if the seller has not yet been paid or if the final amount is not confirmed.
- `Confirmed Grand Total`
	- Purpose: submission-level grand total used to allocate value across items.
	- Rule: use only when multiple items share one negotiated total.
- `Allocation Mode`
	- Suggested values: `Equal Split`, `Manual Override`.
	- Rule: describes how `Confirmed Grand Total` was distributed across grouped items.
- `Allocation Notes`
	- Purpose: explain overrides or exceptions.
	- Rule: optional unless `Allocation Mode` is `Manual Override`.

#### Status And Lifecycle
- `Workflow Status`
	- Purpose: explicit workflow state separate from marketplace-specific listing state if needed.
	- Rule: this is the authoritative current-state field for the operational workflow.
	- Sample values: `Pending Review`, `Accepted - Awaiting Arrival`, `Testing In Progress`, `Photography In Progress`, `Approved for Publish`, `Listed, Shopify`, `Sold - Ready to Ship`.
	- When to use it: use this when you need to answer "where is this item right now in the operational workflow?"
- `Awaiting Pre-Listing Review At`
	- Rule: set when a record first enters `Awaiting Pre-Listing Review`.
- `Approved For Publish At`
	- Rule: set when a record first enters `Approved for Publish`.
- `Listed At`
	- Rule: set when the item is first listed on any marketplace.
- `eBay Published At`
	- Purpose: capture the first successful eBay publish timestamp on the workflow row.
	- Rule: set only by eBay publish writeback; do not use it for Shopify publish timing.
- `eBay Offer ID`
	- Purpose: persist the eBay offer identifier returned by the publish flow.
	- Rule: set only from successful eBay publish responses; treat as system-owned metadata.
- `eBay Listing ID`
	- Purpose: persist the eBay listing identifier returned when the offer becomes live.
	- Rule: set only from successful eBay publish responses; treat as system-owned metadata.
- `Stale Listing At`
	- Rule: set when an active listing crosses the stale threshold.
- `Sold Ready To Ship At`
	- Rule: set when the sold item enters the shipping-prep queue.
- `Shipped At`
	- Rule: set when shipment is complete.

#### Post-Sale Outcomes
- `Post-Sale Outcome`
	- Purpose: capture the first approved phase-1 post-sale exception without changing `Workflow Status`.
	- Allowed values: `Cancelled`, `Refunded`, `Returned`, `Partial Refund`.
	- Rule: use for the first outcome only; repeated event history is out of scope for phase 1.
- `Post-Sale Outcome At`
	- Purpose: timestamp when the post-sale exception was first recorded.
	- Rule: set once when `Post-Sale Outcome` is first recorded.
- `Post-Sale Notes`
	- Purpose: hold short narrative context for the exception or follow-up.
- `Refund Amount`
	- Purpose: store the refunded dollar amount when the item was refunded or partially refunded.
- `Refund Reason`
	- Purpose: explain why the refund was issued.
- `Return Received At`
	- Purpose: timestamp when a returned item physically came back in.
- `Restock Disposition`
	- Purpose: record how a returned or otherwise exception-handled item should be handled after review.
	- Allowed values: `Relist Candidate`, `Needs Re-Intake`, `Parts / Damaged`, `Archive Only`.
	- Rule: keep the disposition separate from marketplace relist logic; returned or refunded items must not auto-relist.

#### Phase-1 Post-Sale Operating Rules
- The authoritative record remains one Airtable row per sellable item.
- `Workflow Status` remains the lifecycle field through `Shipped`; post-sale outcomes are stored in the approved post-sale fields instead of inventing new workflow statuses.
- Post-Publish is the active operator surface for post-sale handling after publish, and Archive is the shipped lookup/reference surface once active follow-through is done.
- `Cancelled`, `Refunded`, `Returned`, and `Partial Refund` are single-outcome phase-1 values, not a repeated event-history model.
- `Relist Candidate` is a manual restock decision only. It does not auto-relist the row, and returned/refunded items must still be reviewed manually before any future listing work.
- No new top-level post-sale page family is required for phase 1.

#### Phase 3: Webhook Writeback And Post-Sale Order Tracking

These fields enable webhook-driven Airtable writes and cross-marketplace order tracking for post-sale outcomes (refunds/cancellations).

Current implemented boundary:
- Shopify webhook writeback currently auto-populates Shopify order tracking fields plus `Cancelled`, refund outcomes, conservative `Returned`, and dispute-note enrichment.
- eBay webhook writeback currently auto-populates eBay audit fields plus `Cancelled` and refund outcomes for supported order events.
- Refund webhooks can auto-populate `Refund Amount` / `Refund Reason` when those values are present and can infer `Partial Refund` when the row already has a larger `Paid Amount`.
- Shopify `returns/process` can auto-populate `Return Received At` and set `Post-Sale Outcome = Returned` when no earlier post-sale outcome exists.
- Shopify dispute webhooks can seed `Post-Sale Notes` when blank, but they do not auto-set a post-sale outcome because the approved field model has no dispute-specific outcome value.
- Existing manual values remain authoritative: webhook enrichment does not overwrite an existing `Post-Sale Outcome`, `Refund Amount`, or `Refund Reason`.
- eBay `Returned` and `Return Received At` remain manual post-sale follow-through fields in the current implementation.
- Once `Post-Sale Outcome` is set, later webhook events may update audit metadata but do not overwrite the stored outcome.
- Cross-channel close is currently scoped to Shopify `orders/paid` -> eBay close attempts and sale-confirming eBay order events currently mapped in the handler (`order.created`) -> Shopify close attempts.

##### Shopify Order Tracking Fields
- `Shopify Order ID`
	- Purpose: persist the Shopify order identifier from `orders/paid` webhooks so future `refunds/create` and `orders/cancelled` events can be matched back to the authoritative row even if the original product_id match is unavailable.
	- Suggested format: numeric Shopify order ID as delivered by Shopify API.
	- Sample values: `4700987949`, `4701048392`.
	- Rule: set automatically by `orders/paid` webhook writeback; treat as system-owned metadata.
	- When to use it: fallback row matching when refund/cancel events arrive and product_id is not available.

- `Shopify Order Name`
	- Purpose: human-readable reference for the Shopify order (e.g., `#1001`) to support audit trails and manual troubleshooting.
	- Suggested format: exactly as returned by Shopify API (normally `#NNNN`).
	- Sample values: `#1001`, `#1002`.
	- Rule: set automatically by `orders/paid` webhook writeback; read-only audit field.

- `Shopify Last Webhook Event ID`
	- Purpose: store the `x-shopify-event-id` header value for idempotency; prevents duplicate writes if Shopify retries the same webhook.
	- Suggested format: exactly as delivered in the `x-shopify-event-id` header.
	- Sample values: `1234567890-abc123def`, `1234567890-xyz789uvw`.
	- Rule: updated on every successful webhook write; used to skip duplicate events.
	- When to use it: detect and skip retried events with identical event IDs.

- `Shopify Last Webhook At`
	- Purpose: audit timestamp for the most recent Shopify webhook write to this row.
	- Suggested format: ISO 8601 timestamp.
	- Sample values: `2026-06-01T12:00:00.000Z`, `2026-06-02T13:30:45.000Z`.
	- Rule: updated on every successful webhook write; treat as system-owned audit metadata.

- `Shopify Last Webhook Event`
	- Purpose: audit trail of which webhook topic last touched this row (e.g., `orders/paid`, `refunds/create`, `orders/cancelled`).
	- Suggested values: `orders/paid`, `orders/cancelled`, `refunds/create`.
	- Rule: updated on every successful webhook write; helps trace post-sale event sequences.

- `Shopify Sync Locked`
	- Purpose: manual override to prevent webhook writeback on this row, mirroring the existing `eBay Sync Locked` pattern.
	- Suggested values: `true`, `false`, or blank (default = not locked).
	- Rule: when true/locked, webhook handlers skip automatic updates and return `{received:true, skipped:true, locked:true}`.
	- When to use it: temporarily hold a row while manual intervention or review is in progress.

##### Current Population Rules For Approved Post-Sale Fields
- `Post-Sale Outcome`
	- Automatically populated today for webhook-driven `Cancelled` plus refund outcomes.
	- `Partial Refund` can be inferred when a refund webhook provides an amount smaller than the row's `Paid Amount`.
	- Shopify `returns/process` can now set `Returned` when no earlier post-sale outcome exists.
- `Refund Amount`
	- Auto-populated when a supported refund webhook provides a refund amount and the row does not already have a manual value.
- `Refund Reason`
	- Auto-populated when a supported refund webhook provides a reason/note and the row does not already have a manual value.
- `Return Received At`
	- Auto-populated today for Shopify `returns/process` when no earlier post-sale outcome exists; otherwise operators still enter it manually when needed.

### Proposed Workflow Statuses And Allowed Transitions

#### Intake And Parking Lots
- `Pending Review`
	- Shared Lot 1 intake status for new JotForm submissions and manual entries routed to Lot 1.
	- Example use: newly submitted JotForm camera kit waiting for purchasing review.
- `Unqualified`
	- Routed to trash.
	- Example use: intake rejected because condition or value does not meet requirements.
- `Accepted - Awaiting Arrival`
	- Accepted and routed to Lot 2 before item receipt.
	- Example use: seller accepted the offer, but the item has not physically arrived yet.
- `Accepted - Arrived, Awaiting SKU`
	- Arrived but not yet fully processed into SKU workflow.
	- Example use: item received at the shop and waiting for processing/SKU assignment.

- `Accepted - Arrived, Awaiting Missing Item`
	- Main unit present but waiting on missing included item such as a box or remote.
	- Example use: camera body arrived, but the promised battery grip is still missing.

#### Processing
- `Testing In Progress`
	- Processing is complete and testing is the active specialist stage.
	- Example use: SKU assigned, and the testing team is validating functionality before photography begins.
- `Photography In Progress`
	- Testing is complete and photography is the active specialist stage.
	- Example use: testing is signed off, and the photo team is shooting the final asset set before listing review.
- `Awaiting Pre-Listing Review`
	- Testing and photography are both complete, and the item is queued for listing-team review.
	- Example use: all required photos are uploaded, testing is signed off, and listing review is next.

#### Listing Prep And Publish
- `Approved for Publish`
	- Example use: reviewer approved pricing and content; item can move into marketplace listing flow.
- `Listed, Shopify`
	- Example use: item is live on Shopify.
- `Listed, eBay`
	- Example use: item is live on eBay.
- `Stale Listing, Shopify`
	- Example use: Shopify listing has aged past the stale threshold and needs listing-team attention.
- `Stale Listing, eBay`
	- Example use: eBay listing has aged past the stale threshold and needs listing-team attention.

#### Fulfillment
- `Sold - Ready to Ship`
	- Example use: item sold and is now in the shipping-prep queue.
- `Shipped`
	- Example use: package has left the building and fulfillment is complete.

### Proposed Derived Intake Decision Rule

Do not store `Intake Decision` as a separate Airtable field. Derive it from `Workflow Status` when needed in the app or in Airtable formulas/views.

- `Pending Review` -> `Pending`
- `Unqualified` -> `Unqualified`
- `Accepted - Awaiting Arrival` -> `Accepted`
- `Accepted - Arrived, Awaiting SKU` -> `Accepted`
- `Accepted - Arrived, Awaiting Missing Item` -> `Accepted`
- `Testing In Progress` -> `Accepted`
- `Photography In Progress` -> `Accepted`
- `Awaiting Pre-Listing Review` -> `Accepted`
- `Approved for Publish` -> `Accepted`
- `Listed, Shopify` -> `Accepted`
- `Listed, eBay` -> `Accepted`
- `Stale Listing, Shopify` -> `Accepted`
- `Stale Listing, eBay` -> `Accepted`
- `Sold - Ready to Ship` -> `Accepted`
- `Shipped` -> `Accepted`

Rule summary:
- `Pending Review` means the intake decision is still `Pending`.
- `Unqualified` means the intake decision is `Unqualified`.
- Every later valid workflow status implies the intake decision was `Accepted`.

### Proposed Manual Entry Routing Rule

Do not store `Manual Entry Route` as a separate Airtable field. Treat it as an app-side choice made on the manual-entry page that determines the row's initial workflow state.

- Manual entry (Create Intake Item) creates a row with `Workflow Source = Manual Entry`, already accepted: initial `Workflow Status = Accepted - Awaiting Arrival`, `Qualification Complete` set, and Accepted By / Accepted At stamped (#30).
- JotForm webhook ingestion creates a row with `Workflow Source = JotForm` and initial `Workflow Status = Pending Review`.
- Manual entry sent directly to Parking Lot arrival-stage handling creates a row with `Workflow Source = Manual Entry` and an initial accepted workflow status such as `Accepted - Awaiting Arrival`.
- After creation, the workflow should rely on `Workflow Status`, not a separate stored route field, to determine where the item currently belongs.

### Proposed Derived Next-Team Routing Rule

Do not store `Next Team` as a separate Airtable field. Derive it from `Workflow Status` in the app when routing in-app notifications, queue actions, and handoff prompts.

- `Pending Review` -> `Purchasing`
- `Accepted - Awaiting Arrival` -> `Processing`
- `Accepted - Arrived, Awaiting SKU` -> `Processing`
- `Accepted - Arrived, Awaiting Missing Item` -> `Processing`
- `Testing In Progress` -> `Testing`
- `Photography In Progress` -> `Photography`
- `Awaiting Pre-Listing Review` -> `Listing`
- `Approved for Publish` -> `Listing`
- `Listed, Shopify` -> none
- `Listed, eBay` -> none
- `Stale Listing, Shopify` -> `Listing`
- `Stale Listing, eBay` -> `Listing`
- `Sold - Ready to Ship` -> `Shipping`
- `Shipped` -> none
- `Unqualified` -> none

Rule summary:
- The app should compute the next operational team from the current workflow state.
- If a future exception path needs custom routing, handle it in app logic rather than introducing a generic `Next Team` field by default.

### Proposed Transition Guards
- `Pending Review` -> `Accepted - Awaiting Arrival`
	- Requires: qualifying information complete, accepted-by metadata captured.
- `Pending Review` -> `Unqualified`
	- Requires: unqualified reason captured.
- `Accepted - Awaiting Arrival` -> `Accepted - Arrived, Awaiting SKU`
	- Requires: item arrival confirmed.
- `Accepted - Arrived, Awaiting SKU` -> `Testing In Progress`
	- Requires: processing-stage completion, SKU assigned, processing signoff captured.
- `Testing In Progress` -> `Photography In Progress`
	- Requires: testing completion and testing signoff captured.
- `Photography In Progress` -> `Awaiting Pre-Listing Review`
	- Requires: photo-stage completion, required uploads present, inclusion confirmations complete, and photography signoff captured.
- `Awaiting Pre-Listing Review` -> `Approved for Publish`
	- Requires: pre-listing review completion, reviewer/pricing confirmation captured.

### Proposed Acceptance-Gate Requirements For Parking Lot Arrival-Stage Routing
An item may move from Parking Lot review into the accepted workflow and Parking Lot arrival-stage handling only when all of the following are true:

- `Workflow Status` is transitioning from `Pending Review` to an accepted status, normally `Accepted - Awaiting Arrival`.
- `Qualification Complete` is true.
- `Accepted By` is populated.
- `Accepted At` is populated.
- At least one pricing path is present:
	- `Offer Amount` is populated, or
	- `Paid Amount` is populated, or
	- the submission is explicitly using grouped-total allocation with `Confirmed Grand Total`.
- If the intake creates multiple sellable rows from one submission, `Pick Up ID` is seeded consistently so all rows are grouped together.
- If the accepted items are tied to a real-world pickup or arrival batch, `Pick Up ID` is populated before or at arrival handling.

The workflow must block Parking Lot arrival-stage routing when any of the following are true:

- `Qualification Complete` is false or blank.
- `Accepted By` is missing.
- `Accepted At` is missing.
- No offer, paid value, or confirmed grouped total has been recorded.
- A multi-item accepted submission does not yet have a `Pick Up ID`.

The workflow must route to trash instead of accepted Parking Lot arrival-stage handling when all of the following are true:

- `Workflow Status` is set to `Unqualified`.
- `Unqualified Reason` is populated.
- `Trash Status` is set to `Active Trash` unless the row is immediately being restored or permanently deleted through a controlled cleanup action.

Operational notes:

- Passing the acceptance gate does not mean testing or photography has started; it only means the record is approved to enter the accepted workflow.
- If testing and photography later run concurrently, that does not change the Lot 1 acceptance requirements.
- App-side routing may still decide which downstream team sees the item first, but only after the gate above passes.

### Proposed Record Identity Strategy
- One Airtable row per sellable item.
- `Pick Up ID` ties together physically related or manually grouped intake records.
- The Airtable row id remains the authoritative per-item id used by app routes and deep links.
- Queue/detail pages are grouped by `Pick Up ID`, and actions ultimately resolve to one or more authoritative row ids.

### Proposed Offer Amount Vs Paid Amount Behavior
- `Offer Amount` is the proposed value communicated during intake review.
- `Paid Amount` is the final settled value when different from the offer.
- If no distinct paid value exists yet, `Paid Amount` may remain blank until finalized.
- Intake review UI should support editing both values per item.

### Proposed Grand-Total Allocation Rules
- `Confirmed Grand Total` applies at the grouped-submission level.
- Default allocation mode is `Equal Split` across all active item rows in the group.
- Staff may switch to `Manual Override` and edit item-level values directly.
- Allocation must remain editable after the initial split.

### Proposed Backfill And Normalization Approach
Backfill and normalization must follow these rules:

- Do not mutate existing rows blindly or apply a bulk rewrite to the table without classification first.
- Classify each existing row into one of three buckets before writing workflow fields:
	- `Active Workflow Candidate`
		- A row that is already part of current intake, processing, listing, or fulfillment work and needs workflow fields to remain operable.
	- `Historical Inventory Record`
		- A row that represents older inventory or historical data that should remain readable but does not need to be forced into the new workflow.
	- `Needs Manual Review`
		- A row with incomplete, conflicting, or ambiguous data that cannot be safely normalized automatically.

Rows classified as `Active Workflow Candidate` may receive only the minimum backfill needed to support the approved workflow model:

- `Workflow Source` only when the origin can be determined with high confidence.
- `Workflow Status` only when the current operational stage can be inferred safely from existing data.
- `Pick Up ID` only when the physical pickup/arrival grouping is already known or can be reconstructed with high confidence.
- Required lifecycle or signoff timestamps only when there is an authoritative existing timestamp or event source.

Rows classified as `Historical Inventory Record` must not be forced through the new workflow. For those rows:

- Preserve existing values as-is.
- Leave new workflow fields blank unless a field is required for harmless read-only filtering or reporting.
- Do not fabricate grouped ids, pickup ids, signoff metadata, or review timestamps.

Rows classified as `Needs Manual Review` must not be auto-normalized into an accepted or downstream workflow state. For those rows:

- Leave uncertain workflow fields blank.
- Avoid assigning `Workflow Status` beyond a safe placeholder only if the app requires one for visibility.
- Surface them to a manual-review queue, report, or controlled cleanup pass before any workflow automation depends on them.

The workflow must block backfill writes when any of the following are true:

- The source or current operational stage cannot be inferred with high confidence.
- Multiple candidate submission groups or pickup groups are possible.
- Existing dates or review metadata conflict with each other.
- The row appears to be closed historical inventory rather than an active workflow record.

Operational notes:

- Prefer additive backfill over destructive normalization.
- Preserve original data whenever a workflow field cannot be inferred safely.
- It is acceptable for some historical rows to remain partially unnormalized if that is safer than inventing workflow history.
- The purpose of backfill is to make active work operable, not to rewrite the historical truth of the table.
