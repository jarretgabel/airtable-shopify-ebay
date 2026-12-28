# Used Gear Workflow Operator Guide

This guide is the day-to-day reference for operators using the in-app used-gear workflow. It is organized page first, then by the major modules on that page, so the fastest question stays clear: which page owns the job you are trying to do?

## Primary Navigation Order

- Workflow surfaces follow `Intake > Processing > Listings > Post-Publish > Archive` in the app shell.
- Use Intake for qualification, trash decisions, arrival routing, and manual-entry creation.
- Use Processing for the Workflow Hub plus dedicated Testing and Photography work discovery and form completion.
- Use Listings for final readiness review, approve-for-publish work, channel visibility, and record context once the item reaches listing-phase ownership.
- Use Post-Publish for live listing lifecycle follow-through plus post-sale exception handling after the item is already published.
- Use Archive for shipped lookup and completed post-sale reference after fulfillment is done.
- Utility pages such as User Guide, Market Research, JotForm, Image Lab, Settings, Notifications, and User Management sit outside the main operational lane.

## End-To-End Workflow

1. Intake arrives as a Quote Request (the stereobuyers.com form, stored as JotForm) or a Manual Entry (Create Intake Item).
2. Quote Requests start in Pending Review on the Quote Requests page, which decides whether they qualify into workflow or move to its Trash view. Manual Entries are approved on entry and start at Accepted - Awaiting Arrival in Parking Lot.
3. Parking Lot holds accepted gear until it arrives and has its SKU; each item is updated on its intake form.
4. Workflow Hub handles active-stage triage, shared routing, and blocker cleanup.
5. Testing Queue plus the Testing record page complete hands-on signoff.
6. Photography Queue plus the Photos record page complete image work and handoff.
7. Listings handles final pricing, note review, approve-for-publish work, and listing-phase record context.
8. Shopify Products and eBay are read-only snapshot views after listing work is prepared.
9. Post-Publish handles stale listings, sold-ready follow-through, shipment completion, and active post-sale exception handling.
10. Archive holds completed shipped lookup plus post-sale reference once the item no longer needs active follow-through.

## Phase-1 Post-Sale Operator Path

- Ownership:
  - Post-Publish owns active post-sale work for listed, sold-ready, and newly shipped items.
  - Archive owns shipped lookup and completed-item reference once active handling is done.
  - Listings may still show record context, but it does not own the post-sale workflow.
- Record model:
  - keep one authoritative record per sellable item
  - keep `Workflow Status` unchanged through `Shipped`
  - store post-sale outcomes separately from `Workflow Status`
- Approved phase-1 fields:
  - `Post-Sale Outcome`
  - `Post-Sale Outcome At`
  - `Post-Sale Notes`
  - `Refund Amount`
  - `Refund Reason`
  - `Return Received At`
  - `Restock Disposition`
- Allowed `Post-Sale Outcome` values:
  - `Cancelled`
  - `Refunded`
  - `Returned`
  - `Partial Refund`
- Allowed `Restock Disposition` values:
  - `Relist Candidate`
  - `Needs Re-Intake`
  - `Parts / Damaged`
  - `Archive Only`
- Operator handling rules:
  - `Cancelled`: record the outcome on the same authoritative row, add notes if needed, and keep the row out of relist flow.
  - `Refunded` or `Partial Refund`: record the outcome on the same row from Post-Publish or Archive, capture `Refund Amount`, `Refund Reason`, and operator notes, and do not auto-relist.
  - `Returned`: record the outcome, capture `Return Received At`, then choose a manual `Restock Disposition`.
  - `Relist Candidate`: treat this as a manual disposition only after post-sale review. Returned or refunded items must not auto-relist.
  - repeated multi-event history is out of scope for this phase, so operators should keep the first approved outcome on the row instead of trying to build a separate event log.
