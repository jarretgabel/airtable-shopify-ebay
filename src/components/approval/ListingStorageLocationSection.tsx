import { StorageLocationInput } from '@/components/tabs/StorageLocationInput';
import { tabFormSecondaryActionClass, tabFormHelpClass, tabSectionSurfaceClass, warningInlineBannerClass } from '@/components/tabs/uiClasses';
import { useStorageLocationSave } from '@/hooks/useStorageLocationSave';
import type { AirtableRecord } from '@/types/airtable';

interface ListingStorageLocationSectionProps {
  record: AirtableRecord;
  disabled: boolean;
}

/** Storage Location on the Listings page. Saved on its own, straight to the item; never sent to Shopify or eBay. */
export function ListingStorageLocationSection({ record, disabled }: ListingStorageLocationSectionProps) {
  const storage = useStorageLocationSave(record.id, record.fields);

  return (
    <section className={tabSectionSurfaceClass}>
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          void storage.save();
        }}
      >
        <div className="min-w-0 flex-1">
          <StorageLocationInput value={storage.value} onChange={storage.changeValue} disabled={disabled || storage.saving} />
        </div>
        <button
          type="submit"
          className={`${tabFormSecondaryActionClass} sm:mb-5`}
          disabled={disabled || storage.saving || !storage.isDirty}
        >
          {storage.saving ? 'Saving...' : 'Save Location'}
        </button>
      </form>
      {storage.error ? <div role="alert" className={`${warningInlineBannerClass} mt-3`}>{storage.error}</div> : null}
      {storage.saved ? <p role="status" className={`${tabFormHelpClass} mb-0`}>Storage Location saved.</p> : null}
    </section>
  );
}
