/**
 * Listing images come only from the S3 media archive, served under `/api/media/used-gear-workflow/`
 * (absolute or relative). Anything else, such as an old Airtable attachment link, is never published.
 */
export function isHostedWorkflowImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed, 'https://media.invalid');
    return parsed.pathname.startsWith('/api/media/used-gear-workflow/')
      && (parsed.protocol === 'https:' || parsed.protocol === 'http:');
  } catch {
    return false;
  }
}

/** A copy of a listing image that eBay already hosts (uploaded from S3 before publishing). */
export function isEbayHostedImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase().endsWith('.ebayimg.com');
  } catch {
    return false;
  }
}
