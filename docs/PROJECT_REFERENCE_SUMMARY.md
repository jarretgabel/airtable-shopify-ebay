

# Project Patterns & Functionality Reference

> **See Also:**
> - [Onboarding Guide](ONBOARDING_GUIDE.md)
> - [How to Update Patterns](HOW_TO_UPDATE_PATTERNS.md)
> - [How to Add Workflow or Form](HOW_TO_ADD_WORKFLOW_OR_FORM.md)
> - [Troubleshooting Guide](TROUBLESHOOTING.md)
> - [FAQ & Gotchas](GOTCHAS_AND_FAQ.md)
> - [Architecture & Data Flow](ARCHITECTURE_AND_DATA_FLOW.md)
> - [Decision Log](DECISION_LOG.md)
> - [Examples](examples/)



## 1. Documentation & Instruction Sources
- `.github/copilot-instructions.md`: Engineering, UI, and workflow rules for all contributors.
- `docs/`: Architecture, workflow, operator/user guides, form patterns, and conventions.
- `src/services/userGuideContent.ts`, `src/components/tabs/workflowGuideContent.ts`: Programmatic workflow rules, page/module guides, role quick starts.

## 2. Architecture Patterns
### App Shell & Routing
- Route-level orchestration in `src/App.tsx`.
- Heavy logic and data derivation in hooks (`src/hooks/`) and services (`src/services/`).
- Domain view-model objects preferred over large prop surfaces.

### Service Layer
- Service entry modules are thin; request building, mappers, and constants are in helpers.
- All API integrations (Airtable, Shopify, eBay) use REST, with request/response validation.
- Environment variables validated at module boundaries (`src/config/runtimeEnv.ts`).
- Data: Postgres is the only backend (`aws/src/store/index.ts`). Routes, types and settings named `airtable`/`AIRTABLE_*` still serve Postgres (table IDs are row keys). Airtable is only read by the seed scripts (`db:backfill`, `db:copy-attachments`); `AIRTABLE_DISABLED=true` blocks it at runtime. Writes are logged in `audit_log` and never queued for Airtable.

### UI Composition
- Components are focused and orchestration-centric; reusable UI blocks in `src/components/app` or `src/components/tabs`.
- Tailwind CSS v4 for all styling; no component-scoped global CSS.
- Shared class constants and helpers reused before introducing new patterns.
- Mobile-first responsive design. Light and dark themes (Settings → Appearance; default follows the system).
- Semantic pills and inline notices use the `--chip-success-*`, `--chip-info-*`, `--chip-warning-*`, `--chip-danger-*`, and `--chip-neutral-*` tokens from `src/index.css`; do not use dark-only text colors such as `text-emerald-200` or `text-amber-100` on surfaces that also render in light mode.

### State Management
- `useState` and hooks for local state; Zustand for shared or complex state; Context for app-level wiring.
- Shared state surfaces for workflow, listing, and approval context.

### File Structure
- Components, hooks, services, types, utils, context, and pages are organized by domain and function.
- Unit tests mirror source structure under `tests/unit/`.

