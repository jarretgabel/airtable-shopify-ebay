import { useEffect, useMemo, useState } from 'react';
import {
  ListingApprovalWorkflowProcessCard,
  buildListingApprovalWorkflowSummaryData,
  type ListingApprovalWorkflowSummaryData,
} from '@/components/approval/ListingApprovalWorkflowSummary';
import { BackToolbarButton } from '@/components/app/BackToolbarButton';
import { CompactIconActionButton } from '@/components/app/CompactIconActionButton';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { ConfirmationModal } from '@/components/app/ConfirmationModal';
import { MainPageSectionNav } from '@/components/app/MainPageSectionNav';
import { WorkflowRecordPageLayout } from '@/components/app/WorkflowRecordPageLayout';
import { ErrorSurface, LoadingSurface } from '@/components/app/StateSurfaces';
import { NotReadyForStageSurface } from '@/components/app/NotReadyForStageSurface';
import { isUsedGearWorkflowListingSurfaceEligible } from '@/services/usedGearWorkflowListingVisibility';
import { usePageSectionTracking } from '@/components/app/usePageSectionTracking';
import { WorkflowReferenceImagesPanel } from '@/components/tabs/WorkflowReferenceImagesPanel';
import { useItemFieldVisibility } from '@/hooks/useItemFieldVisibility';
import { usePageAccess } from '@/hooks/usePageAccess';
import { displayInventoryValue } from '@/services/inventoryDirectory';
import { getUsedGearRecordItemTitle } from '@/services/usedGearItemTitle';
import {
  loadUsedGearOperationalRecordContext,
  setUsedGearWorkflowStatus,
  type UsedGearOperationalRecordContext,
} from '@/services/usedGearQueue';
import type { UsedGearWorkflowPostPublishBucket } from '@/services/usedGearWorkflowLifecycle';
import { getUsedGearWorkflowPostPublishSnapshot } from '@/services/usedGearWorkflowLifecycle';
import {
  getUsedGearWorkflowStatus,
  USED_GEAR_WORKFLOW_STATUSES,
  type UsedGearWorkflowStatus,
} from '@/services/usedGearWorkflow';
import { buildUsedGearWorkflowTimeline } from '@/services/usedGearWorkflowTimeline';
import {
  filterWorkflowImageMetadataByStage,
  parseWorkflowImageMetadata,
  type WorkflowImageMetadataRecord,
} from '@/services/workflowImageMetadata';

interface WorkflowSnapshotPageProps {
  recordId: string;
  onBackToDirectory: () => void;
  onOpenIntake: (recordId: string) => void;
  onOpenTesting: (recordId: string) => void;
  onOpenPhotos: (recordId: string) => void;
  onOpenListings: (recordId: string) => void;
  onOpenPostPublish: (bucket: UsedGearWorkflowPostPublishBucket) => void;
}

type WorkflowSnapshotSectionKey = 'timeline' | 'intake' | 'testing' | 'photography' | 'listings' | 'post-publish';

const WORKFLOW_SNAPSHOT_SECTION_ITEMS: Array<{ id: WorkflowSnapshotSectionKey; key: WorkflowSnapshotSectionKey; label: string }> = [
  { id: 'timeline', key: 'timeline', label: 'Timeline' },
  { id: 'intake', key: 'intake', label: 'Intake' },
  { id: 'testing', key: 'testing', label: 'Testing' },
  { id: 'photography', key: 'photography', label: 'Photography' },
  { id: 'listings', key: 'listings', label: 'Listings' },
  { id: 'post-publish', key: 'post-publish', label: 'Post-Publish' },
];

function isProcessedWorkflowImage(filename: string, url?: string): boolean {
  const sample = `${filename} ${url ?? ''}`.toLowerCase();
  return /(^|[-_])processed/.test(sample);
}

function SnapshotCard({
  sectionId,
  title,
  fields,
  actionLabel,
  onAction,
  fieldsClassName,
  children,
}: {
  sectionId: WorkflowSnapshotSectionKey;
  title: string;
  fields: Array<{ label: string; value: unknown }>;
  actionLabel?: string;
  onAction?: (() => void) | null;
  fieldsClassName?: string;
  children?: React.ReactNode;
}) {
  // Field labels here are the item field names, so finance-only fields drop out by label.
  const canViewField = useItemFieldVisibility();
  return (
    <section id={sectionId} className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/70 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.18)] scroll-mt-28">
      <AppSectionTitle
        title={title}
        actions={actionLabel && onAction
          ? <CompactIconActionButton label={actionLabel} variant="small-secondary" icon="edit" onClick={onAction} />
          : undefined}
        className="pt-0"
      />

      <dl className={fieldsClassName ?? 'mt-4 grid gap-3 md:grid-cols-2'}>
        {fields.filter((field) => canViewField(field.label)).map((field) => (
          <div key={field.label} className="rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-3">
            <dt className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">{field.label}</dt>
            <dd className="m-0 mt-2 text-sm leading-6 text-[var(--ink)]">{displayInventoryValue(field.value)}</dd>
          </div>
        ))}
      </dl>

      {children}
    </section>
  );
}

