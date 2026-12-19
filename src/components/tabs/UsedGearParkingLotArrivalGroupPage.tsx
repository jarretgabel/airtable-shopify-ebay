import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BackToolbarButton } from '@/components/app/BackToolbarButton';
import { CompactIconActionButton } from '@/components/app/CompactIconActionButton';
import { MainPageSectionNav } from '@/components/app/MainPageSectionNav';
import { SecondaryActionButton } from '@/components/app/SecondaryActionButton';
import { usePageSectionTracking } from '@/components/app/usePageSectionTracking';
import { DatePickerField } from '@/components/tabs/date-picker-field';
import { WorkflowRecordPageLayout } from '@/components/app/WorkflowRecordPageLayout';
import { ErrorSurface, LoadingSurface } from '@/components/app/StateSurfaces';
import { displayInventoryValue } from '@/services/inventoryDirectory';
import { buildUsedGearParkingLotArrivalReviewPath } from '@/services/usedGearOperationalRouting';
import {
  loadParkingLotArrivalGroup,
  saveParkingLotArrivalReviewRecord,
  type UsedGearWorkflowGroup,
} from '@/services/usedGearQueue';
import type { AirtableRecord } from '@/types/airtable';

interface UsedGearParkingLotArrivalGroupPageProps {
  onBackToParkingLot: () => void;
  groupId: string;
  onOpenManualIntake: (recordId: string) => void;
}

type ParkingLotArrivalGroupSectionKey = 'review';

interface ParkingLotArrivalGroupRecordEditor {
  arrivalDate: string;
  sku: string;
}