- Current webhook automation boundary:
  - A confirmed sale (Shopify `ORDERS_PAID` or an eBay `order.*` sale event) keeps the Shopify product instead of deleting it: stock is set to 0, overselling is denied and the product is tagged `sold-archive`, which moves it into the `Sold Archive` collection. A Shopify sale also withdraws the eBay offer. Only single-unit items are automated; multi-unit or untracked products are left alone and noted in `Shopify Close Result` for you to review. Refunds, cancellations and returns never restock or untag a product.
  - To relist a sold item, first remove the `sold-archive` tag in Shopify; until then **Update Shopify** is refused with a clear message so it cannot restock or untag the sold item. The manual **Take Down** button still deletes the Shopify product.
  - These sale actions only run once the webhooks are registered and deployed; if a Shopify or eBay step fails temporarily the platform redelivers the event, and permanent failures appear in the record's close-result field.
  - Shopify `orders/cancelled` and eBay `order.cancelled` can automatically set `Cancelled` when the webhook matches the authoritative row and the row is not sync-locked.
  - Shopify `refunds/create` and eBay `order.refunded` can automatically populate `Refund Amount` / `Refund Reason` when the payload provides them and the row is not sync-locked.
  - Refund webhooks can automatically infer `Partial Refund` when the webhook supplies a refund amount that is smaller than the row's `Paid Amount`; otherwise they fall back to `Refunded`.
  - Shopify `returns/process` can automatically set `Returned` and `Return Received At` when the webhook matches the authoritative row and no earlier post-sale outcome has already claimed the row.
  - Shopify dispute webhooks (`disputes/create`, `disputes/update`) are accepted and audited; they can seed `Post-Sale Notes` when blank, but they do not force a post-sale outcome because the approved workflow model has no dispute-specific outcome value.
  - Existing manual values remain authoritative: once `Post-Sale Outcome` is set, later webhook events update audit metadata but do not replace the stored outcome, and existing `Refund Amount` / `Refund Reason` values are not overwritten.
  - eBay `Returned` and `Return Received At` follow-through is still operator-managed; current eBay webhook handling does not populate them.
  - Webhook automation follows the same first-outcome rule as the manual workflow: once `Post-Sale Outcome` is set, later webhook events update audit metadata but do not replace the stored outcome.
  - Manual override options:
    - edit the post-sale fields directly after the webhook write; later webhook deliveries will not overwrite existing outcome or refund-detail fields
    - use `Shopify Sync Locked` or `eBay Sync Locked` to block automatic webhook writes on a row that needs manual handling
  - Cross-channel close now only runs for sale-confirming events: Shopify `orders/paid` attempts to close the matching eBay listing, and eBay sale-confirming order events currently mapped in the handler (today: `order.created`) can attempt to close the matching Shopify product.
  - Webhook automation scripts exist for the supported surfaces: use `npm run shopify:webhooks:register` / `npm run shopify:webhooks:delete`, `npm run ebay:webhooks:register` / `npm run ebay:webhooks:delete`, and `npm run jotform:webhooks:register` / `npm run jotform:webhooks:delete` when the matching callback base and credentials are configured.

## Page And Module Reference

### Dashboard
- Purpose:
  - see backlog, pressure points, and action shortcuts across the operation
- Modules:
  - Overview KPIs
  - Actions shortcuts
  - Insights cards
- Use it for:
  - deciding which queue or workflow page owns the next intervention
  - spotting intake, workflow, listings, or post-publish pressure before opening a record

### User Guide
- Purpose:
  - explain the workflow by role, page, and module without adding extra chrome to the operational pages
- Modules:
  - workflow lane map
  - role quick start
  - page-by-page reference cards
  - quick answers
- Use it for:
  - figuring out where a job belongs before you open a queue or record
  - clarifying ownership between intake, workflow, listings, and post-publish pages

### Raw Form Feed (from Quote Requests)
- Purpose:
  - show the raw source-feed intake submissions as reference data
- Modules:
  - live submissions list
  - expanded answer detail
- Use it for:
  - verifying seller-provided source data before or during review
  - checking the original intake context without turning JotForm into the operational decision page

### Create Intake Item (from Parking Lot)
- Purpose:
  - create or correct intake rows inside the app when the work did not start from the quote form
- Modules:
  - manual intake form
  - new items are approved on entry and start at Accepted - Awaiting Arrival; move them on with the Workflow Status dropdown
  - when editing an item: Review (Qualification Notes, Storage Location, Retail Price), Send to Trash with a reason, and Restore or Delete Permanently for items in Trash
  - Pricing: grand total, allocation, and Offer and Paid for the item and the rest of its pickup set (items sharing the Pick Up ID), saved with Save Prices
