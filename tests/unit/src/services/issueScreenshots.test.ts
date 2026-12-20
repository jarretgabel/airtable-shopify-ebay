import { describe, expect, it } from 'vitest';
import { screenshotFilesFrom, validateScreenshots } from '@/services/issueScreenshots';

const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type });

describe('screenshotFilesFrom', () => {
  it('keeps images, drops other files, and names pasted images by time', () => {
    const now = new Date(2026, 11, 19, 17, 5, 9);
    const files = screenshotFilesFrom({ files: [file('image.png', 'image/png'), file('notes.txt', 'text/plain'), file('grid.jpg', 'image/jpeg')] as unknown as FileList }, now);
    expect(files.map((f) => f.name)).toEqual(['pasted-2026-12-19-170509-1.png', 'grid.jpg']);
    expect(files[0].type).toBe('image/png');
  });

  it('returns nothing for a text paste', () => {
    expect(screenshotFilesFrom({ files: [] as unknown as FileList })).toEqual([]);
    expect(screenshotFilesFrom(null)).toEqual([]);
  });
});

describe('validateScreenshots', () => {
  it('accepts the four image types up to 4 MB', () => {
    expect(validateScreenshots([file('a.webp', 'image/webp')])).toBeNull();
    expect(validateScreenshots([file('a.svg', 'image/svg+xml')])).toMatch(/not a JPEG/);
    expect(validateScreenshots([file('a.png', 'image/png', 4 * 1024 * 1024 + 1)])).toMatch(/larger than 4 MB/);
  });
});
