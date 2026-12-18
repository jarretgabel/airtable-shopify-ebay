import { useCallback, useMemo, useState } from 'react';
import { submitIntakeTest, type IntakeTestResponse } from '@/services/app-api/intake';
import {
  INTAKE_TEST_MAX_ITEMS,
  buildIntakeRequestBody,
  createDefaultIntakeTestForm,
  createIntakeTestItem,
  type IntakeTestForm,
  type IntakeTestItem,
  type IntakeTestSeller,
} from '@/services/intakeApiTest';

export type IntakeTestPending = 'preview' | 'save' | null;

export function useIntakeApiTest() {
  const [form, setForm] = useState<IntakeTestForm>(createDefaultIntakeTestForm);
  const [result, setResult] = useState<IntakeTestResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<IntakeTestPending>(null);
  const requestBody = useMemo(() => buildIntakeRequestBody(form), [form]);

  const setSubmissionId = useCallback((submissionId: string) => {
    setForm((previous) => ({ ...previous, submissionId }));
  }, []);

  const updateSeller = useCallback(<K extends keyof IntakeTestSeller>(key: K, value: IntakeTestSeller[K]) => {
    setForm((previous) => ({ ...previous, seller: { ...previous.seller, [key]: value } }));
  }, []);

  const updateItem = useCallback((id: string, key: keyof Omit<IntakeTestItem, 'id'>, value: string) => {
    setForm((previous) => ({
      ...previous,
      items: previous.items.map((item) => (item.id === id ? { ...item, [key]: value } : item)),
    }));
  }, []);

  const addItem = useCallback(() => {
    setForm((previous) => (previous.items.length >= INTAKE_TEST_MAX_ITEMS
      ? previous
      : { ...previous, items: [...previous.items, createIntakeTestItem()] }));
  }, []);

  const removeItem = useCallback((id: string) => {
    setForm((previous) => ({ ...previous, items: previous.items.filter((item) => item.id !== id) }));
  }, []);

  const reset = useCallback(() => {
    setForm(createDefaultIntakeTestForm());
    setResult(null);
    setError(null);
  }, []);

  const run = useCallback(async (dryRun: boolean) => {
    setPending(dryRun ? 'preview' : 'save');
    setError(null);
    try {
      setResult(await submitIntakeTest(requestBody, dryRun));
    } catch (runError) {
      setResult(null);
      setError(runError instanceof Error ? runError.message : String(runError));
    } finally {
      setPending(null);
    }
  }, [requestBody]);

  return { form, requestBody, result, error, pending, setSubmissionId, updateSeller, updateItem, addItem, removeItem, reset, run };
}
