import { useEffect, useState } from 'react';
import { getInventoryDirectoryStorageLocation } from '@/services/inventoryDirectory';
import { saveUsedGearStorageLocation } from '@/services/usedGearQueue';

/** Local edit state for a page that saves Storage Location on its own (the Listings page). */
export function useStorageLocationSave(recordId: string, fields: Record<string, unknown>) {
  const storedValue = getInventoryDirectoryStorageLocation(fields);
  const [savedValue, setSavedValue] = useState(storedValue);
  const [value, setValue] = useState(storedValue);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSavedValue(storedValue);
    setValue(storedValue);
  }, [recordId, storedValue]);

  const changeValue = (nextValue: string) => {
    setValue(nextValue);
    setSaved(false);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const record = await saveUsedGearStorageLocation(recordId, value);
      const nextValue = getInventoryDirectoryStorageLocation(record.fields);
      setSavedValue(nextValue);
      setValue(nextValue);
      setSaved(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save Storage Location.');
    } finally {
      setSaving(false);
    }
  };

  return { value, changeValue, save, saving, error, saved, isDirty: value.trim() !== savedValue.trim() };
}
