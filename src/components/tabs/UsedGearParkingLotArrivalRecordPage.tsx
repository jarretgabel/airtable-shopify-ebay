import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BackToolbarButton } from '@/components/app/BackToolbarButton';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { CompactIconActionButton } from '@/components/app/CompactIconActionButton';
import { MainPageSectionNav } from '@/components/app/MainPageSectionNav';
import { UsedGearTrashRouteCard } from '@/components/tabs/UsedGearTrashRouteCard';
import { WorkflowRecordPageLayout } from '@/components/app/WorkflowRecordPageLayout';
import { ErrorSurface, LoadingSurface } from '@/components/app/StateSurfaces';
import { usePageSectionTracking } from '@/components/app/usePageSectionTracking';
import { DatePickerField } from '@/components/tabs/date-picker-field';
import { IntakeSnapshotSection } from '@/components/tabs/IntakeSnapshotSection';
import { buildUsedGearIntakeSnapshot } from '@/components/tabs/usedGearIntakeSnapshot';
import {
  groupedIntakeNoticeActionClass,
  groupedIntakeNoticeSectionClass,
  successInlineBannerClass,
  tabFormControlBaseClass,
  tabFormDateButtonClass,
  tabSectionPrimaryActionClass,
  tabSectionSurfaceClass,
  warningInlineBannerClass,
} from '@/components/tabs/uiClasses';
import {
  buildParkingLotArrivalReviewFields,
  loadUsedGearOperationalRecordContext,
  markPendingReviewUnqualified,
  moveUsedGearWorkflowRecord,
  saveParkingLotArrivalReviewRecord,
  type UsedGearOperationalRecordContext,
} from '@/services/usedGearQueue';
import { getUsedGearRecordItemTitle } from '@/services/usedGearItemTitle';
import { getUsedGearWorkflowStatus, type UsedGearWorkflowStatus } from '@/services/usedGearWorkflow';
import { useConfirmationDialog } from '@/hooks/useConfirmationDialog';
import { useWorkflowStatusMove } from '@/hooks/useWorkflowStatusMove';
import { WorkflowStatusSelect } from '@/components/tabs/WorkflowStatusSelect';
import { applyUsedGearWorkflowNoteTemplate } from '@/services/usedGearWorkflowNoteTemplates';
import { STORAGE_LOCATION_FIELD_NAME } from '@/services/storageLocation';
import { StorageLocationInput } from '@/components/tabs/StorageLocationInput';

interface UsedGearParkingLotArrivalRecordPageProps {
  recordId: string;
  onOpenManualIntake: (recordId: string) => void;
}

type ParkingLotArrivalRecordSectionKey = 'group' | 'review' | 'trash' | 'snapshot';

function stringFieldValue(fields: Record<string, unknown>, fieldName: string): string {
  const value = fields[fieldName];
  return typeof value === 'string' ? value : '';
}

function dateFieldValue(fields: Record<string, unknown>, fieldName: string): string {
  const value = stringFieldValue(fields, fieldName).trim();
  return value ? value.slice(0, 10) : '';
}

