import {
  getPublishableWorkflowImageMetadata,
  parseWorkflowImageMetadata,
} from '@/services/workflowImageMetadata';

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function toPhotoHtml(photo: { url: string; alt: string }, className = 'ph'): string {
  return `<div class="${className}"><img src="${escapeAttribute(photo.url)}" alt="${escapeAttribute(photo.alt)}"></div>`;
}

/** Fills a template's photo slots with the photos the listing will publish; without photos the slots disappear. */
export function fillEbayTemplatePhotos(templateHtml: string, rawImageMetadata: unknown): string {
  const [mainPhoto, ...morePhotos] = getPublishableWorkflowImageMetadata(parseWorkflowImageMetadata(rawImageMetadata));
  const mainPhotoHtml = mainPhoto ? toPhotoHtml(mainPhoto, 'ph hero') : '';
  const galleryHtml = morePhotos.length > 0
    ? `<div class="sec photos"><h2>Photos</h2><div class="grid">${morePhotos.map((photo) => toPhotoHtml(photo)).join('')}</div></div>`
    : '';

  return templateHtml
    .replace('{{main_photo}}', () => mainPhotoHtml)
    .replace('{{photo_gallery}}', () => galleryHtml);
}

/** Points body photos at their eBay-hosted copies, since the source URLs are not meant for buyers. */
export function replaceEbayBodyPhotoUrls(bodyHtml: string, sourceUrls: string[], hostedUrls: string[]): string {
  return sourceUrls.reduce((html, sourceUrl, index) => {
    const hostedUrl = hostedUrls[index];
    if (!hostedUrl || hostedUrl === sourceUrl) return html;
    return html.split(`src="${escapeAttribute(sourceUrl)}"`).join(`src="${escapeAttribute(hostedUrl)}"`);
  }, bodyHtml);
}
