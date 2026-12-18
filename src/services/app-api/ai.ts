import type { AssistantStatusChange } from '@contracts/usedGearWorkflowStatuses';
import type { EquipmentIdentification } from '@/services/equipmentAI';
import { isAppApiHttpError } from './errors';
import { getLambdaAiProviderHint } from './flags';
import { postJson } from './http';

interface AIProviderStatus {
  provider: 'github' | 'openai' | 'backend' | 'none';
  key: string;
}

function toAiError(error: unknown): Error {
  if (isAppApiHttpError(error)) {
    return new Error(error.message);
  }

  return error instanceof Error ? error : new Error(String(error));
}

export async function identifyEquipment(
  base64: string,
  mimeType = 'image/jpeg',
): Promise<EquipmentIdentification> {
  try {
    return await postJson<EquipmentIdentification>('/api/ai/identify-equipment', { base64, mimeType });
  } catch (error) {
    throw toAiError(error);
  }
}

export async function generateListingDescription(
  fields: Record<string, string>,
  existingDescription = '',
): Promise<string> {
  try {
    const result = await postJson<{ description: string }>('/api/ai/generate-description', {
      fields,
      existingDescription,
    });
    if (typeof result.description !== 'string' || !result.description.trim()) {
      throw new Error('The AI service returned no description.');
    }
    return result.description;
  } catch (error) {
    throw toAiError(error);
  }
}

export async function generateListingTitle(
  fields: Record<string, string>,
  existingTitle = '',
): Promise<string> {
  try {
    const result = await postJson<{ title: string }>('/api/ai/generate-description', {
      kind: 'title',
      fields,
      existingDescription: existingTitle,
    });
    if (typeof result.title !== 'string' || !result.title.trim()) {
      throw new Error('The AI service returned no title. Restart the API so it has the latest version.');
    }
    return result.title;
  } catch (error) {
    throw toAiError(error);
  }
}

export async function generateListingSeoText(
  kind: 'seoTitle' | 'seoDescription',
  fields: Record<string, string>,
  existing = '',
): Promise<string> {
  try {
    const result = await postJson<{ seoTitle?: string; seoDescription?: string }>('/api/ai/generate-description', {
      kind,
      fields,
      existingDescription: existing,
    });
    const text = kind === 'seoTitle' ? result.seoTitle : result.seoDescription;
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('The AI service returned no text. Restart the API so it has the latest version.');
    }
    return text;
  } catch (error) {
    throw toAiError(error);
  }
}

export type CategoryTarget = 'shopify' | 'ebay';

export interface CategoryCandidate {
  id: string;
  label: string;
}

export async function generateListingCategoryQueries(
  target: CategoryTarget,
  fields: Record<string, string>,
): Promise<string[]> {
  try {
    const result = await postJson<{ queries?: string[] }>('/api/ai/generate-description', {
      kind: 'categoryQueries',
      target,
      fields,
    });
    if (!Array.isArray(result.queries)) {
      throw new Error('The AI service returned no category search. Restart the API so it has the latest version.');
    }
    return result.queries.filter((query) => typeof query === 'string' && query.trim());
  } catch (error) {
    throw toAiError(error);
  }
}

export async function pickListingCategory(
  target: CategoryTarget,
  fields: Record<string, string>,
  candidates: CategoryCandidate[],
): Promise<string | null> {
  try {
    const result = await postJson<{ id?: string | null }>('/api/ai/generate-description', {
      kind: 'categoryPick',
      target,
      fields,
      candidates,
    });
    return typeof result.id === 'string' && result.id.trim() ? result.id : null;
  } catch (error) {
    throw toAiError(error);
  }
}

export async function pickListingCollections(
  fields: Record<string, string>,
  candidates: CategoryCandidate[],
): Promise<string[]> {
  try {
    const result = await postJson<{ ids?: string[] }>('/api/ai/generate-description', {
      kind: 'collectionsPick',
      fields,
      candidates,
    });
    if (!Array.isArray(result.ids)) {
      throw new Error('The AI service returned no collections. Restart the API so it has the latest version.');
    }
    return result.ids.filter((id) => typeof id === 'string' && id.trim());
  } catch (error) {
    throw toAiError(error);
  }
}

export interface ListingTagSuggestions {
  tags: string[];
  newTags: string[];
}

export async function pickListingTags(
  fields: Record<string, string>,
  vocabulary: string[],
): Promise<ListingTagSuggestions> {
  try {
    const result = await postJson<{ tags?: string[]; newTags?: string[] }>('/api/ai/generate-description', {
      kind: 'tagsPick',
      fields,
      vocabulary,
    });
    if (!Array.isArray(result.tags)) {
      throw new Error('The AI service returned no tags. Restart the API so it has the latest version.');
    }
    const clean = (tags: unknown) => (Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0) : []);
    return { tags: clean(result.tags), newTags: clean(result.newTags) };
  } catch (error) {
    throw toAiError(error);
  }
}

export interface GeneratedKeyFeatureRow {
  feature: string;
  value: string;
}

export async function generateListingKeyFeatures(
  fields: Record<string, string>,
  existingFeatureNames: string[] = [],
  excludedFeatureNames: string[] = [],
): Promise<GeneratedKeyFeatureRow[]> {
  try {
    const result = await postJson<{ features: GeneratedKeyFeatureRow[] }>('/api/ai/generate-description', {
      kind: 'features',
      fields,
      existingFeatureNames,
      excludedFeatureNames,
    });
    if (!Array.isArray(result.features)) {
      throw new Error('The AI service returned no features. Restart the API so it has the latest version.');
    }
    return result.features;
  } catch (error) {
    throw toAiError(error);
  }
}

export function getAIProvider(): AIProviderStatus {
  const providerHint = getLambdaAiProviderHint();
  if (providerHint !== 'none') {
    return { provider: providerHint, key: '' };
  }

  return { provider: 'backend', key: '' };
}
export interface AssistantChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantIntakeDraft {
  kind?: 'intake' | 'testing' | 'photos';
  recordId?: string;
  values: Record<string, string>;
  missing: string[];
  invalid: Array<{ field: string; message: string; allowedOptions?: string[] }>;
}

export interface AssistantChatResponse {
  reply: string;
  tools?: string[];
  draft?: AssistantIntakeDraft;
  /** A status change waiting for the user to press Move. */
  statusChange?: AssistantStatusChange;
}

export async function sendAssistantMessage(
  messages: AssistantChatMessage[],
  currentPath?: string,
  draft?: AssistantIntakeDraft | null,
): Promise<AssistantChatResponse> {
  try {
    return await postJson<AssistantChatResponse>('/api/assistant/chat', { messages: messages.map(({ role, content }) => ({ role, content })), currentPath, draft: draft ?? undefined }, { timeoutMs: 65000 });
  } catch (error) {
    throw toAiError(error);
  }
}

export async function sendAssistantFeedback(feedback: { rating: 'up' | 'down'; question: string; answer: string; tools: string[]; comment?: string }): Promise<void> {
  try {
    await postJson<{ saved: boolean }>('/api/assistant/feedback', feedback);
  } catch (error) {
    throw toAiError(error);
  }
}