export function UsedGearParkingLotArrivalRecordPage({
  recordId,
  onOpenManualIntake,
}: UsedGearParkingLotArrivalRecordPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [context, setContext] = useState<UsedGearOperationalRecordContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<'save' | 'move' | null>(null);
  const { requestConfirmation, confirmationModal } = useConfirmationDialog();
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [arrivalDate, setArrivalDate] = useState('');
  const [sku, setSku] = useState('');
  const [storageLocation, setStorageLocation] = useState('');
  const [unqualifiedReason, setUnqualifiedReason] = useState('');

  useEffect(() => {
    let cancelled = false;

    const loadRecord = async () => {
      setLoading(true);
      setError(null);

      try {
        const nextContext = await loadUsedGearOperationalRecordContext(recordId);
        if (!cancelled) {
          setContext(nextContext);
          setArrivalDate(dateFieldValue(nextContext.record.fields, 'Arrival Date'));
          setSku(stringFieldValue(nextContext.record.fields, 'SKU'));
          setStorageLocation(stringFieldValue(nextContext.record.fields, STORAGE_LOCATION_FIELD_NAME));
          setUnqualifiedReason(stringFieldValue(nextContext.record.fields, 'Unqualified Reason'));
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load the selected Parking Lot row.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadRecord();

    return () => {
      cancelled = true;
    };
  }, [recordId]);

  const record = context?.record ?? null;
  const group = context?.group ?? null;
  const processingWarnings = [
    ...(arrivalDate.trim() ? [] : ['Arrival Date is empty.']),
    ...(sku.trim() ? [] : ['SKU is empty.']),
  ];
  const inputClassName = tabFormControlBaseClass;
  const dateButtonClassName = tabFormDateButtonClass;
  const intakeSnapshot = useMemo(() => (record ? buildUsedGearIntakeSnapshot(record) : null), [record]);
  const sectionItems = useMemo<Array<{ id: ParkingLotArrivalRecordSectionKey; key: ParkingLotArrivalRecordSectionKey; label: string }>>(() => {
    const items: Array<{ id: ParkingLotArrivalRecordSectionKey; key: ParkingLotArrivalRecordSectionKey; label: string }> = [];
    if (group) {
      items.push({ id: 'group', key: 'group', label: 'Grouped Intake' });
    }
    if (intakeSnapshot) {
      items.push({ id: 'snapshot', key: 'snapshot', label: 'Snapshot' });
    }
    items.push({ id: 'review', key: 'review', label: 'Qualify' });
    items.push({ id: 'trash', key: 'trash', label: 'Trash' });
    return items;
  }, [group, intakeSnapshot]);
  const { activeSectionId, scrollToSection } = usePageSectionTracking(sectionItems, sectionItems[0]?.id ?? 'review');
  const sectionNav = (
    <MainPageSectionNav
      ariaLabel="Parking Lot arrival-stage sections"
      items={sectionItems.map((item) => ({ key: item.key, label: item.label }))}
      activeKey={activeSectionId as ParkingLotArrivalRecordSectionKey}
      onSelect={(sectionKey) => scrollToSection(sectionKey)}
    />
  );

  const backToQueue = () => {
    navigate({ pathname: '/parking-lot', search: location.search, hash: '#used-gear-parking-lot' });
  };

  const handleSave = async () => {
    if (!record) {
      return;
    }

    setSaving('save');
    setError(null);
    setSaveMessage(null);

    try {
      const updatedRecord = await saveParkingLotArrivalReviewRecord(record.id, { arrivalDate, sku, storageLocation });
      setContext((current) => current ? { ...current, record: updatedRecord } : current);
      setArrivalDate(dateFieldValue(updatedRecord.fields, 'Arrival Date'));
      setSku(stringFieldValue(updatedRecord.fields, 'SKU'));
      setStorageLocation(stringFieldValue(updatedRecord.fields, STORAGE_LOCATION_FIELD_NAME));
      setSaveMessage('Saved Parking Lot review fields.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save the Parking Lot review fields.');
    } finally {
      setSaving(null);
    }
  };

  const saveWithStatus = async (status: UsedGearWorkflowStatus): Promise<boolean> => {
    if (!record) return false;
    setSaving('move');
    setError(null);
    setSaveMessage(null);
    try {
      const updatedRecord = await moveUsedGearWorkflowRecord(record.id, record.fields, status, buildParkingLotArrivalReviewFields({ arrivalDate, sku, storageLocation }));
      setContext((current) => current ? { ...current, record: updatedRecord } : current);
      return true;
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Unable to move this Parking Lot row.');
      return false;
    } finally {
      setSaving(null);
    }
  };

  const statusMove = useWorkflowStatusMove({
    recordId: record?.id,
    currentStatus: record ? getUsedGearWorkflowStatus(record.fields) : null,
    requestConfirmation,
    getForwardWarnings: () => processingWarnings,
    saveWithStatus,
  });

  const handleSendToTrash = async () => {
    if (!record || unqualifiedReason.trim().length === 0) {
      return;
    }

    setSaving('save');
    setError(null);
    setSaveMessage(null);

    try {
      await markPendingReviewUnqualified(record.id, unqualifiedReason);
      navigate({ pathname: '/trash-review', search: location.search, hash: '#used-gear-trash' });
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Unable to move this Parking Lot row into trash.');
      setSaving(null);
    }
  };

  if (loading) {
    return <LoadingSurface message="Loading Parking Lot review..." />;
  }

  if (!record) {
    return <ErrorSurface title="Unable to load Parking Lot review" message={error ?? 'The selected Parking Lot row could not be loaded.'} />;
  }

  return (
    <WorkflowRecordPageLayout
      eyebrow="Parking Lot"
      title={getUsedGearRecordItemTitle(record.fields, record.id)}
      belowHeader={sectionNav}
      actions={<BackToolbarButton label="Back to Parking Lot" onClick={backToQueue} />}
    >
      <div className="space-y-6">
        {error ? (
          <div className={warningInlineBannerClass}>
            {error}
          </div>
        ) : null}

        {saveMessage ? (
          <div className={successInlineBannerClass}>
            {saveMessage}
          </div>
        ) : null}

        {group ? (
          <section id="group" className={groupedIntakeNoticeSectionClass}>
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <AppSectionTitle title="Grouped Intake" className="border-b-sky-300/25 pt-0" titleClassName="text-lg text-[var(--chip-info-ink)]" />
                <p className="mt-3 max-w-2xl leading-6">
                  This row belongs to {group.label} with {group.records.length} intake rows. Use the group page when the handoff should be reviewed together.
                </p>
              </div>
              <button
                type="button"
                className={groupedIntakeNoticeActionClass}
                onClick={() => navigate(`/parking-lot/arrival/group/${encodeURIComponent(group.id)}${location.search}`)}
              >
                Open Group Review
              </button>
            </div>
          </section>
        ) : null}

        {intakeSnapshot ? (
          <IntakeSnapshotSection
            sectionId="snapshot"
            className="scroll-mt-28"
            title="Intake Snapshot"
            actions={<CompactIconActionButton label="Edit Intake" variant="small-secondary" icon="edit" onClick={() => onOpenManualIntake(record.id)} />}
            fields={intakeSnapshot.fields}
            cards={intakeSnapshot.cards}
          />
        ) : null}

        <div className="grid gap-6">
          <section id="review" className={`${tabSectionSurfaceClass} scroll-mt-28`}>
            <AppSectionTitle title="Parking Lot Review" titleClassName="text-lg" className="pt-0" />
            <h3 className="mt-4 text-xl font-semibold text-[var(--ink)]">Update The Handoff Fields</h3>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
              Keep this review page focused on the fields that usually block the row from moving into testing and photos.
            </p>

            <div className="mt-4 grid gap-4">
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">Arrival Date</span>
                <DatePickerField
                  containerClassName="mt-2 flex gap-2"
                  inputClassName={`${inputClassName} flex-1`}
                  buttonClassName={dateButtonClassName}
                  value={arrivalDate}
                  pickerLabel="Arrival Date"
                  onValueChange={setArrivalDate}
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">SKU</span>
                <input
                  type="text"
                  className={inputClassName}
                  value={sku}
                  onChange={(event) => setSku(event.currentTarget.value)}
                  placeholder="Needed before Testing"
                />
              </label>

              <StorageLocationInput value={storageLocation} onChange={setStorageLocation} disabled={saving !== null} />

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className={tabSectionPrimaryActionClass}
                  onClick={() => {
                    void handleSave();
                  }}
                  disabled={saving !== null}
                >
                  {saving === 'save' ? 'Saving...' : 'Save Review'}
                </button>
              </div>

              <WorkflowStatusSelect
                value={getUsedGearWorkflowStatus(record.fields)}
                options={statusMove.options}
                disabled={saving !== null}
                onChange={(status) => void statusMove.move(status)}
              />
            </div>
          </section>
        </div>

        <UsedGearTrashRouteCard
          sectionId="trash"
          description="Capture the reason clearly when this item should stop in Parking Lot and move into Trash Review."
          reason={unqualifiedReason}
          onReasonChange={setUnqualifiedReason}
          onApplyTemplate={(templateValue) => {
            setUnqualifiedReason((currentValue) => applyUsedGearWorkflowNoteTemplate(currentValue, templateValue));
          }}
          onSubmit={() => {
            void handleSendToTrash();
          }}
          disabled={saving !== null || unqualifiedReason.trim().length === 0}
          textareaClassName={tabFormControlBaseClass}
          isSaving={saving === 'save'}
        />
      </div>
      {confirmationModal}
    </WorkflowRecordPageLayout>
  );
}