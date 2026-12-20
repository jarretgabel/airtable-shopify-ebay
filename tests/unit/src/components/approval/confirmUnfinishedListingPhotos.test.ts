import { describe, expect, it, vi } from 'vitest';
import { buildUnfinishedListingPhotoConfirmation, confirmUnfinishedListingPhotos } from '@/components/approval/confirmUnfinishedListingPhotos';

const s3 = (name: string) => `/api/media/used-gear-workflow/rec1/${name}`;
const withImages = (...images: Array<[string, string]>) => ({
  'Workflow Image Metadata JSON': JSON.stringify(images.map(([filename, sourceStage]) => ({ url: s3(filename), filename, sourceStage, includedInListing: true }))),
});

describe('confirmUnfinishedListingPhotos', () => {
  it('warns the same way for Shopify and eBay when only testing shots would publish', () => {
    for (const channel of ['Shopify', 'eBay']) {
      const request = buildUnfinishedListingPhotoConfirmation(withImages(['bench.jpg', 'testing']), 'publish', channel);
      expect(request).toMatchObject({ title: 'No finished photos', confirmLabel: 'Publish anyway', cancelLabel: 'Go back' });
      expect(request?.message).toContain(channel);
      expect(request?.bullets?.[0]).toMatch(/testing-stage shots or original photos/);
    }
  });

  it('does not ask when a finished photo is included', async () => {
    const requestConfirmation = vi.fn();
    await expect(confirmUnfinishedListingPhotos(withImages(['front-processed.jpg', 'photos']), 'approve', 'eBay', requestConfirmation)).resolves.toBe(true);
    expect(requestConfirmation).not.toHaveBeenCalled();
  });

  it('returns the user choice when there are no photos at all', async () => {
    for (const choice of [true, false]) {
      const requestConfirmation = vi.fn(async () => choice);
      await expect(confirmUnfinishedListingPhotos({}, 'approve', 'Shopify', requestConfirmation)).resolves.toBe(choice);
      expect(requestConfirmation).toHaveBeenNthCalledWith(1, expect.objectContaining({ title: 'No finished photos', confirmLabel: 'Approve anyway' }));
    }
  });
});
