import { dollars, listingText, type ActiveListing, type PublicListing } from '../publicListing.js';
import { HttpError } from '../../shared/errors.js';
import { callTradingApi, extractTagValue, getValidUserToken } from './client.js';

const PER_PAGE = 200;
const MAX_PAGES = 5;

const request = (call: string, body: string) => `<?xml version="1.0" encoding="utf-8"?><${call}Request xmlns="urn:ebay:apis:eBLBaseComponents">${body}</${call}Request>`;

/** Every active listing on the eBay account, including ones made outside this app. */
export async function listEbayListings(): Promise<ActiveListing[]> {
  const token = await getValidUserToken();
  const listings: ActiveListing[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const xml = await callTradingApi(token, 'GetMyeBaySelling', request('GetMyeBaySelling', [
      `<ActiveList><Include>true</Include><Pagination><EntriesPerPage>${PER_PAGE}</EntriesPerPage><PageNumber>${page}</PageNumber></Pagination></ActiveList>`,
      '<OutputSelector>ActiveList.ItemArray.Item.ItemID,ActiveList.ItemArray.Item.Title,ActiveList.PaginationResult</OutputSelector>',
    ].join('')));
    for (const block of xml.match(/<Item>[\s\S]*?<\/Item>/g) ?? []) {
      listings.push({ source: 'ebay', id: extractTagValue(block, 'ItemID'), title: extractTagValue(block, 'Title'), brand: null });
    }
    if (page >= Number(extractTagValue(xml, 'TotalNumberOfPages') || 1)) break;
  }
  return listings;
}

/** Only the public fields are asked for: eBay's full answer also holds bidder and account details. */
const FIELDS = [
  'Title', 'Description', 'ConditionDisplayName', 'ConditionDescription', 'ItemSpecifics', 'ListingType', 'SellingStatus.CurrentPrice', 'SellingStatus.ListingStatus',
  'ReturnPolicy.ReturnsAccepted', 'ReturnPolicy.ReturnsWithin', 'ShippingDetails.ShippingServiceOptions.FreeShipping',
];

export function parseEbayListing(id: string, xml: string): PublicListing {
  const value = (tag: string) => extractTagValue(xml, tag);
  const price = Number(/<CurrentPrice\b[^>]*>([\d.]+)</.exec(xml)?.[1]);
  const currency = /<CurrentPrice\b[^>]*currencyID="([A-Z]+)"/.exec(xml)?.[1] ?? 'USD';
  const auction = value('ListingType') === 'Chinese';
  const active = value('ListingStatus') === 'Active';
  const specifics = (xml.match(/<NameValueList>[\s\S]*?<\/NameValueList>/g) ?? []).map((block) => {
    const values = [...block.matchAll(/<Value>([\s\S]*?)<\/Value>/g)].map((match) => extractTagValue(match[0], 'Value'));
    return `${extractTagValue(block, 'Name')}: ${values.join(', ')}`;
  });
  const returns = [value('ReturnsAccepted'), value('ReturnsWithin')].filter(Boolean).join(', ');
  const labelled = ([['Condition', value('ConditionDisplayName')], ['Condition notes', value('ConditionDescription')], ['Returns', returns]] as const)
    .filter(([, text]) => text).map(([label, text]) => `${label}: ${text}`);
  return {
    source: 'ebay', id, title: value('Title'), brand: null, active, available: active,
    price: Number.isFinite(price) && price > 0 ? `${currency === 'USD' ? dollars(price) : `${price} ${currency}`}${auction ? ' (current bid in an auction)' : ''}` : null,
    details: [...labelled, ...(value('FreeShipping') === 'true' ? ['Shipping: a free US shipping option is offered'] : []), ...specifics],
    description: listingText(value('Description')),
  };
}

export async function getEbayListing(id: string): Promise<PublicListing | null> {
  try {
    return parseEbayListing(id, await callTradingApi(await getValidUserToken(), 'GetItem', request('GetItem', [
      `<ItemID>${id}</ItemID><DetailLevel>ReturnAll</DetailLevel><IncludeItemSpecifics>true</IncludeItemSpecifics>`,
      `<OutputSelector>${FIELDS.map((field) => `Item.${field}`).join(',')}</OutputSelector>`,
    ].join(''))));
  } catch (error) {
    // 17: the item was deleted, or never existed.
    if (error instanceof HttpError && /\b17: /.test(error.message)) return null;
    throw error;
  }
}
