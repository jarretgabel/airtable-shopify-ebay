import { describe, expect, it } from 'vitest';
import { EBAY_LISTING_TEMPLATE_HTML } from '@/components/approval/listingApprovalEbayConstants';
import { buildEbayBodyHtmlFromTemplate } from '@/services/ebayBodyHtml';
import { fillEbayTemplatePhotos, replaceEbayBodyPhotoUrls } from '@/services/ebayTemplatePhotos';

const template = EBAY_LISTING_TEMPLATE_HTML;

function photo(name: string, sortOrder: number, includedInListing = true) {
  return {
    url: `/api/media/used-gear-workflow/uc?id=${name}&v=1`,
    filename: `${name}.jpg`,
    alt: `${name} "view"`,
    sortOrder,
    sourceStage: 'photos',
    includedInListing,
  };
}

const metadata = JSON.stringify([photo('front', 1), photo('back', 2), photo('hidden', 3, false)]);

describe('Gallery White eBay template', () => {
  it('fills every slot from listing data', () => {
    const html = buildEbayBodyHtmlFromTemplate(
      fillEbayTemplatePhotos(template, metadata),
      'McIntosh MC275',
      'Tube amp description',
      '',
      'Fully tested.',
      '',
      '',
      { shippingWeight: '42 lbs' },
      'About text',
      '<p>Sold as-is</p>',
    );
    const page = new DOMParser().parseFromString(html, 'text/html');

    expect(html).not.toContain('{{');
    expect(html).not.toContain('-LINK');
    expect(page.querySelector('h1')?.textContent).toBe('McIntosh MC275');
    expect(page.getElementById('template-copy')?.innerHTML).toBe('<p>Sold as-is</p>');
    expect(page.getElementById('about')?.textContent).toBe('About text');
    expect([...page.querySelectorAll('#key-features tr')].map((row) => row.textContent?.trim().replace(/\s+/g, ' ')))
      .toEqual(['Testing NotesFully tested.', 'Shipping Weight42 lbs']);
    expect(page.querySelector('.hero img')?.getAttribute('src')).toBe('/api/media/used-gear-workflow/uc?id=front&v=1');
    expect(page.querySelector('.hero img')?.getAttribute('alt')).toBe('front "view"');
    expect([...page.querySelectorAll('.grid img')].map((image) => image.getAttribute('src')))
      .toEqual(['/api/media/used-gear-workflow/uc?id=back&v=1']);
  });

  it('drops the photo sections when the listing has no approved photos', () => {
    const page = new DOMParser().parseFromString(fillEbayTemplatePhotos(template, undefined), 'text/html');

    expect(page.querySelector('.hero')).toBeNull();
    expect(page.querySelector('.photos')).toBeNull();
    expect(page.body.textContent).not.toContain('{{main_photo}}');
    expect(page.body.textContent).not.toContain('{{photo_gallery}}');
  });

  it('swaps source photo URLs for their eBay-hosted copies', () => {
    const html = replaceEbayBodyPhotoUrls(
      fillEbayTemplatePhotos(template, metadata),
      [photo('front', 1).url, photo('back', 2).url],
      ['https://i.ebayimg.com/front.jpg', 'https://i.ebayimg.com/back.jpg'],
    );

    expect(html).not.toContain('/api/media/used-gear-workflow/');
    expect(html).toContain('src="https://i.ebayimg.com/front.jpg"');
    expect(html).toContain('src="https://i.ebayimg.com/back.jpg"');
  });
});
