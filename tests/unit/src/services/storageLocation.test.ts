import { describe, expect, it } from 'vitest';
import { buildStorageLocationUpdate } from '@/services/storageLocation';

describe('buildStorageLocationUpdate', () => {
  it('trims the value', () => {
    expect(buildStorageLocationUpdate('  Bin 6 ')).toEqual({ 'Storage Location': 'Bin 6' });
  });

  it('clears the stored value when the input is empty', () => {
    expect(buildStorageLocationUpdate('   ')).toEqual({ 'Storage Location': null });
  });
});
