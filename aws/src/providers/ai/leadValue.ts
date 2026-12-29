import { askForJson, unusableAnswer, type TokenUsage } from './jsonAnswer.js';
import { removePersonalDetails } from './leadTriage.js';
import { LEAD_VALUE_SYSTEM_PROMPT } from './leadValuePrompt.js';
import { salesLike, type PastSale } from './pastSales.js';

/** Fixed here, not read from ANTHROPIC_MODEL, because the accuracy was measured on this one. */
export const LEAD_VALUE_MODEL = 'claude-opus-5-6';

export const CONFIDENCES = ['high', 'medium', 'low'] as const;
export type Confidence = (typeof CONFIDENCES)[number];

export interface ValueItem {
  make: string | null;
  model: string | null;
  condition: string | null;
  issues: string | null;
  /** What we know about the seller. Never sent; used to take it out of their notes. */
  sellerDetails: Array<string | null>;
}

export interface ItemValue { low: number; likely: number; high: number; confidence: Confidence; explanation: string; usage: TokenUsage }

const LABEL = 'Value estimate';
const MAX_PRICE = 1_000_000;
const flat = (value: string) => value.replace(/[<>]/g, ' ').trim();

/** The gear as it is sent. Null when the seller didn't say what it is, so there is nothing to price. */
export function describeItem(item: ValueItem): string | null {
  const gear = (value: string | null) => flat(removePersonalDetails(value ?? '')).slice(0, 200);
  if (!gear(item.make) && !gear(item.model)) return null;
  const condition = [item.condition, item.issues].filter((value): value is string => Boolean(value?.trim()))
    .map((value) => flat(removePersonalDetails(value, item.sellerDetails)).slice(0, 500)).join('. ');
  return `Make: ${gear(item.make) || 'not given'}\nModel: ${gear(item.model) || 'not given'}\nCondition: ${condition || 'not given'}`;
}

const describeSale = (sale: PastSale) => `${flat(sale.model)} (${flat(sale.type ?? '') || 'type not recorded'}): $${Math.round(sale.price)}`;

/** Exactly what is sent about an item: the gear, and what we sold similar gear for. */
export function valueQuestion(item: ValueItem, sales: PastSale[]): string {
  return `<item>\n${describeItem(item)}\n</item>\n<our_earlier_sales>\n${salesLike(item, sales).map(describeSale).join('\n') || 'None from this brand.'}\n</our_earlier_sales>`;
}

const SCHEMA = {
  type: 'object',
  properties: {
    explanation: { type: 'string', description: 'One plain sentence, under 25 words, on what decided it.' },
    low: { type: 'integer' }, likely: { type: 'integer' }, high: { type: 'integer' },
    confidence: { type: 'string', enum: CONFIDENCES },
  },
  required: ['explanation', 'low', 'likely', 'high', 'confidence'],
  additionalProperties: false,
};

export function parseValueAnswer(text: string): Omit<ItemValue, 'usage'> {
  let answer: Record<string, unknown>;
  try { answer = JSON.parse(text) ?? {}; } catch { throw unusableAnswer(LABEL, 'not JSON'); }
  const { low, likely, high, confidence, explanation } = answer;
  const prices = [low, likely, high] as number[];
  if (!prices.every(Number.isInteger) || prices[0] < 0 || prices[1] < 1 || prices[2] > MAX_PRICE) throw unusableAnswer(LABEL, 'price out of range');
  if (prices[0] > prices[1] || prices[1] > prices[2]) throw unusableAnswer(LABEL, 'prices out of order');
  if (!CONFIDENCES.includes(confidence as Confidence)) throw unusableAnswer(LABEL, 'unknown confidence');
  if (typeof explanation !== 'string' || !explanation.trim()) throw unusableAnswer(LABEL, 'no explanation');
  return { low: prices[0], likely: prices[1], high: prices[2], confidence: confidence as Confidence, explanation: explanation.trim().slice(0, 300) };
}

/** Prices one item. Throws when there is no clear answer. */
export async function estimateValue(item: ValueItem, sales: PastSale[]): Promise<ItemValue> {
  const { text, usage } = await askForJson({ model: LEAD_VALUE_MODEL, system: LEAD_VALUE_SYSTEM_PROMPT, schema: SCHEMA, content: valueQuestion(item, sales), label: LABEL });
  return { ...parseValueAnswer(text), usage };
}
