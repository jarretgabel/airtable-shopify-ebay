export const MAX_ISSUE_SCREENSHOTS = 8;
export const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
export const SCREENSHOT_ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export function validateScreenshots(files: File[]): string | null {
  const bad = files.find((file) => !/^image\/(jpeg|png|gif|webp)$/.test(file.type));
  if (bad) return `${bad.name} is not a JPEG, PNG, GIF or WebP image.`;
  const big = files.find((file) => file.size > MAX_SCREENSHOT_BYTES);
  return big ? `${big.name} is larger than 4 MB.` : null;
}

/** Adds up to the limit and says why anything was left out. */
export function addScreenshots(current: number, incoming: File[]): { accepted: File[]; problem: string | null } {
  const problem = validateScreenshots(incoming);
  if (problem) return { accepted: [], problem };
  const room = Math.max(MAX_ISSUE_SCREENSHOTS - current, 0);
  return { accepted: incoming.slice(0, room), problem: incoming.length > room ? `An issue can have at most ${MAX_ISSUE_SCREENSHOTS} screenshots.` : null };
}

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };

/**
 * Image files from a paste or drop. Browsers name every pasted image "image.png", so those get a
 * dated name that still reads well in the issue history.
 */
export function screenshotFilesFrom(transfer: Pick<DataTransfer, 'files'> | null, now = new Date()): File[] {
  const images = Array.from(transfer?.files ?? []).filter((file) => file.type.startsWith('image/'));
  const pad = (n: number) => String(n).padStart(2, '0');
  // Local time, as the person pasting sees it.
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return images.map((file, index) => {
    if (file.name && !/^image\.\w+$/i.test(file.name)) return file;
    const suffix = images.length > 1 ? `-${index + 1}` : '';
    return new File([file], `pasted-${stamp}${suffix}.${EXTENSIONS[file.type] ?? 'png'}`, { type: file.type });
  });
}