## 3. Data Model & Mapping Patterns
### Inventory & Listing Data
- All forms and workflow actions target the `SB Inventory` Airtable table.
- Data model and field rules documented in `docs/used-gear-workflow/data-model-and-approvals.md`.
- Stage moves use the shared **Workflow Status** dropdown (`src/components/tabs/WorkflowStatusSelect.tsx`, `src/hooks/useWorkflowStatusMove.ts`) on Testing, Photos, intake form and Listings record pages. Every status change is logged to the Postgres table `workflow_status_events` (no Airtable fields); reads derive `Workflow Status Changed At/By` from it for aging and last-touched.
- Manual intake (Create Intake Item) is approved on entry: new items start at Accepted - Awaiting Arrival with Accepted By/At set. Only Quote Requests (JotForm) wait in Pending Review (#30).
- The intake form (`/manual-intake/:id`, `/jotform/:id`) carries the Parking Lot review tools for one item (#30): Qualification Notes and Storage Location (saved with Save Intake), a price warning on moves out of Pending Review, Send to Trash with a reason, and Restore / Delete Permanently for items in Trash. Its Pricing section (`usePickupSetPricing`, `usedGearPickupSetPricing.ts`) edits Offer, Paid, Confirmed Grand Total and allocation for the item and every item sharing its Pick Up ID, saved with its own Save Prices button; it never changes status or Pick Up ID. Every intake-stage item link (Pending Review, the three accepted Parking Lot statuses, Unqualified or any Trash Status) resolves to the intake form (`resolveUsedGearOperationalPath`); items under review or in Trash open at `/jotform/:id` (Back to Quote Requests), accepted items at `/manual-intake/:id` (Back to Parking Lot). The old Parking Lot and Trash detail and group pages are gone and their URLs redirect.
- Intake lists (#30): Quote Requests (`/jotform`, `QuoteRequestsTab`) lists Pending Review items, with a Pending Review | Trash switch (`?view=trash`); Trash Review is no longer in the sidebar and `/trash-review` redirects to that view. Parking Lot (`/parking-lot`) lists only the three accepted statuses. Both share `IntakeQueueList` and filter `loadParkingLotQueue` by `stage`, using the status the list displays (`getParkingLotEffectiveStatus`).
- Statuses are never changed in bulk. Every move is one item at a time from its own record page. Shared pickup-set prices save from the intake form's Pricing section; Parking Lot has no row checkboxes, and the Workflow Hub grid shows Workflow Status read-only. Still automatic: publishing sets Listed, and sale webhooks set Sold - Ready to Ship. Trash items are deleted one at a time from the intake form.
- Spreadsheet grids (List | Grid switch): Workflow Hub (`inventoryDirectoryView=grid`) the Testing queue (`workflowTestingQueueView=grid`) and the Photography queue (`workflowPhotographyQueueView=grid`). Parking Lot has no grid, by decision. Each page's fields, default columns and saved-column key live in `src/services/workflowGridConfig.ts`; `useWorkflowHubGrid(enabled, onSaved, config)` holds the edit state and `WorkflowGridPanel` / `WorkflowGridToolbar` render it. The column pick is saved per user and per grid in the browser. Workflow Status is never a grid column.
- Field mapping and schema patterns in `docs/forms/README.md` and `docs/forms/templates/README.md`.
- `eBay Template Copy` is a long-text field (rich text disabled) holding per-listing copy HTML, separate from `Ebay Body (HTML)`. Layout templates render it in their copy slot; blank copy adds nothing. Copy with no visible text or media (for example the `<p><br></p>` a cleared rich-text editor leaves) is treated as blank by `resolveEbayTemplateCopyValue`, so it is neither saved nor rendered as an empty paragraph; copy containing text, images, links, tables or rules is kept unchanged. Without a layout template, saved copy does not modify manual body HTML. Legacy embedded copy is migrated on the next listing save, not by bulk updates or republishing.
- The shared quantity input remains unchanged; the combined eBay section no longer repeats matching positive inventory/offer quantities in a separate panel. Compact messages report unavailable previews, invalid/mismatched quantities (including both values), or explicit zero without replacing it with 1. Quantity precedence remains `eBay Inventory Ship To Location Quantity`, then `Quantity`, then `Qty`, defaulting to 1 only when absent/blank; quantity-per-buyer is separate. These are draft-payload checks, not live stock checks. A stock-overwrite warning sits beside relevant eBay update/publish actions, including Update Both and reused existing offers, rather than inside the quantity section. Actual quantity-sending behavior is unchanged; no automatic stock-preserving update policy is implied.

### Marketplace Closure History
- Marketplace closure fields are system-managed audit data, not listing inputs. Hide **Marketplace Closure History** during active/stale listing stages on either channel so prior closure results are not shown beside a published item. Outside those stages, including when a record is back in Ready, show both channels' saved `Close Result`/`Closed At` values read-only. Hiding does not clear history or change current marketplace verification; historical results/dates never determine the live lifecycle label.
- Closure results and dates use the same summary-card styling as **Post-Publish Lifecycle**. Keep the compact "History only - not current listing status" note above the cards with a one-rem layout gap; no additional history-help disclosure is shown. The main history accordion remains collapsed by default. Close results remain on the inventory record after republication rather than being reset for each marketplace listing.
- eBay `Close Result` records the latest outcome, including failures. Future failed/invalid close attempts update that result without setting or clearing persisted `eBay Closed At`; only successful withdrawal writes that field. Existing historical dates are retained and may include older failed attempts or an earlier publication. Do not interpret an error result as successful takedown or bulk clear dates after republication.
- The takedown service's existing response `closedAt` remains an attempt timestamp on failure for contract compatibility; check `success`. It is not proof of a saved closure date. The latest result and retained recorded timestamp need not belong to the same attempt.
- Date-only lifecycle/closure fields retain their calendar day and show no invented clock time; full timestamps retain local date/time formatting.
- The manual **Mark Sold - Ready to Ship** workflow sets sold status/date and locks publish/update controls for sold-ready/shipped rows. Confirmed sale webhooks (Shopify `ORDERS_PAID`, eBay `order.*` other than cancel/refund) also move a Listed/Stale row to `Sold - Ready to Ship` after the cross-channel side effects succeed (`buildSoldReadyFields`); other statuses and an existing `Sold Ready To Ship At` are left unchanged. The manual button remains as the fallback. Sold-product handling on the Shopify side is described under **Sold Retention** below. Live webhook registration/delivery is not established (see that section).

### Sold Retention
- A confirmed sale keeps the Shopify product as a non-purchasable archive entry; it is **never deleted**. The `sold-archive` tag (`aws/src/shared/contracts/shopifySoldArchive.ts`) feeds the existing `Sold Archive` smart collection, whose only rule is that tag. The product stays published.
- **eBay sale** (`order.*` events other than cancel/refund): `retainShopifyProductWhenSoldOnEbay` sets stock to 0 through the existing `syncProductVariantInventoryLevels`, forces variant overselling to `DENY`, and adds `sold-archive` with `tagsAdd`, which appends and never replaces the other tags. **Shopify sale** (`ORDERS_PAID`): Shopify has already reduced stock, so the product is tagged and overselling is denied, and the eBay offer is withdrawn as before. The Shopify-sale path prefers the sold order's own product id over the record's saved id.
- Only **single-unit** products are automated. Multi-unit stock (more than 1 before an eBay sale, or any remaining after a Shopify sale), untracked inventory, or more variants than one page of the API are left unchanged and recorded for manual review in `Shopify Close Result` with no closed date.
- Every step is idempotent and verified by reading the product back (stock 0, overselling denied, tag present), so a retry finishes whatever a partial failure left undone. Cancellations, refunds and returns never restock, untag or change the product.
- **Record matching.** Shopify events match on `Shopify REST Product ID` (what the app writes), then the legacy `Shopify Product ID` / `Product ID`, and fall back to `Shopify Order ID`; eBay events match on `eBay Listing ID` / `eBay Offer ID` / SKU. `tests/unit/aws/src/replay/soldFlowReplay.test.ts` replays the whole sale/cancel/refund/return chain offline.
- **Retry contract.** Sale side effects run *before* the event is recorded as processed. A retryable failure (network, 5xx/429, unverified readback, or an unexpected exception) returns HTTP 503 and records nothing, so the platform's redelivery is not skipped as a duplicate. Permanent failures (missing product id, missing credentials, 4xx) are written to `Shopify Close Result` / `eBay Close Result` and answer 200. A product missing from Shopify is reported as nothing to retain. An earlier eBay withdrawal counts as done only if it happened after the latest `eBay Published At`, so a relisted offer is still withdrawn later.
- **Publish guard.** Any update of an existing Shopify product (`upsertProductWithUnifiedRequest` and the combined collections update) first reads its tags and is refused with HTTP 409 `SHOPIFY_PRODUCT_SOLD_ARCHIVED` if it carries `sold-archive`. Updates replace the whole tag list and re-apply the Airtable quantity, so they could otherwise untag and restock a sold item. To relist deliberately, remove the tag in Shopify first. Creating a product is unaffected.
- The explicit manual **Take Down** still deletes the Shopify product (`forceShopifyDelete`); it is a deliberate removal, not a sale.
- Nothing is live until the endpoints are deployed and Shopify/eBay webhooks are registered. The Shopify app currently sees 0 webhook subscriptions (`npm run shopify:webhooks:register`); registering them is a live store change that needs explicit approval. Controlled end-to-end verification (one real or test order per channel, with Shopify read-back) has not been performed.
- **eBay notifications.** `GET/POST /api/hooks/ebay/notifications` is the receiver for eBay's native Notification API (the older `/api/hooks/ebay/listings` custom-payload route remains). It answers the challenge with `EBAY_NOTIFICATION_VERIFICATION_TOKEN` and `EBAY_WEBHOOK_BASE_URL`, verifies the `X-EBAY-SIGNATURE` header (fails closed), and maps only `ORDER_CONFIRMATION` to a sale (the real payload is `data.order.orderId` plus `orderLineItems[].listingId`; the Fulfillment lookup is a fallback). `npm run ebay:notifications:setup -- --test TOPIC` triggers eBay's mocked signed test notification, and `npm run shopify:webhooks:probe` sends a signed fake order to the deployed Shopify route without side effects. Other topics are logged and ignored until real payload samples confirm their shape. Register with `npm run ebay:notifications:setup` (dry run by default; `-- --check-access` is a read-only token probe; `-- --apply` writes). It is additive and idempotent. It needs the endpoint deployed first (eBay calls the challenge during destination creation) and an eBay authorization that includes `sell.fulfillment`, `commerce.notification.subscription`, and for the other topics `sell.cancellation` and `sell.return`. The `EBAY_NOTIFICATION_VERIFICATION_TOKEN` must be 32-80 characters of letters, digits, `_` or `-`. A 401/403 order lookup answers 503 so eBay redelivers. Nothing is registered or deployed, and the current token fails the order read (403). `/api/hooks/ebay/listings` rejects every request (HTTP 500 `EBAY_WEBHOOK_SECRET_MISSING`) unless `EBAY_WEBHOOK_SECRET` is configured. `prepare-aws-samconfig.mjs` passes the Shopify/eBay webhook secrets, base URLs and the notification verification token to the deploy (non-`VITE_` variables win, for per-environment URLs). Renew the eBay authorization with `npm run ebay:oauth` (prints the consent URL with the needed scopes; `-- --code="<code or redirected URL>"` exchanges it and saves `VITE_EBAY_REFRESH_TOKEN`, never creating a listing). `VITE_EBAY_OAUTH_SCOPES` overrides the scope list; the deployed `EbayRefreshToken` parameter must be updated separately.

### Pre-Owned Hifi Tag
- Publishing a listing whose normalized condition is `Used` appends the Shopify tag `Pre-Owned Hifi` (`aws/src/shared/contracts/shopifyPreOwnedTag.ts`) in both the backend and frontend draft builders and the publish preview. Other or blank conditions are not tagged, and the tag is never duplicated. It feeds a Shopify smart collection with the rule `Tag equals "Pre-Owned Hifi"`; the collection itself is created in Shopify and existing products are not backfilled.

### Shipping Weight / Dimensions Cleanup
- The canonical split is `Weight` (text such as `70 lbs`) and `Shipping Dims` (`27x25x12`). Older records hold `70lbs (27x25x12)` in `Shipping Dims`; Shopify and eBay publishing read the embedded weight, so output is unchanged either way. `npm run airtable:clean-shipping-dims` reports (default, read-only), applies (`--apply [--limit N]`, verified, with a backup in `tmp/`) the single-package conversions; `npm run airtable:restore-shipping-dims -- <backup> [--apply]` undoes them (only records still holding the cleanup's output; later edits are skipped) defined in `aws/src/shared/contracts/shippingDimsCleanup.ts`. Multi-package and ambiguous values are never converted.

### Post-Publish Queue Reads
- Post-Publish, Archive, and their summary counts use the `post-publish` configured-record subset on `used-gear-workflow`, with shared lifecycle statuses and a lightweight field projection from `aws/src/shared/contracts/usedGearPostPublish.ts`. The provider applies the workflow-stage filter before pagination; no default record cap is added. Do not fetch intake/testing notes or image metadata for these directories.
- Preserve canonical workflow status eligibility and the existing 45-day stale threshold. A dual-channel listing remains one operational row; historical closure fields do not establish its current lifecycle state.
- Queue load failures show an explicit error and retry instead of empty-stage guidance. Refresh failures suppress unverified rows until retry succeeds; successful search with no matches is distinct from an empty source. Summary refresh failures retain last-successful counts with an error, but dashboard actions and insights must not present those counts as current or report an all-clear result from that failed summary.

### Shopify Price Persistence
- Publishing saves unsaved form changes to Airtable first, so the form save is the only place `Shopify Price` is written; there is deliberately no post-publish writeback of the price.
- `Shopify Price` is the canonical numeric workflow field, including when Airtable omits its initially blank value. Price discovery, required-field checks, and frontend/backend queue projections recognize it; a blank listing no longer defaults to a synthetic REST variant price field.
- Legacy price edits prefer canonical `Shopify Price` when it is known from the available field names, not only when the selected record already contains a value. Existing legacy-only sources remain supported. Explicit zero and clearing retain their existing save semantics; saving does not publish or update marketplace stock.
- The configured-write provider must not silently discard unknown Shopify sale-price fields alongside other valid changes, including cached unknown fields. It returns an explicit field error so the existing save retry/error handling can resolve the writable alias or report failure. Unknown non-price field fallback remains unchanged.
- Keep the editor Airtable-only: do not fill a missing Shopify price from a live Shopify listing or from the eBay price. Confirmed missing values remain blank until explicitly entered and saved; repairing persistence does not backfill historical records or update marketplace prices.

### eBay Fulfillment Policies
- Frontend and server offer drafts share business-policy field candidates from `aws/src/shared/contracts/ebayApproval.ts`. Saved per-listing fulfillment/payment/return IDs reach `offer.listingPolicies`; absent or blank IDs retain existing runtime-default resolution. The server previously omitted these IDs even though the frontend draft supported them.
- A package must be compatible with every shipping service in its fulfillment policy. The Proceed HPA 2 / SKU 11751 failure used a saved 100 lb package with the standard policy that includes weight-limited USPS international service. Do not lower an actual package weight or change a shared policy to bypass the rejection.
- After explicit approval, only that listing's saved fulfillment ID was changed to the existing 70-150 lb policy `331094759021` (calculated UPS Ground domestic, flat $600 international). Weight, price, stock, photos, other fields, and the shared policy were unchanged. The eBay offer remains unpublished until a separately initiated publish; the code mapping must be deployed for CloudFront to honor the saved selection. No automatic weight-based policy switching is implemented.
- Confirmed eBay package-weight limit rejections use `EBAY_FULFILLMENT_POLICY_WEIGHT_LIMIT` and instruct the operator to choose a compatible shipping policy while keeping actual packed weight unchanged. A shared classifier also handles older raw error messages without treating every generic error 25007 or invalid weight value as a policy incompatibility.
- Publish feedback associates that rejection with the listing and rejected policy. The fulfillment selector shows an accessible red error with `aria-invalid`/`aria-describedby`; selecting a different policy hides the old rejection, while returning to the rejected policy restores it. Successful eBay publishing clears the issue; Shopify-only success does not. Feedback is in-memory, not an Airtable field or an automatic policy/weight edit.
- This is feedback from eBay's confirmed rejection, not a guessed pre-publish weight limit. Current policy summaries do not expose reliable maximum weights for every service/destination. Switching policies is not proof of compatibility; a retry still lets eBay validate it. Existing confirmation, save, image, stock and publish behavior remain unchanged.

### eBay Category Validation
- A primary eBay category remains mandatory in the eBay/combined listing editor; a secondary category is optional. The editor passes `required=true` to the selector, and backend bundle validation rejects an empty/invalid primary category before remote publish side effects. The reusable component's `required` prop defaults to false only for other callers. An empty required selection shows the existing required badge, missing-field styling, and `aria-invalid`; selecting a category clears the missing state. Native browser `required` is not applied to the search textbox because validity depends on selected category IDs, not search text. No automatic selection or save/publish behavior change is introduced.

### Audiogon Ratings
- Testing and the inventory editor use the shared ten-grade contract in `aws/src/shared/contracts/audiogonRating.ts`: every dropdown option includes the complete score, name and description, with the selected description also shown below the control for wrapping/readability. Displaying full descriptions does not change underlying Airtable choice values, including configured short/numeric values. Photography keeps the rating read-only and uses the same configured choices.
- Use exact existing Airtable choice names, preferring the full standard description; existing short-score or numeric choices are supported without schema changes. The current `Audiogon Rating` field is `multipleSelects`, so a changed rating is sent as one array entry, preserving commas inside its description.
- Existing legacy values remain available as the current selection and are not normalized automatically. Testing/Photography pass their loaded rating baseline; unchanged ratings are omitted from saves, preserving legacy multi-choice fragments and newer saved ratings during unrelated edits. Blank ratings remain optional and do not clear an existing rating. Missing standard choices fail configuration loading rather than creating choices silently.

### Shopify Shipping
- Frontend/backend drafts share `aws/src/shared/contracts/shopifyShippingWeight.ts`. Explicit variant/generic weight fields keep their precedence; bare canonical `Weight`/`Shipping Weight` values retain the pounds default. Embedded supported units are respected, and explicit zero is preserved. Invalid, negative, conflicting or missing units fail rather than silently dropping native weight.
- When flat weight fields are blank, an explicitly labeled leading legacy weight such as `70lbs (27x25x12)` supplies native `inventoryItem.measurement.weight`. Variants JSON keeps per-variant weights; a shared legacy value is not applied to every JSON variant.
- Legacy dimension parsing excludes that labeled weight before applying the existing positional width/depth/height fallback. Separate dimension fields still win. Generated product dimensions use `custom.shipping_width_inches`, `custom.shipping_depth_inches`, and `custom.shipping_height_inches` (`number_decimal`), with shared destination keys in `aws/src/shared/contracts/shopifyShipping.ts`. Existing Airtable input aliases remain compatible; explicitly configured numbered metafields retain their configured keys. Old `custom.shipping_width`/`shipping_depth`/`shipping_height` values are retained, not automatically migrated or deleted. These metafields are not native package assignment or carrier-rate configuration.
- Intended destinations are native **Packed product size**, native **Weight**, and the existing custom dimension metafields. Leave **Package when shipped alone** unchanged; package assignment is not the requested size control. The observed API 2025-10 inventory/variant inputs expose no native packed length/width/height fields, and current public measurement-input documentation exposes only weight/package ID. Native Packed product size automation remains blocked until a supported write/readback path is established; custom metafields are not a substitute. Admin/CSV editing is a separate, deliberate workflow, not an automatic fallback.
- Do not create/change default or shared packages, add Airtable fields, change scopes/API versions, or repair live products without approval. Confirm the source width/depth/height to native length/width/height mapping before any native size write.
- Authenticated `GET /api/shopify/products/{id}?view=shipping` inspects native measurement, custom dimensions, served API version, granted scopes and relevant schema capabilities without mutation. `packedSizeSchema` reports actual inventory/variant input and measurement output field names, not an assumed native-size capability. Default product reads are unchanged. `variantsTruncated: true` means partial coverage, not a complete audit; an absent served-version header is reported as `null`. Schema package-assignment support does not establish native Packed product size support.
- The shipping inspection returns new-key values and their attached `definition`, separate `legacyDimensionMetafields`, and independently queried PRODUCT `dimensionDefinitions` even before new values exist. A saved value with `definition: null` is unstructured; it is not evidence of an editable/pinned admin definition. To display ordinary product fields, use matching `_inches` product definitions with the **Decimal number** (`number_decimal`) type; pinning controls main-page visibility. Do not create or pin store-wide definitions without approval. Definitions do not populate native Packed product size.
- Separately approved shipping-only repairs use authenticated/CSRF-protected `POST /api/shopify/product-set` with `action: "update-shipping"`, `productId`, and `shipping: { variantId, widthInches, depthInches, heightInches, weightPounds? }`. No product-set request is allowed alongside this action. The provider verifies product/variant membership, complete coverage, matching Decimal number PRODUCT definitions, and target type/digests before mutation. Supplied weight updates only native measurement; omitted weight triggers no inventory mutation and is checked unchanged on readback. Three `_inches` values are atomically set using their own fresh `compareDigest` values (null for absent targets, never legacy digests); exact values and definition attachment are verified. It never publishes, sets stock, changes prices/images, assigns packages, deletes legacy fields, or creates definitions. Weight/metafield writes are not one transaction: uncertain/partial failures require re-reading before retrying; no automatic rollback or full-listing retry.

### Shopify Private Unit Cost
- Intake `Cost` (Airtable currency, `$`) is the acquisition cost of **one sellable listing unit** — for example, the total for a speaker pair sold together. It is used as-is; never divide by piece count or quantity, and never convert currency. The Shopify store currency is USD (owner-confirmed).
- Frontend and backend drafts share `aws/src/shared/contracts/shopifyUnitCost.ts`. `Cost` maps to the single flat variant's `inventoryItem.cost` (private "Cost per item"), never to price, compare-at price, stock, tags, or a public metafield. A record's `Cost` is not copied onto explicit multi-variant JSON; only variants carrying their own `unit_cost` send one.
- Blank/absent `Cost` omits the field so an existing Shopify cost is preserved (never cleared). Explicit `0` is a valid cost and is sent as `0.00`. `$` and thousands separators are accepted; negative, non-numeric, non-finite or more-than-two-decimal values are rejected, not rounded.
- Backend drafts and every product-set request reaching `upsertProductWithUnifiedRequest` / `upsertExistingProductWithCollectionsInSingleMutation` fail with HTTP 400 `INVALID_SHOPIFY_UNIT_COST` before any Shopify call. The frontend draft never throws (the editor renders it in `useMemo`); it carries an invalid raw value through unchanged so the server rejects it explicitly.
- After a write that included a cost, the provider reads `unitCost` back. A mismatch, missing value, non-USD currency or failed readback adds a **warning** (surfaced through the existing publish `warnings`) and never fails the call: the product is already saved and its ID must still reach Airtable.
- eBay: the Inventory API (v1.18.5) exposes no private acquisition-cost field; its only cost-like properties are public shipping-cost overrides, and `Product.aspects` are public item specifics. Do not repurpose them. eBay cost tracking stays in Airtable.
- Lightweight queue projections intentionally do not include `Cost`; publish reads the full record. No existing product is backfilled automatically.

### Image Metadata
- Images uploaded to the `Images` attachment field after record creation.
- Shared image metadata in `Workflow Image Metadata JSON` (array of objects with attachmentId, url, filename, sourceStage, includedInListing, etc).
- Workflow image previews and listing payloads must use Google Drive URLs only (`drive.google.com` or Google-hosted `googleusercontent.com`). Airtable attachment URLs may be used for record correlation, but never as image sources.
- Intake images: `sourceStage: "intake"` (shown in intake snapshot, regardless of `includedInListing`).
- Testing/Photography images: `sourceStage: "testing"` or `"photos"`, shown in main listing gallery only if `includedInListing: true`.
- Workflow metadata is the canonical image source for listings. Legacy Airtable `Images` attachments may remain for archival/reference purposes, but must not be used as listing image URLs.
- Testing and Photography saves do not rebuild that metadata from `Images`. Unchanged image drafts omit the metadata field; edits merge only the current stage's changed fields into fresh saved rows, preserving other stages, annotations, order and eBay caches. Forms pass their loaded image baseline so conflicting stale edits fail visibly before saving. New archived uploads append to a freshly read library without rewriting existing images. Missing metadata fields or failed image writes are errors, not successful saves with silently discarded edits.
- Photography loads its image library directly from canonical metadata, without filtering it through archival `Images` attachments. Metadata-only Drive photos remain visible even when old sample attachments still exist. Listing captions use metadata alt text when no selected-image payload row exists; explicit draft captions, including a cleared caption, take precedence.
- Saved Testing/Photography image editors reuse the reference gallery's lazy authenticated preview loader with record/source context, rather than embedding Drive download-page URLs. Preview failures are visible and do not delete or change image metadata; the API still verifies that the requested image belongs to the record.
- Listing photo selection uses the same eligible-image classification as the gallery. Normally named Photography images remain selected alongside legacy `-processed` images when another photo is unchecked; deselection does not delete source files.
- Automatic listing format checks use the authenticated `inspect-workflow-image-metadata` action, which returns `validImageUrls` and `invalidImageUrls` without writing Airtable or returning replacement metadata. Results never replace draft selections, order, alt text, or metadata. Unsupported images remain visible and can be unchecked; they cannot be newly selected. Unchecked/new sources and temporary Drive failures are shown as unverified, not unsupported. The legacy `validate-workflow-image-metadata` action retains its explicit cleanup/write contract and must not be used for automatic checks or read-only audits.
- Combined-listing publish actions recheck included workflow sources after any pending save and before image preparation or marketplace requests. Unsupported/unverified selected photos or inspection failures block publishing visibly; excluded sources remain in the library. Format safety does not rely on silently removing photos from the draft.
- eBay preparation saves an optional `ebayHostedImageCache: { url, sha256 }` on each source image in `Workflow Image Metadata JSON`; no additional Airtable field is needed. The SHA-256 is computed from downloaded source bytes, not filenames or URLs. Unchanged images reuse an accessible eBay-hosted URL; new/changed images and URLs returning 404/410 are uploaded. Other verification errors are surfaced without duplicate uploads. Cache writes merge into the current saved metadata and preserve gallery order, inclusion, roles and annotations. Old listings need one preparation pass to establish these mappings. Whole-item Inventory API updates still include the ordered image URL list.
- `npm run workflow:sku-drive-images:audit` produces a read-only, newest-first reconciliation plan for exact-SKU Google Drive folders. It skips existing Drive-backed metadata and requires explicit approval for cleanly named images whose processed state cannot be inferred safely. Use `--only-skus sku1,sku2` for a bounded audit; when explicit file IDs are approved, only those selected images are planned, including for records that already have photos.
- `npm run workflow:sku-drive-images:coverage -- --skip-skus 10800` compares every file in every exact-SKU Drive folder against included testing/photos-stage metadata, newest records first. It groups identical file content across duplicate folders, distinguishes explicitly processed files from unverified candidates/originals, and never writes to Airtable or Drive.
- Apply only a reviewed plan with `npm run workflow:sku-drive-images:apply -- --plan <plan.json> --confirm SYNC_SKU_GOOGLE_DRIVE_PROCESSED_IMAGES`. If confirmed real photos replace workflow seed placeholders, also pass `--replace-seeded-photo-metadata`; that removes only the matching seed rows from `Workflow Image Metadata JSON`, never Drive files. The sync never modifies the legacy `Images` attachment field.
- Do not use `npm run workflow:drive-backfill:all:apply` to import existing SKU-folder photos. That script generates sample/JotForm stage images under record-ID folders, replaces stage metadata, and updates the Airtable `Images` field.
- Listing image filenames should use lowercase ASCII kebab-case with a stable brand-model prefix; hero images use `brand-model-product-type.jpg`, additional images use `brand-model-key-detail.jpg`. Use 4–10 words, with no camera names, company name, or version/processing suffixes.

### Sync & Mapping
- Bi-directional sync between Airtable, Shopify, and eBay.
- Mapping management for Airtable records to Shopify/eBay products.
- Conflict resolution and scheduled syncs (hourly, daily, on-demand).

## 4. Workflow & Functional Patterns
### Workflow Surfaces
- Intake > Processing > Listings > Post-Publish > Archive.
- Utility pages: User Guide, Market Research, JotForm, Image Lab, Settings, Notifications, User Management.
- Intake: the JotForm webhook (`/api/hooks/jotform/submissions/{formId}`) and the intake API (`POST /api/intake/submissions`, key `INTAKE_API_KEY`) share one mapper and save path. See `docs/used-gear-workflow/intake-api.md`.

### Workflow Advancement
- Intake leaves Quote Requests after qualification decision and notes.
- Accepted rows move to Parking Lot for arrival-stage handling; rejected rows move to the Trash view of Quote Requests.
- Testing and Photography must be complete before Listings.
- Listings move to live status only after review and publish action.
- Post-Publish owns active post-sale follow-through and Archive owns shipped lookup/reference; Listings keeps record context but does not own post-sale workflow.
- Listings exposes compact `Take Down Shopify`, `Take Down eBay`, and `Take Down Both` actions. These still require confirmation and return the record to Ready after successful takedown. A standalone workflow-only Back to Ready button is not shown, because it would clear saved listing IDs without removing live listings.
- The Post-Publish Lifecycle label verifies the linked Shopify product and eBay offer through authenticated local `/api` reads and can display `Listed, Shopify + eBay`. This is a display label, not a new Airtable workflow status. Publish date writeback reads the current saved record so a stale pre-takedown timestamp cannot suppress restoring `Listed At`; ordinary live updates preserve the existing date.
- Marketplace link gating, workflow summary and Publish/Update action labels use the same derived lifecycle values as the lifecycle panel. Successful publish writeback exposes the listing links immediately, without waiting for the selected queue row to refresh; a successful takedown hides them immediately.
- Shopify approval publishing explicitly publishes the active product to Online Store after product creation/update and confirms its `onlineStoreUrl` before returning success. GraphQL `ACTIVE` alone does not publish a product to a sales channel. This publication step uses the existing REST product API and `write_products` access, preserves an existing publication, and changes no price, variant or image fields. The lifecycle panel requires both `ACTIVE` and an Online Store URL. The authenticated product-set API also accepts `{ action: "publish-online-store", productId }` to finish publication of an existing active product without recreating it.

### Approval & Listing Flow
- Approval queues and listing review use shared UI conventions and change-tracking.
- Shopify/eBay listing forms are structurally aligned; channel-specific differences isolated in helpers.
- ApprovalQueueTable suppresses channel-irrelevant columns by passing `''` as the field name prop.

### SEO & AI Search Dashboard
- The `seo` page (`/seo`, owner and developer only; `/api/seo/*` enforces the same roles) shows SEO and AI-search (AIO) scores for the public storefront. `SeoAuditRunFunction` crawls the Shopify sitemap nightly (09:00 UTC; AI citation check 09:30) or on demand via `POST /api/seo/audit` (invokes the run function asynchronously; the local API runs it in-process), scores each page and stores results in `seo_pages` / `seo_audit_runs` (migration 0015). `GET /api/seo/summary` feeds the dashboard.
- Scores are our own 0-100 checklists (`aws/src/seo/scoring.ts`), not search-engine data. Real rankings, impressions and clicks come from the Google Search Console sync (below). `SEO_SITE_URL` and `SEO_AUDIT_MAX_PAGES` override the crawled site and page cap.
- Migration 0016 adds PageSpeed (`seo_pagespeed`) and AI-citation checks (`seo_citation_runs/checks`, `POST /api/seo/audit {task:'citations'}`, Anthropic web search over 9 buyer questions). PageSpeed runs after each audit and in separate nightly invocations (Resolution AV 11:30 UTC, Stereobuyers 12:30 UTC). Each run always checks home plus the two oldest results per page type, then fills a 200-page candidate batch with the globally oldest or never-checked pages; the deadline normally stops work before that ceiling. The runner also accepts an explicit URL list for targeted operational refreshes without changing rotation order. Up to `PAGESPEED_CONCURRENCY` requests run in parallel (default 3, maximum 4), with a 70-second request timeout, an eight-minute start deadline, and exponential backoff on HTTP 429. `PAGESPEED_API_KEY` is passed to `SeoAuditRunFunction` through `PageSpeedApiKey`; without it Google commonly returns 429. Failed attempts retain the last good scores but update `error` and `checked_at`. The panel includes every current status-200 page, coverage/oldest-result freshness, page-type filtering, score sorting, 25-row pagination, and per-row failure details. It keeps the four category scores in the table; deeper Lighthouse metrics such as LCP, CLS and TBT are left to terminal reports. Owners and developers can ask the assistant via the `get_seo_insights` tool (gated on the `seo` page).
- Two sites are audited, each with its own nav item and page: `seo` ("SEO: Resolution AV", `/seo`, resolutionavnyc.com) and `seo-stereobuyers` ("SEO: Stereobuyers", `/seo-stereobuyers`, stereobuyers.com, not Shopify; equipment pages classified as `equipment`). Site config (URL, brand pattern, citation questions, page classifier) lives in `aws/src/seo/sites.ts`. Migration 0017 adds a `site` column to `seo_audit_runs`, `seo_pages` and `seo_citation_runs`. The API takes `site` (query on summary, body on audit); the nightly schedule runs Resolution AV audit 09:00 / citations 09:30 / PageSpeed 11:30 UTC and Stereobuyers audit 10:00 / citations 10:30 / PageSpeed 12:30 UTC. `SEO_SNAPSHOT_SITE=stereobuyers` selects the site for `seo:snapshot`. The assistant's `get_seo_insights` takes an optional `site`. The Shopify backfill scripts apply to Resolution AV only.
- Google Search Console (migrations 0018, 0019, and 0023): `aws/src/seo/searchConsole.ts` signs a service-account JWT and pulls 90 days of daily totals plus top 250 queries/pages (28 days, 2-day data lag). Runs daily 08:30 UTC (`{"task":"search-console"}` on `SeoAuditRunFunction`), after each audit, or locally via `node --env-file=.env.local --import tsx scripts/sync-search-console.ts [--site stereobuyers]`. Each site's service-account key is stored separately in `seo_gsc_credentials` (the Lambda environment is at its size limit) via `scripts/sync-search-console.ts --store-credentials --site <site>` from `GSC_SERVICE_ACCOUNT_JSON_<SITE>` in `.env.local`; the legacy `GSC_SERVICE_ACCOUNT_JSON` remains the Resolution AV fallback. Optional `GSC_PROPERTY_<SITE>` overrides the property (default `sc-domain:<domain>`). Each service account must be added as a user on its corresponding Search Console property. Shown in the "Search performance" panel and the assistant's `get_seo_insights`.
- Audit runs: `startAuditRun` (`aws/src/handlers/seo/startAudit.ts`) creates the `seo_audit_runs` row before dispatching and passes `runId` in the payload, so the UI keeps polling. `runSeoAudit` (`crawl.ts`) uses a given `runId`; without one (scheduled run) it creates its own. If dispatch fails the run is marked failed.
- SEO text rules: title 30-60 chars, description 70-160. Product titles use descriptive text, not a "| company" suffix (home and collection titles may use it). Prompts live in `aws/src/providers/ai/brandVoice.ts`, generators in `client.ts`.
- Generate-on-save (`src/services/seoOnSave.ts`, hooked in `approvalStorePersistence.ts`) and publish-time fill (`aws/src/providers/shopify/seoFill.ts`, called from `approvalPublish.ts`) fill blank or out-of-range SEO fields.
- Backfill scripts (dry-run by default, `--apply` writes live; run with `node --env-file=.env.local --import tsx scripts/<name>.ts`): `backfill-shopify-seo.ts` (products), `backfill-shopify-seo-collections.ts`, `backfill-shopify-seo-content.ts` (blog/page, reads flagged paths from a snapshot, `TITLE_OVERRIDES` for manual titles), `backfill-shopify-alt.ts` (`--vision` for image alt).
- Shopify SEO gotchas: products and collections have native `seo{title,description}`, and `productUpdate`/`collectionUpdate` replace the whole object, so always send both fields or the other is cleared. Articles, pages and blogs have no native field; use metafields `global.title_tag` / `global.description_tag` via `metafieldsSet` (Admin API 2025-01). Some collections (e.g. `/collections/preowned`) are invisible to the Admin API and must be edited in Shopify admin.
- Shopify OAuth scopes now include `read_content` and `write_content` (`scripts/shopify-oauth-callback.mjs`, `setup-shopify-oauth.mjs`). Re-running the OAuth script replaces the token and only requests that script's scope list.
- Snapshots: `npm run seo:snapshot -- save <label>` writes `docs/seo-snapshots/<date>-<label>.json`; `compare <fileA> <fileB>` takes full paths. The audit itself is run by an owner/developer from `/seo`.
- Alt text: the theme falls back to the product title for alt, so stored alt text doesn't move audit scores; remaining no-alt images are theme-side (gallery modal).
- Assistant usage/cost (`GET /api/assistant/insights`, `assistant-insights` page, owner and developer) uses `assistant_usage`. Cost rates: `ASSISTANT_COST_INPUT_PER_MTOK` / `ASSISTANT_COST_OUTPUT_PER_MTOK`. Quality set: `npm run assistant:eval` (real Anthropic calls).

### Activity & Logging
- Real-time logging of sync events, filterable by platform, date, and status.
- Activity timeline and statistics panel for operational visibility.

## 5. UI/UX & Accessibility Patterns
- Tailwind-only component styling; no custom CSS except for global cross-cutting needs.
- Consistent color palette for status indicators (green=success, red=error, yellow=warning).
- Responsive design with breakpoints for tablet/desktop.
- Accessibility: ARIA labels, semantic HTML, keyboard navigation, visible focus states.
- Loading states: skeletons and spinners for async operations.
- Error boundaries for major sections.

## 6. Forms & Validation
- Local React forms for all inventory processing (not Airtable embeds).
- Field order, labels, and defaults defined in schema files.
- Airtable field names and payload transforms in service files.
- Select options loaded from Airtable table metadata at runtime.
- Images uploaded to `Images` field after record creation.
- Validation and error handling live beside each form service and in the backend (`aws/src/store/fieldValidation.ts`, providers).

## 7. Error Handling, Logging, and Activity Tracking
- Graceful degradation and retry logic for sync jobs.
- Comprehensive logs of all sync operations and conflicts.
- Error handling with user-friendly messages and error boundaries.
- Monitoring and alerting for failed syncs.

## 8. Testing, CI, and Deployment
- Unit tests for sync logic, integration tests for platform connections.
- Unit tests named `*.test.ts(x)` and live under `tests/unit/`.
- CI must pass typecheck, lint, test, and build before merge.
- PostgreSQL (`pg`) is the app database; Airtable remains a data source.
- API keys encrypted in env vars; HTTPS for all API comms.
- Rate limiting awareness and background job queues for heavy syncs.

## 9. Notable Code Conventions & Best Practices
- Prefer single-purpose helper functions with stable input/output shapes.
- Avoid repeated array scans in render paths; compute once and reuse.
- Extract reusable UI blocks and helpers for maintainability.
- Preserve original side effects and navigation flows after refactors.
- Remove dead style selectors/helpers when migrations eliminate their usage.

---

**For further details, see:**
- `docs/used-gear-workflow/operator-guide.md` (operator workflow, page/module breakdown)
- `src/services/userGuideContent.ts` and `src/components/tabs/workflowGuideContent.ts` (programmatic workflow rules, quick answers)
- `docs/forms/README.md` and `docs/forms/templates/README.md` (form and schema patterns)
- `.github/copilot-instructions.md` (engineering and review rules)

This file is a living reference. Update as new patterns, rules, or workflows are added.

- Assistant question log (migration 0020): `assistant_usage` also stores each question's text (500 chars max), the tools used and a `failed` flag, kept 90 days. The `assistant-insights` page shows the recent questions with a role filter; there is no thumbs-up/down feedback (the `assistant_feedback` table and `/api/assistant/feedback` endpoint were removed; migration 0029 drops the table).
- Issue tracker (migration 0021: `issues`, `issue_comments`, `issue_events`): the `issues` page (`/issues`, Utilities nav) lets every role (admin, owner, developer, tester and photographer) submit bugs, feature requests and questions, assign them, change status/priority, comment and add a resolution note. Submitter, assignee and resolver are recorded from the session (`resolved_by` is set when status moves to resolved/closed/won't fix and cleared on reopen) and every change is logged in `issue_events`. `IssuesFunction` (`aws/src/handlers/issues/issues.ts`) serves `GET/POST /api/issues`, `GET/PATCH /api/issues/{issueId}` and `POST /api/issues/{issueId}/comments`, gated on the `issues` page. Assignees are chosen from people already on issues plus the current user. The assistant gets `search_issues`, `get_issue` and `create_issue` (files on the user's behalf after they confirm) for users with the `issues` page. No notifications are tied to issues.
- Issues support up to 8 screenshots (JPEG/PNG/GIF/WebP, 4 MB each) uploaded via `POST /api/issues/{issueId}/images` to the media bucket under `issues/<id>/`; shown in the issue detail panel.