function stringFieldValue(record: AirtableRecord, fieldName: string): string {
  const value = record.fields[fieldName];
  return typeof value === 'string' ? value : '';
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

export function UsedGearParkingLotArrivalGroupPage({
  groupId,
  onBackToParkingLot,
  onOpenManualIntake,
}: UsedGearParkingLotArrivalGroupPageProps) {
  const [group, setGroup] = useState<UsedGearWorkflowGroup | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [recordEditors, setRecordEditors] = useState<Record<string, ParkingLotArrivalGroupRecordEditor>>({});

  useEffect(() => {
    let cancelled = false;

    const loadGroup = async () => {
      setLoading(true);
      setError(null);

      try {
        const nextGroup = await loadParkingLotArrivalGroup(groupId);
        if (!cancelled) {
          const sortedRecords = sortGroupRecords(nextGroup.records);
          setGroup({ ...nextGroup, records: sortedRecords });
          setRecordEditors(Object.fromEntries(sortedRecords.map((record) => [record.id, {
            arrivalDate: stringFieldValue(record, 'Arrival Date').slice(0, 10),
            sku: stringFieldValue(record, 'SKU'),
          }])));
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load the selected Parking Lot handoff set.');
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
  const sectionItems = useMemo<Array<{ id: ParkingLotArrivalGroupSectionKey; key: ParkingLotArrivalGroupSectionKey; label: string }>>(() => [
    { id: 'review', key: 'review', label: 'Group Review' },
  ], []);
  const { activeSectionId, scrollToSection } = usePageSectionTracking(sectionItems, 'review');
  const navigate = useNavigate();
  const location = useLocation();
  const sectionNav = (
    <MainPageSectionNav
      ariaLabel="Parking Lot arrival-stage group sections"
      items={sectionItems.map((item) => ({ key: item.key, label: item.label }))}
      activeKey={activeSectionId as ParkingLotArrivalGroupSectionKey}
      onSelect={(sectionKey) => scrollToSection(sectionKey)}
    />
  );
  const dateButtonClassName = 'inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20';
  const inputClassName = 'w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)] outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20';
  const handleSaveReview = async () => {
    if (records.length === 0) {
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const updatedRecords = await Promise.all(records.map((record) => {
        const editor = recordEditors[record.id];
        return saveParkingLotArrivalReviewRecord(record.id, {
          arrivalDate: editor?.arrivalDate ?? '',
          sku: editor?.sku ?? '',
        });
      }));
      const sortedRecords = sortGroupRecords(updatedRecords);
      setGroup((currentGroup) => currentGroup ? { ...currentGroup, records: sortedRecords } : currentGroup);
      setRecordEditors(Object.fromEntries(sortedRecords.map((record) => [record.id, {
        arrivalDate: stringFieldValue(record, 'Arrival Date').slice(0, 10),
        sku: stringFieldValue(record, 'SKU'),
      }])));
      setSuccessMessage('Saved Parking Lot review fields for this batch.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save the Parking Lot review fields for this batch.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingSurface message="Loading Parking Lot handoff..." />;
  }

  if (!group) {
    return <ErrorSurface title="Unable to load Parking Lot handoff" message={error ?? 'The selected Parking Lot set could not be loaded.'} />;
  }

  return (
    <WorkflowRecordPageLayout
      eyebrow="Parking Lot"
      title={group.label}
      belowHeader={sectionNav}
      actions={(
        <BackToolbarButton label="Back to Parking Lot" onClick={onBackToParkingLot} />
      )}
    >
        {error ? <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-sm text-[var(--chip-warning-ink)]">{error}</div> : null}
        {successMessage ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-[var(--chip-success-ink)]">{successMessage}</div> : null}

        <section id="review" className="scroll-mt-28">
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] pb-3 pt-1">
              <h2 className="m-0 text-[1.05rem] font-semibold text-[var(--ink)]">Group Review</h2>
            </div>
            <div className="mt-5 grid gap-4 xl:grid-cols-2">
              {records.map((record) => {
                return (
                  <article key={record.id} className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4 shadow-[0_8px_24px_rgba(17,32,49,0.05)]">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <div className="min-w-0">
                        <div className="text-lg font-semibold text-[var(--ink)]">{displayInventoryValue(record.fields.Make)} · {displayInventoryValue(record.fields.Model)}</div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 md:justify-end">
                        <CompactIconActionButton label="Open Item" variant="small-secondary" icon="open" onClick={() => navigate({ pathname: buildUsedGearParkingLotArrivalReviewPath(record.id), search: location.search })} />
                        <CompactIconActionButton label="Open Intake" variant="small-secondary" icon="edit" onClick={() => onOpenManualIntake(record.id)} />
                      </div>
                    </div>

                      <div className="mt-4 border-t border-[var(--line)] pt-4 grid gap-4">
                        <label className="block">
                          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">Arrival Date</span>
                          <DatePickerField
                            containerClassName="mt-2 flex gap-2"
                            inputClassName={`${inputClassName} flex-1`}
                            buttonClassName={dateButtonClassName}
                            value={recordEditors[record.id]?.arrivalDate ?? ''}
                            pickerLabel="Arrival Date"
                            onValueChange={(nextValue) => {
                              setRecordEditors((currentEditors) => ({
                                ...currentEditors,
                                [record.id]: {
                                  ...currentEditors[record.id],
                                  arrivalDate: nextValue,
                                },
                              }));
                            }}
                          />
                        </label>

                        <label className="block">
                          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">SKU</span>
                          <input
                            type="text"
                            aria-label="SKU"
                            className={`${inputClassName} mt-2`}
                            value={recordEditors[record.id]?.sku ?? ''}
                            onChange={(event) => {
                              const nextValue = event.currentTarget.value;
                              setRecordEditors((currentEditors) => ({
                                ...currentEditors,
                                [record.id]: {
                                  ...currentEditors[record.id],
                                  sku: nextValue,
                                },
                              }));
                            }}
                            placeholder="Required before processing is complete"
                          />
                        </label>
                      </div>
                  </article>
                );
              })}
            </div>

            <div className="mt-6">
              <SecondaryActionButton
                className="w-full py-3"
                onClick={() => {
                  void handleSaveReview();
                }}
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save Review'}
              </SecondaryActionButton>
            </div>
            <p className="mt-3 m-0 text-sm text-[var(--muted)]">Statuses change one item at a time: use Open Item to move an item to Testing or send it to Trash.</p>
          </div>
        </section>
    </WorkflowRecordPageLayout>
  );
}