interface SnapshotReferenceImage {
  id?: string;
  url?: string;
  filename: string;
}

function buildSnapshotStageImages(record: UsedGearOperationalRecordContext['record']): {
  intakeImages: SnapshotReferenceImage[];
  testingImages: SnapshotReferenceImage[];
  photographyImages: SnapshotReferenceImage[];
} {
  const parsedMetadata = parseWorkflowImageMetadata(record.fields['Workflow Image Metadata JSON']);
  const toReferenceImage = (image: WorkflowImageMetadataRecord): SnapshotReferenceImage => ({
    id: image.attachmentId,
    url: image.url,
    filename: image.filename,
  });

  if (parsedMetadata.length > 0) {
    return {
      intakeImages: filterWorkflowImageMetadataByStage(parsedMetadata, 'intake').map(toReferenceImage),
      testingImages: filterWorkflowImageMetadataByStage(parsedMetadata, 'testing')
        .filter((image) => image.includedInListing && isProcessedWorkflowImage(image.filename, image.url))
        .map(toReferenceImage),
      photographyImages: filterWorkflowImageMetadataByStage(parsedMetadata, 'photos')
        .filter((image) => image.includedInListing && isProcessedWorkflowImage(image.filename, image.url))
        .map(toReferenceImage),
    };
  }
  return {
    intakeImages: [],
    testingImages: [],
    photographyImages: [],
  };
}

function countFieldItems(value: unknown): string {
  if (!Array.isArray(value)) {
    return displayInventoryValue(value);
  }

  return value.length === 0 ? 'N/A' : `${value.length} item${value.length === 1 ? '' : 's'}`;
}

function buildSnapshotWorkflowSummary(record: UsedGearOperationalRecordContext['record']): ListingApprovalWorkflowSummaryData {
  const summary = buildListingApprovalWorkflowSummaryData(record);
  if (summary) {
    return summary;
  }

  const rawWorkflowStatus = typeof record.fields['Workflow Status'] === 'string'
    ? record.fields['Workflow Status'].trim()
    : '';

  return {
    workflowStatus: rawWorkflowStatus || 'Workflow Not Started',
    workflowNextTeam: '',
    timeline: buildUsedGearWorkflowTimeline(record),
    resolvedPrice: '',
    preListingReviewedBy: '',
  };
}

