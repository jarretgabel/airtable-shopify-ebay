import { HttpError } from '../../shared/errors.js';
import { requireSecret } from '../../shared/secrets.js';

export interface TokenUsage { input: number; output: number }

/** The model answered, but not with something we can use. Callers count these against the item, unlike an outage. */
export const unusableAnswer = (label: string, detail: string) => new HttpError(502, `${label} gave no usable answer: ${detail}`, { service: 'ai', code: 'AI_INVALID_RESPONSE', retryable: true });

/** One short question to Claude with an answer in a fixed JSON shape. The caller still checks the values. */
export async function askForJson({ model, system, schema, content, label, timeoutMs = 60_000 }: { model: string; system: string; schema: object; content: string; label: string; timeoutMs?: number }): Promise<{ text: string; usage: TokenUsage }> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': requireSecret('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content }],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: { message?: string } };
    throw new HttpError(response.status, `Anthropic API error ${response.status}: ${body.error?.message ?? 'no details'}`, {
      service: 'ai', code: 'AI_PROVIDER_ERROR', retryable: response.status >= 500 || response.status === 429,
    });
  }
  const data = await response.json() as {
    stop_reason?: string; content?: Array<{ type?: string; text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
  };
  if (data.stop_reason !== 'end_turn') throw unusableAnswer(label, `stopped with ${data.stop_reason}`);
  const usage = data.usage ?? {};
  return {
    text: (data.content ?? []).filter((block) => block.type === 'text').map((block) => block.text ?? '').join(''),
    usage: { input: (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0), output: usage.output_tokens ?? 0 },
  };
}
