import { useState } from 'react';

export interface SaveState { saving: boolean; error: string | null }

/** Runs one save at a time and keeps what went wrong. `run` answers true when it saved. */
export function useSave(): SaveState & { run: (save: () => Promise<void>) => Promise<boolean> } {
  const [state, setState] = useState<SaveState>({ saving: false, error: null });
  const run = async (save: () => Promise<void>): Promise<boolean> => {
    if (state.saving) return false;
    setState({ saving: true, error: null });
    try {
      await save();
      setState({ saving: false, error: null });
      return true;
    } catch (error) {
      setState({ saving: false, error: `Could not save (${error instanceof Error ? error.message : 'unknown error'}).` });
      return false;
    }
  };
  return { ...state, run };
}