export function WorkflowSnapshotPage({
  recordId,
  onBackToDirectory,
  onOpenIntake,
  onOpenTesting,
  onOpenPhotos,
  onOpenListings,
  onOpenPostPublish,
}: WorkflowSnapshotPageProps) {
  const [context, setContext] = useState<UsedGearOperationalRecordContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusDraft, setStatusDraft] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccessMessage, setStatusSuccessMessage] = useState<string | null>(null);
  const [showStatusConfirmModal, setShowStatusConfirmModal] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadSnapshotState = async () => {
      setLoading(true);
      setError(null);

      try {
        const nextContext = await loadUsedGearOperationalRecordContext(recordId);
        if (cancelled) return;

        setContext(nextContext);
      } catch (nextError) {
        if (cancelled) return;
        setError(nextError instanceof Error ? nextError.message : 'Unable to load the selected inventory record.');
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadSnapshotState();

    return () => {
      cancelled = true;
    };
  }, [recordId]);

  const record = context?.record ?? null;
  const workflowSummary = useMemo(() => (record ? buildSnapshotWorkflowSummary(record) : null), [record]);
  const workflowStatus = record ? getUsedGearWorkflowStatus(record.fields) ?? '' : '';
  const stageImages = useMemo(() => (record ? buildSnapshotStageImages(record) : { intakeImages: [], testingImages: [], photographyImages: [] }), [record]);
  const postPublishSnapshot = useMemo(() => (record ? getUsedGearWorkflowPostPublishSnapshot(record) : null), [record]);
  const listingsComplete = postPublishSnapshot?.bucket === 'sold-ready' || postPublishSnapshot?.bucket === 'shipped';
  // Stage buttons only show for pages the user can open (testers and photographers only have their own).
  const canAccessPage = usePageAccess();
  const showSpecialistCards = workflowStatus !== 'Pending Review' && workflowStatus !== 'Unqualified';
  const showTestingAction = showSpecialistCards && canAccessPage('testing');
  const showPhotosAction = showSpecialistCards && canAccessPage('photos');
  const showListingsCard = showSpecialistCards && workflowStatus !== 'Accepted - Awaiting Arrival' && canAccessPage('listings');
  const sectionItems = useMemo(
    () => WORKFLOW_SNAPSHOT_SECTION_ITEMS.filter((item) => item.id !== 'post-publish' || Boolean(postPublishSnapshot)),
    [postPublishSnapshot],
  );
  const { activeSectionId, scrollToSection } = usePageSectionTracking(sectionItems, sectionItems[0]?.id ?? 'overview');

  useEffect(() => {
    setStatusDraft(workflowStatus);
  }, [workflowStatus]);

  const canApplyStatus = Boolean(record) && Boolean(statusDraft) && statusDraft !== workflowStatus && !savingStatus;
  const statusTransitionLabel = `${workflowStatus || 'Not Set'} -> ${statusDraft || 'Not Set'}`;

  const handleApplyStatus = async () => {
    if (!record || !statusDraft || statusDraft === workflowStatus) {
      return;
    }

    setSavingStatus(true);
    setStatusError(null);
    setStatusSuccessMessage(null);

    try {
      const updatedRecord = await setUsedGearWorkflowStatus(record.id, statusDraft as UsedGearWorkflowStatus);
      setContext((currentContext) => {
        if (!currentContext) {
          return currentContext;
        }

        return {
          ...currentContext,
          record: updatedRecord,
        };
      });
      setStatusSuccessMessage(`Workflow status moved to ${statusDraft}.`);
    } catch (updateError) {
      setStatusError(updateError instanceof Error ? updateError.message : 'Unable to update workflow status.');
    } finally {
      setSavingStatus(false);
    }
  };

  const sectionNav = record ? (
    <MainPageSectionNav
      ariaLabel="Workflow snapshot sections"
      items={sectionItems.map((item) => ({ key: item.key, label: item.label }))}
      activeKey={activeSectionId as WorkflowSnapshotSectionKey}
      onSelect={(sectionKey) => scrollToSection(sectionKey)}
    />
  ) : null;

  if (loading && !record) {
    return <LoadingSurface message="Loading workflow snapshot..." />;
  }

  if (error && !record) {
    return (
      <ErrorSurface title="Unable to load workflow snapshot" message={error}>
        <div className="mt-4">
          <BackToolbarButton label="Back to Workflow Hub" onClick={onBackToDirectory} />
        </div>
      </ErrorSurface>
    );
  }

  // Listings stage access control
  const isListingsEligible = record ? isUsedGearWorkflowListingSurfaceEligible(record) : false;

  return (
    <>
      <WorkflowRecordPageLayout
        eyebrow="Workflow Hub"
        title={record ? getUsedGearRecordItemTitle(record.fields, record.id) : 'Workflow Snapshot'}
        belowHeader={sectionNav}
        actions={<BackToolbarButton label="Back to Workflow Hub" onClick={onBackToDirectory} />}
      >
        {record ? (
          <div className="space-y-6">
            <section id="timeline" className="scroll-mt-28">
              <ListingApprovalWorkflowProcessCard summary={workflowSummary} timelineOnly />
            </section>

            <section className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/70 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.18)]">
              <AppSectionTitle title="Workflow Status" className="pt-0" />
              <p className="mt-2 text-sm text-[var(--muted)]">
                Manual override for correcting workflow placement after errors or process changes.
              </p>
              <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
                <label className="relative w-full md:max-w-[360px]">
                  <span className="sr-only">Set workflow status</span>
                  <select
                    aria-label="Set workflow status"
                    className="h-[42px] w-full appearance-none rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 pr-10 text-sm text-[var(--ink)] outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                    value={statusDraft}
                    onChange={(event) => {
                      setStatusDraft(event.currentTarget.value);
                      setStatusError(null);
                      setStatusSuccessMessage(null);
                    }}
                    disabled={savingStatus}
                  >
                    {USED_GEAR_WORKFLOW_STATUSES.map((statusOption) => (
                      <option key={statusOption} value={statusOption}>{statusOption}</option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[var(--muted)]" aria-hidden="true">
                    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4">
                      <path d="M5 7.5L10 12.5L15 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </label>
                <button
                  type="button"
                  className="h-[42px] rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-ink)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                  onClick={() => {
                    setShowStatusConfirmModal(true);
                  }}
                  disabled={!canApplyStatus}
                >
                  {savingStatus ? 'Saving...' : 'Apply Status'}
                </button>
              </div>
              {statusError ? <p className="mt-3 text-sm text-[var(--danger)]">{statusError}</p> : null}
              {statusSuccessMessage ? <p className="mt-3 text-sm text-[var(--ok)]">{statusSuccessMessage}</p> : null}
            </section>

            <div className="space-y-6">
              <SnapshotCard
                sectionId="intake"
                title="Intake Data"
                actionLabel="Open Intake"
                onAction={canAccessPage('manual-intake') ? () => onOpenIntake(record.id) : null}
                fieldsClassName="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"
                fields={[
                  {
                    label: 'Grouped Intake',
                    value: context?.group
                      ? `${context.group.label} (${context.group.records.length} row${context.group.records.length === 1 ? '' : 's'})`
                      : 'Single record',
                  },
                  { label: 'SKU', value: record.fields.SKU },
                  { label: 'Pick Up ID', value: record.fields['Pick Up ID'] },
                  { label: 'Arrival Date', value: record.fields['Arrival Date'] },
                  { label: 'Acquired From', value: record.fields['Acquired From'] },
                  { label: 'Seller Email', value: record.fields['Seller Email'] },
                  { label: 'Seller Phone', value: record.fields['Seller Phone'] },
                  { label: 'Seller Zip Code', value: record.fields['Seller Zip Code'] },
                  { label: 'Seller Location', value: record.fields['Seller Location'] },
                  { label: 'How Did You Hear', value: record.fields['How Did You Hear'] },
                  { label: 'Mailing List Opt In', value: record.fields['Mailing List Opt In'] },
                  { label: 'Cost', value: record.fields.Cost },
                  { label: 'Make / Model', value: [record.fields.Make, record.fields.Model].filter(Boolean).join(' ') || null },
                  { label: 'Component Type', value: record.fields['Component Type'] },
                  { label: 'Serial Number', value: record.fields['Serial Number'] },
                  { label: 'Voltage', value: record.fields.Voltage },
                  { label: 'Customer Cosmetic Notes', value: record.fields['Customer Cosmetic Notes'] },
                  { label: 'Customer Functional Notes', value: record.fields['Customer Functional Notes'] },
                  { label: 'Customer Inclusion Notes', value: record.fields['Customer Inclusion Notes'] },
                  { label: 'Original Owner', value: record.fields['Original Owner'] },
                  { label: 'Smoke Exposure', value: record.fields['Smoke Exposure'] },
                  { label: 'Original Box', value: record.fields['Original Box'] },
                  { label: 'Manual', value: record.fields.Manual },
                  { label: 'Remote', value: record.fields.Remote },
                  { label: 'Power Cable', value: record.fields['Power Cable'] },
                  { label: 'Additional Items', value: record.fields['Additional Items'] },
                  { label: 'Weight', value: record.fields.Weight },
                  { label: 'Shipping Dims', value: record.fields['Shipping Dims'] },
                  { label: 'Shipping Method', value: record.fields['Shipping Method'] },
                  { label: 'Inventory Notes', value: record.fields['Inventory Notes'] },
                ]}
              >
                <WorkflowReferenceImagesPanel
                  title="Intake Images"
                  description="Images submitted with the quote request."
                  images={stageImages.intakeImages}
                  recordSource="used-gear-workflow"
                  recordId={record.id}
                />
              </SnapshotCard>

              <SnapshotCard
                sectionId="testing"
                title="Testing"
                actionLabel={showTestingAction ? 'Open Testing' : undefined}
                onAction={showTestingAction ? () => onOpenTesting(record.id) : null}
                fields={[
                  { label: 'Testing Notes', value: record.fields['Testing Notes'] },
                  { label: 'Testing Cosmetic Notes', value: record.fields['Testing Cosmetic Notes'] },
                  { label: 'Testing Time', value: record.fields['Testing Time'] },
                  { label: 'Tested', value: record.fields.Tested },
                ]}
              >
                <WorkflowReferenceImagesPanel
                  title="Testing Images"
                  description="Saved testing-stage images appear here for record review and listing handoff context."
                  images={stageImages.testingImages}
                  recordSource="used-gear-workflow"
                  recordId={record.id}
                />
              </SnapshotCard>

              <SnapshotCard
                sectionId="photography"
                title="Photography"
                actionLabel={showPhotosAction ? 'Open Photos' : undefined}
                onAction={showPhotosAction ? () => onOpenPhotos(record.id) : null}
                fields={[
                  { label: 'Photography Cosmetic Notes', value: record.fields['Photography Cosmetic Notes'] },
                  { label: "Photo'd At", value: record.fields['Photography Signed At'] },
                ]}
              >
                <WorkflowReferenceImagesPanel
                  title="Intake Images"
                  description="These intake-stage images are available for reference while photography work is completed."
                  images={stageImages.intakeImages}
                  recordSource="used-gear-workflow"
                  recordId={record.id}
                />
                <WorkflowReferenceImagesPanel
                  title="Testing Images"
                  description="These testing-stage images are available for reference while photography work is completed."
                  images={stageImages.testingImages}
                  recordSource="used-gear-workflow"
                  recordId={record.id}
                />
                <WorkflowReferenceImagesPanel
                  title="Photography Images"
                  description="Photography-stage processed images selected for listing context appear here."
                  images={stageImages.photographyImages}
                  recordSource="used-gear-workflow"
                  recordId={record.id}
                />
              </SnapshotCard>

              {/* Listings section: show error if not eligible, else show normal card */}
              {isListingsEligible ? (
                <SnapshotCard
                  sectionId="listings"
                  title="Listings"
                  actionLabel={showListingsCard ? 'Open Listings' : undefined}
                  onAction={showListingsCard ? () => onOpenListings(record.id) : null}
                  fields={[
                    { label: 'Item Title', value: record.fields['Item Title'] },
                    { label: 'Shopify Price', value: record.fields['Shopify Price'] },
                    { label: 'eBay Price', value: record.fields['Ebay Price'] },
                    { label: 'Shopify Tags', value: countFieldItems(record.fields['Shopify Tags']) },
                    { label: 'eBay Categories', value: countFieldItems(record.fields['Ebay Categories']) },
                    { label: 'Shopify Approved', value: record.fields['Shopify Approved'] },
                    { label: 'eBay Approved', value: record.fields['Ebay Approved'] },
                  ]}
                />
              ) : listingsComplete ? null : (
                <NotReadyForStageSurface
                  stageLabel="Listings"
                  nextStepLabel={deriveNextStepLabel(workflowStatus)}
                  onGoToNextStep={() => handleGoToNextStep(workflowStatus, record)}
                  currentStepLabel={workflowStatus}
                />
              )}

              {postPublishSnapshot ? (
                <SnapshotCard
                  sectionId="post-publish"
                  title="Post-Publish"
                  actionLabel="Open Post-Publish"
                  onAction={canAccessPage('post-publish') ? () => onOpenPostPublish(postPublishSnapshot.bucket) : null}
                  fields={[
                    { label: 'Current Post-Publish Status', value: postPublishSnapshot.status },
                    { label: 'Listed At', value: postPublishSnapshot.listedAt },
                    { label: 'Stale Recovery Status', value: postPublishSnapshot.staleRecoveryStatus },
                    { label: 'Relisted At', value: postPublishSnapshot.relistedAt },
                    { label: 'Sold Ready To Ship At', value: postPublishSnapshot.soldReadyToShipAt },
                    { label: 'Shipped At', value: postPublishSnapshot.shippedAt },
                  ]}
                />
              ) : null}
            </div>
          </div>
        ) : null}
      </WorkflowRecordPageLayout>

      <ConfirmationModal
        open={showStatusConfirmModal}
        title="Confirm Workflow Status Change"
        message="This manual override will immediately move the listing to the selected workflow status."
        bullets={[
          `Transition: ${statusTransitionLabel}`,
          'Use this when recovering from workflow errors or rework needs.',
        ]}
        confirmLabel="Apply Status"
        cancelLabel="Cancel"
        onCancel={() => setShowStatusConfirmModal(false)}
        onConfirm={() => {
          setShowStatusConfirmModal(false);
          void handleApplyStatus();
        }}
      />
    </>
  );
}

function deriveNextStepLabel(status: string): string {
  switch (status) {
    case 'Photography In Progress':
      return 'Pre-Listing Review';
    case 'Testing In Progress':
      return 'Photography';
    case 'Accepted - Arrived, Awaiting SKU':
    case 'Accepted - Arrived, Awaiting Missing Item':
      return 'Testing';
    case 'Accepted - Awaiting Arrival':
      return 'Intake';
    default:
      return 'Workflow Home';
  }
}

function handleGoToNextStep(status: string, record: { id?: string } | null) {
  switch (status) {
    case 'Photography In Progress':
    case 'Testing In Progress':
    case 'Accepted - Arrived, Awaiting SKU':
    case 'Accepted - Arrived, Awaiting Missing Item':
    case 'Accepted - Awaiting Arrival':
      if (typeof record?.id === 'string' && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      break;
    default:
      if (typeof window !== 'undefined') {
        window.location.href = '/';
      }
      break;
  }
}