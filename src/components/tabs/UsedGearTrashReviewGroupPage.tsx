import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BackToolbarButton } from '@/components/app/BackToolbarButton';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { CompactIconActionButton } from '@/components/app/CompactIconActionButton';
import { MainPageSectionNav } from '@/components/app/MainPageSectionNav';
import { WorkflowRecordPageLayout } from '@/components/app/WorkflowRecordPageLayout';
import { ErrorSurface, LoadingSurface } from '@/components/app/StateSurfaces';
import { usePageSectionTracking } from '@/components/app/usePageSectionTracking';
import { useConfirmationDialog } from '@/hooks/useConfirmationDialog';
import {
  dangerSectionActionClass,
  dangerSectionBodyClass,
  dangerSectionSurfaceClass,
  dangerSectionTitleClass,
  successInlineBannerClass,
  tabSectionSurfaceClass,
  warningInlineBannerClass,
} from '@/components/tabs/uiClasses';
import {
  loadTrashGroup,
  permanentlyDeleteTrashRecord,
  type UsedGearWorkflowGroup,
} from '@/services/usedGearQueue';
import { displayInventoryValue } from '@/services/inventoryDirectory';
import { buildUsedGearTrashReviewPath } from '@/services/usedGearOperationalRouting';
import type { AirtableRecord } from '@/types/airtable';

interface UsedGearTrashReviewGroupPageProps {
  groupId: string;
  onOpenManualIntake: (recordId: string) => void;
}

type TrashReviewGroupSectionKey = 'review' | 'delete';

function stringFieldValue(record: AirtableRecord, fieldName: string): string {
  const value = record.fields[fieldName];
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return '';
}

function intakeTimestamp(record: AirtableRecord): number {
  const arrivalDate = stringFieldValue(record, 'Arrival Date');
  const parsedArrival = arrivalDate ? Date.parse(arrivalDate) : Number.NaN;
  if (Number.isFinite(parsedArrival)) {
    return parsedArrival;
  }

  const createdTime = Date.parse(record.createdTime);
  return Number.isFinite(createdTime) ? createdTime : Number.POSITIVE_INFINITY;
}

function sortGroupRecords(records: AirtableRecord[]): AirtableRecord[] {
  return [...records].sort((left, right) => {
    const timestampDelta = intakeTimestamp(left) - intakeTimestamp(right);
    if (timestampDelta !== 0) {
      return timestampDelta;
    }

    const makeDelta = stringFieldValue(left, 'Make').localeCompare(stringFieldValue(right, 'Make'));
    if (makeDelta !== 0) {
      return makeDelta;
    }

    return stringFieldValue(left, 'Model').localeCompare(stringFieldValue(right, 'Model'));
  });
}

export function UsedGearTrashReviewGroupPage({
  groupId,
  onOpenManualIntake,
}: UsedGearTrashReviewGroupPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [group, setGroup] = useState<UsedGearWorkflowGroup | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const { requestConfirmation, confirmationModal } = useConfirmationDialog();

  useEffect(() => {
    let cancelled = false;

    const loadGroup = async () => {
      setLoading(true);
      setError(null);

      try {
        const nextGroup = await loadTrashGroup(groupId);
        if (!cancelled) {
          const sortedRecords = sortGroupRecords(nextGroup.records);
          setGroup({ ...nextGroup, records: sortedRecords });
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load the selected Trash Review group.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadGroup();

    return () => {
      cancelled = true;
    };
  }, [groupId]);

  const records = useMemo(() => group?.records ?? [], [group]);
  const sectionItems = useMemo<Array<{ id: TrashReviewGroupSectionKey; key: TrashReviewGroupSectionKey; label: string }>>(() => [
    { id: 'review', key: 'review', label: 'Group Review' },
    { id: 'delete', key: 'delete', label: 'Delete' },
  ], []);
  const { activeSectionId, scrollToSection } = usePageSectionTracking(sectionItems, 'review');
  const sectionNav = (
    <MainPageSectionNav
      ariaLabel="Trash review group sections"
      items={sectionItems.map((item) => ({ key: item.key, label: item.label }))}
      activeKey={activeSectionId as TrashReviewGroupSectionKey}
      onSelect={(sectionKey) => scrollToSection(sectionKey)}
    />
  );

  const backToTrash = () => {
    navigate({ pathname: '/trash-review', search: location.search, hash: '#used-gear-trash' });
  };

  const handleDeleteGroup = async () => {
    if (records.length === 0) {
      return;
    }

    const confirmed = await requestConfirmation({
      title: 'Delete trash group?',
      message: 'This permanently removes every record in this grouped Trash Review set from the workflow.',
      confirmLabel: 'Delete Permanently',
      cancelLabel: 'Keep Records',
      tone: 'danger',
      bullets: [
        'This action cannot be undone from the app.',
        'All grouped rows in this Trash Review set will be removed together.',
      ],
    });

    if (!confirmed) {
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      await Promise.all(records.map((record) => permanentlyDeleteTrashRecord(record.id)));
      backToTrash();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Unable to permanently delete this Trash Review group.');
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingSurface message="Loading trash review group..." />;
  }

  if (!group) {
    return <ErrorSurface title="Unable to load trash review group" message={error ?? 'The selected Trash Review group could not be loaded.'} />;
  }

  return (
    <WorkflowRecordPageLayout
      eyebrow="Trash"
      title={`Trash ${group.label}`}
      belowHeader={sectionNav}
      actions={<BackToolbarButton label="Back to Trash" onClick={backToTrash} />}
    >
      <div className="space-y-6">
        {error ? (
          <div className={warningInlineBannerClass}>
            {error}
          </div>
        ) : null}

        {successMessage ? (
          <div className={successInlineBannerClass}>
            {successMessage}
          </div>
        ) : null}

        <p className="m-0 text-sm text-[var(--muted)]">Statuses change one item at a time: use Open Item to restore or re-qualify an item.</p>

        <section id="review" className="space-y-4 scroll-mt-28">
          <div className="grid gap-3 md:grid-cols-2">
            {records.map((record) => (
              <article key={record.id} className={`h-full ${tabSectionSurfaceClass}`}>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="m-0 text-lg font-semibold text-[var(--ink)]">{displayInventoryValue(record.fields.Make)} · {displayInventoryValue(record.fields.Model)}</p>
                    <div className="mt-3 border-t border-[var(--line)]/70 pt-3 text-sm text-[var(--muted)]">
                      <div>SKU: {displayInventoryValue(record.fields.SKU)}</div>
                      <div className="mt-1">Reason: {displayInventoryValue(record.fields['Unqualified Reason'])}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <CompactIconActionButton label="Open Item" variant="compact-secondary" icon="open" onClick={() => navigate({ pathname: buildUsedGearTrashReviewPath(record.id), search: location.search })} />
                    <CompactIconActionButton label="Edit Intake" variant="compact-secondary" icon="edit" onClick={() => onOpenManualIntake(record.id)} />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section id="delete" className={`${dangerSectionSurfaceClass} scroll-mt-28`}>
          <AppSectionTitle title="Delete From Workflow" titleClassName={dangerSectionTitleClass} className="pt-0" />
          <p className={`mt-2 ${dangerSectionBodyClass}`}>Permanently remove every row in this grouped Trash Review set when the batch should not return to workflow.</p>
          <button
            type="button"
            className={`mt-4 ${dangerSectionActionClass}`}
            onClick={() => {
              void handleDeleteGroup();
            }}
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Delete Group Permanently'}
          </button>
        </section>
        {confirmationModal}
      </div>
    </WorkflowRecordPageLayout>
  );
}