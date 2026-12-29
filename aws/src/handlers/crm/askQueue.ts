import { HttpError } from '../../shared/errors.js';
import { logError } from '../../shared/logging.js';

const AT_ONCE = 4;
const TIME_BUDGET_MS = 200_000;
/** The provider being down or refusing the key would fail every one, so give up until the next run. */
const MAX_PROVIDER_ERRORS = 4;

export interface AskRun { waiting: number; checked: number; unusable: number; providerErrors: number }

/** Puts a question to the AI for each entry, a few at a time, within a time limit. An outage is never held against an entry. */
export async function askEach<T, A>(todo: T[], { ask, save, fail, max, label, now = Date.now }: {
  ask: (entry: T) => Promise<A>;
  save: (entry: T, answer: A) => Promise<void>;
  /** The answer was unusable. */
  fail: (entry: T) => Promise<void>;
  max: number;
  label: string;
  now?: () => number;
}): Promise<AskRun> {
  const run: AskRun = { waiting: todo.length, checked: 0, unusable: 0, providerErrors: 0 };
  const queue = todo.slice(0, max);
  const stopAt = now() + TIME_BUDGET_MS;
  const work = async () => {
    while (queue.length > 0 && run.providerErrors < MAX_PROVIDER_ERRORS && now() < stopAt) {
      const entry = queue.shift()!;
      let answer: A;
      try {
        answer = await ask(entry);
      } catch (error) {
        if (error instanceof HttpError && error.code === 'AI_INVALID_RESPONSE') {
          run.unusable += 1;
          await fail(entry);
        } else {
          run.providerErrors += 1;
          logError(`${label} could not reach the AI provider`, error);
        }
        continue;
      }
      await save(entry, answer);
      run.checked += 1;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return run;
}
