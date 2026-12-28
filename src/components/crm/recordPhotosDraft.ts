/** Signal Path CRM: photos the team picks for a lead or deal (#69). There is nowhere to store them yet, so they are only previewed. */
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const MAX_PHOTOS = 12;
/** The same limit as the app's other direct photo uploads. */
export const MAX_PHOTO_MB = 40;

/** Adds what fits and says why anything was left out. */
export function addPhotos(current: File[], picked: File[]): { files: File[]; problem: string | null } {
  const isPhoto = (file: File) => PHOTO_ACCEPT.split(',').includes(file.type);
  const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
  const problems = new Set<string>();
  const files = [...current];
  for (const file of picked) {
    if (!isPhoto(file)) problems.add(`${file.name} is not a JPEG, PNG or WebP photo.`);
    else if (file.size > MAX_PHOTO_MB * 1024 * 1024) problems.add(`${file.name} is larger than ${MAX_PHOTO_MB} MB.`);
    else if (files.some((other) => same(other, file))) continue;
    else if (files.length >= MAX_PHOTOS) problems.add(`Up to ${MAX_PHOTOS} photos at a time.`);
    else files.push(file);
  }
  return { files, problem: problems.size ? [...problems].join(' ') : null };
}