- Use it for:
  - phone deals, repeat customers, or accepted arrival-stage edits
  - capturing seller-reference notes, grouping IDs, and qualification context cleanly before downstream work

### Quote Requests
- Purpose:
  - qualify new quote requests and decide whether they continue or stop
- Modules:
  - Pending Review | Trash switch
  - pending review list, with pickup sets (items sharing a Pick Up ID) collapsed into one row
  - Open Review opens the item's intake form; a pickup set opens on its first item
  - Trash view: rejected items; open one to Restore it or Delete Permanently (this replaces the Trash Review page; old Trash Review links open it)
- Use it for:
  - accepting a request or sending it to Trash from its intake form
  - pricing a pickup set from the intake form's Pricing section
  - restoring a trashed item (then pick a Workflow Status to re-qualify), or deleting it permanently

### Parking Lot
- Purpose:
  - hold accepted gear until it is delivered, has its SKU and has no missing items
- Modules:
  - Awaiting Arrival, Awaiting SKU and Awaiting Missing Item rows
  - each row opens its intake form (SKU, Arrival Date, Workflow Status)
  - Create Intake Item button
- Use it for:
  - arrival routing
  - missing-item follow-up

### Workflow Hub
- Purpose:
  - triage active operational rows that still belong to workflow rather than listing follow-through
- Modules:
  - workflow bar with filters and saved views
  - progress queue
  - record links into deeper operational pages
- Use it for:
  - active-stage routing
  - blocker cleanup
  - cross-stage handoff visibility
- Do not use it for:
  - final publish review
  - live listing stale or shipping follow-through

### Testing Queue
- Purpose:
  - discover rows that are ready for hands-on testing work
- Modules:
  - filterable queue list
  - handoff actions into Testing or operational context
- Use it for:
  - triage and work discovery
  - sharing one exact testing workset through the URL

### Testing
- Purpose:
  - complete the actual hands-on testing work for one row
- Modules:
  - testing form fields
  - record-level workflow context
- Use it for:
  - capturing findings, issue notes, and testing signoff
  - sending the item forward with clear usable notes: pick the next stage in **Workflow Status**

### Photography Queue
- Purpose:
  - discover rows that are ready for image work
- Modules:
  - filterable queue list
  - grouped submission visibility
  - handoff actions into Photos or operational context
- Use it for:
  - planning image work
  - keeping grouped items together while handing off a specific filtered workset

### Photos
- Purpose:
  - complete the actual image work for one row
- Modules:
  - photos form fields
  - record-level handoff context
- Use it for:
  - marking photography complete: pick the next stage in **Workflow Status**
  - leaving clean handoff notes before Listings review

### Listings
- Purpose:
  - own final listing review, approve-for-publish work, and listing-phase record context
- Modules:
  - combined listings queue with shared search and filters
  - selected record page with Shared, Shopify, and eBay sections
  - workflow summary, actions, blocker state, and payload visibility
- Use it for:
  - `Awaiting Pre-Listing Review`
  - final pricing and note review before publish
  - listing-phase audit and read-only post-sale context once the item reaches Listings ownership

### Post-Publish
- Purpose:
  - own live listing lifecycle follow-through and active post-sale exception handling after publish
- Modules:
  - bucket sections for Active Listings, Stale Listings, and Sold Ready To Ship
  - shared search and sort toolbar
  - per-row lifecycle actions plus access into the operational record for post-sale fields
- Use it for:
  - stale follow-up
  - taking down eligible Shopify and eBay listings together from the operational record and returning the item to Ready to List (`Awaiting Pre-Listing Review`)
  - sold-ready handoff
  - shipment completion
  - recording `Cancelled`, `Refunded`, `Returned`, and manual restock disposition follow-through on the authoritative row
- Note:
  - use the operational record from this page when the post-sale work needs the approved phase-1 fields and notes; do not create a separate post-sale page family
  - a load error does not mean there are no listings. Use **Retry post-publish queue** to reload; stage-empty guidance is shown only after a successful read
  - refresh failures hide unverified queue results until retry succeeds. Search with no matches is different from an empty queue; clear the search before concluding a listing is missing
  - Post-Publish uses a lightweight lifecycle read rather than loading every inventory field. Listed rows retain the existing 45-day active/stale boundary; shipped rows belong in Archive

