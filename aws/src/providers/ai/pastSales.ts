/** One item we have sold. */
export interface PastSale { make: string; model: string; type: string | null; price: number }

const MAX_SALES = 12;
const MAX_SAME_MODEL = 6;

const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const SAME_BRAND: Record<string, string> = { bw: 'bowerswilkins', bowersandwilkins: 'bowerswilkins' };
const brand = (make: string) => SAME_BRAND[plain(make)] ?? plain(make);
/** The parts of a model name with a number in them ("MC275", "ls15"), which is what tells models apart. */
const modelNumbers = (model: string) => [...model.toLowerCase().split(/[^a-z0-9]+/), plain(model)].filter((part) => /\d/.test(part) && part.length >= 3);

export function isSameModel(a: string, b: string): boolean {
  if (plain(a) && plain(a) === plain(b)) return true;
  const numbers = modelNumbers(b);
  return modelNumbers(a).some((part) => numbers.includes(part));
}

/** Our own sales that help price an item: the same model first, then others from the brand. `sales` is newest first. */
export function salesLike(item: { make: string | null; model: string | null }, sales: PastSale[]): PastSale[] {
  if (!item.make || !brand(item.make)) return [];
  const sameBrand = sales.filter((sale) => brand(sale.make) === brand(item.make!));
  const sameModel = sameBrand.filter((sale) => isSameModel(item.model ?? '', sale.model)).slice(0, MAX_SAME_MODEL);
  return [...sameModel, ...sameBrand.filter((sale) => !sameModel.includes(sale))].slice(0, MAX_SALES);
}
