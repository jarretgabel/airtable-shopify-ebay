/** Signal Path CRM: the lists the team can change (#65). The built-in ones show until a list is saved. */
import type { CrmOption, CrmOptionKind, DealStage } from '@/services/app-api/crm';
import { DEFAULT_AFTER_DAYS, FOLLOW_UP_AFTER_DAYS, type StageDays } from './deals';
import { LEAD_REASONS } from './leadStatus';
import { CLOSED_STAGES, CLOSE_REASONS, DEAL_SOURCES, TRACK_STAGES } from './pipeline';

export const CRM_SETTINGS_PATH = '/crm/settings';

export type ListKind = Exclude<CrmOptionKind, 'deal-stage'>;

export interface SettingsList { kind: ListKind; title: string; hint: string; values: string[] }

const LISTS: SettingsList[] = [
  { kind: 'lead-reason', title: 'Why a lead is unqualified', hint: 'Asked when a lead is marked unqualified.', values: LEAD_REASONS },
  { kind: 'deal-lost-reason', title: 'Why a deal was lost', hint: 'Asked when a deal is closed as lost.', values: CLOSE_REASONS.lost ?? [] },
  { kind: 'deal-unqualified-reason', title: 'Why a deal is unqualified', hint: 'Asked when a deal is closed as unqualified.', values: CLOSE_REASONS.unqualified ?? [] },
  { kind: 'source', title: 'Where deals come from', hint: 'Picked on the deal form.', values: DEAL_SOURCES },
];

/** The saved lists where there are any, otherwise the built-in ones. */
export function settingsLists(options: CrmOption[]): SettingsList[] {
  return LISTS.map((list) => {
    const saved = options.filter((option) => option.kind === list.kind).sort((a, b) => a.position - b.position).map((option) => option.value);
    return saved.length ? { ...list, values: saved } : list;
  });
}

export interface StageTiming { stage: DealStage; days: number }

/** Days in each open buying stage before the next follow-up is due. */
export function stageTimings(options: CrmOption[]): StageTiming[] {
  return TRACK_STAGES.buy.filter((stage) => !CLOSED_STAGES.has(stage)).map((stage) => ({
    stage, days: options.find((option) => option.kind === 'deal-stage' && option.value === stage)?.followUpDays ?? FOLLOW_UP_AFTER_DAYS[stage] ?? DEFAULT_AFTER_DAYS,
  }));
}

/** The same timings by stage, for the follow-up flags. */
export const stageDays = (options: CrmOption[]): StageDays => Object.fromEntries(stageTimings(options).map(({ stage, days }) => [stage, days]));

/** What is wrong with an edited list, or null when it can be saved. */
export function listProblem(values: string[]): string | null {
  const clean = values.map((value) => value.trim().toLowerCase());
  if (!clean.length) return 'Keep at least one.';
  if (clean.some((value) => !value)) return 'Fill in or remove the empty one.';
  return new Set(clean).size < clean.length ? 'Two of these are the same.' : null;
}

/** Swap an entry with its neighbour; at either end nothing moves. */
export function moveEntry<T>(values: T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (target < 0 || target >= values.length) return values;
  const next = [...values];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
