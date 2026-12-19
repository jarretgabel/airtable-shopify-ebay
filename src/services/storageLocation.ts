// Storage Location (#34, #42): free text for where an item physically sits ("Bin 6").
// Postgres only and internal: the Shopify and eBay mappers never read it.
export const STORAGE_LOCATION_FIELD_NAME = 'Storage Location';
export const STORAGE_LOCATION_LABEL = 'Storage Location';
export const STORAGE_LOCATION_HELP = 'Where the item sits now, e.g. Bin 6 or Palette 3. Internal only.';

/** The record update for a Storage Location input; an empty input clears the stored value. */
export function buildStorageLocationUpdate(value: string): Record<typeof STORAGE_LOCATION_FIELD_NAME, string | null> {
  const trimmed = value.trim();
  return { [STORAGE_LOCATION_FIELD_NAME]: trimmed.length > 0 ? trimmed : null };
}