### Archive
- Purpose:
  - own shipped lookup and completed post-sale reference after active follow-through is complete
- Modules:
  - completed shipments section
  - shared search and sort toolbar
- Use it for:
  - shipped history lookup
  - reviewing completed post-sale outcomes on already-shipped rows
  - confirming whether a returned item ended in `Relist Candidate`, `Needs Re-Intake`, `Parts / Damaged`, or `Archive Only`
- Note:
  - Archive is reference-first; if an item still needs active follow-through, work it from Post-Publish instead

### Shopify Products
- Purpose:
  - show read-only Shopify store-side visibility after listing work is prepared
- Modules:
  - service summary panel
  - product snapshot directory
  - snapshot record page
- Use it for:
  - checking Shopify-side status and representation
  - store visibility only, not approvals or workflow routing

### eBay
- Purpose:
  - show read-only eBay inventory, offer, and connection visibility after listing work is prepared
- Modules:
  - service summary panel
  - snapshot directory
  - snapshot record page
- Use it for:
  - checking eBay-side status and representation
  - connection or snapshot visibility only, not approvals or workflow routing

### Market Research
- Purpose:
  - provide HiFiShark market context when pricing work needs outside reference
- Modules:
  - model slug search
  - comparable listings table
- Use it for:
  - price research before or during Listings review
  - quick outside-market context without changing the workflow record itself

### Image Lab
- Purpose:
  - handle AI-assisted image processing and utility work outside the queue flow
- Modules:
  - options panel
  - session stats and drop zone
  - bulk actions
  - per-image result cards
- Use it for:
  - image processing and AI identification support work
  - utility tasks that help listings without becoming workflow decision surfaces

### Notifications
- Purpose:
  - keep one inbox for personal workflow and system notifications
- Modules:
  - search and filter toolbar
  - notification list
  - bulk actions
- Use it for:
  - triaging unread alerts
  - clearing or marking seen notifications after the real work is handled elsewhere

### Settings
- Purpose:
  - let the current signed-in user manage their own account settings
- Modules:
  - Profile
  - Password
  - Notifications
  - Runtime diagnostics for eligible roles
  - Session controls
- Use it for:
  - self-service account maintenance
  - personal notification preferences
  - developer runtime diagnostics when the role allows it

### User Management
- Purpose:
  - manage user accounts, role access, and workflow alert defaults
- Modules:
  - User Directory
  - Create User
  - Role Workflow Alert Defaults
  - selected user detail page
- Use it for:
  - provisioning accounts
  - adjusting role access
  - applying role-level workflow notification defaults

## Moving An Item Between Stages

- Testing, Photos, the intake form and the Listings record page have a **Workflow Status** dropdown. Pick a stage to save the page and move the item there, forward, backward or skipping stages.
- Moving forward with unfinished checks (for example empty Testing Notes, or no SKU at arrival) shows what is missing and asks you to confirm. It never blocks the move.
- On Listings the dropdown changes only the status; save listing edits first.
- Listed, Stale Listing, Sold - Ready to Ship and Shipped are normally set by Shopify, eBay and the sale and shipping steps. Only admin, owner and developer roles can pick them by hand.
- Moving forward out of a stage records who finished it and when (the stage's Signed At/By). Moving back keeps those, and the stage age restarts from the move.
- Every move is kept in the status history. Queue age and "last touched" use the latest move.
- Old Parking Lot and Trash Review item links open the intake form; old pickup-set links open Quote Requests or Parking Lot filtered to that set, and old Trash Review links open the Trash view of Quote Requests (issue #30).

## Suggested Daily Flow

1. Start in Quote Requests for new intake.
2. Move accepted rows through Parking Lot arrival-stage handling and into active workflow handling.
3. Use Workflow Hub for routing and blocker cleanup.
4. Work specialist signoffs from Testing Queue and Photography Queue, then complete details in the Testing and Photos pages.
5. Use Listings for final review and approve-for-publish work.
6. Use Shopify Products and eBay only for read-only channel visibility after listing work is prepared.
7. Use Post-Publish for stale listings, sold-ready handoff, shipment completion, and active post-sale exception handling.
8. Use Archive for shipped lookup and completed post-sale reference.