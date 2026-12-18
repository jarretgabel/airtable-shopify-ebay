import { useIntakeApiTest } from '@/hooks/useIntakeApiTest';
import { AppSectionTitle } from '@/components/app/AppSectionTitle';
import { INTAKE_TEST_MAX_ITEMS, INTAKE_TEST_SELLER_LABELS, buildIntakeCurl, type IntakeTestSellerKey } from '@/services/intakeApiTest';
import { JOTFORM_SELLER_FIELDS } from '@contracts/jotformIntakeFields';
import { IntakeApiTestItemFields } from './IntakeApiTestItemFields';
import { IntakeApiTestResult } from './IntakeApiTestResult';
import { intakeInputClass, intakeLabelClass, intakePrimaryButtonClass, intakeSecondaryButtonClass } from './intakeApiTestStyles';

const SELLER_KEYS = Object.keys(INTAKE_TEST_SELLER_LABELS) as IntakeTestSellerKey[];

// Developer-only: sends test submissions through the intake API mapping and save path.
export function IntakeApiTestSection() {
  const intake = useIntakeApiTest();
  const { form, pending } = intake;
  const busy = pending !== null;

  return (
    <section id="intake-api-test" className="scroll-mt-20 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <AppSectionTitle title="Test submission" className="mb-2" />
      <p className="mb-4 text-[0.82rem] leading-6 text-[var(--muted)]">
        Sends the JotForm field names below through the same mapping and save code as <span className="font-mono">POST /api/intake/submissions</span>.
        Preview shows the workflow fields without saving. Save creates real Pending Review rows; trash them when you're done.
      </p>

      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void intake.run(true);
        }}
      >
        <label htmlFor="intake-test-submission-id" className="block space-y-1.5">
          <span className={intakeLabelClass}>Submission ID (optional, reuse it to test updates)</span>
          <input
            id="intake-test-submission-id"
            type="text"
            value={form.submissionId}
            placeholder="Leave blank to generate one"
            onChange={(event) => intake.setSubmissionId(event.target.value)}
            className={intakeInputClass}
          />
        </label>

        <fieldset className="rounded-xl border border-[var(--line)] p-4">
          <legend className="px-1 text-sm font-semibold text-[var(--ink)]">Seller</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {SELLER_KEYS.map((key) => (
              <label key={key} htmlFor={`intake-test-seller-${key}`} className="space-y-1.5">
                <span className={intakeLabelClass}>{INTAKE_TEST_SELLER_LABELS[key]}</span>
                <input
                  id={`intake-test-seller-${key}`}
                  type="text"
                  value={form.seller[key]}
                  onChange={(event) => intake.updateSeller(key, event.target.value)}
                  className={intakeInputClass}
                />
                <span className="block font-mono text-[0.7rem] text-[var(--muted)]">{JOTFORM_SELLER_FIELDS[key]}</span>
              </label>
            ))}
            <label className="flex items-center gap-2.5 text-[0.84rem] text-[var(--ink)]">
              <input
                type="checkbox"
                checked={form.seller.mailingListOptIn}
                onChange={(event) => intake.updateSeller('mailingListOptIn', event.target.checked)}
                className="h-4 w-4 rounded border-[var(--line)] bg-transparent accent-sky-400"
              />
              Join mailing list <span className="font-mono text-[0.7rem] text-[var(--muted)]">{JOTFORM_SELLER_FIELDS.mailingListOptIn}</span>
            </label>
          </div>
        </fieldset>

        {form.items.map((item, index) => (
          <IntakeApiTestItemFields
            key={item.id}
            item={item}
            index={index}
            canRemove={form.items.length > 1}
            onChange={intake.updateItem}
            onRemove={intake.removeItem}
          />
        ))}

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={intake.addItem} disabled={form.items.length >= INTAKE_TEST_MAX_ITEMS} className={intakeSecondaryButtonClass}>
            Add item ({form.items.length}/{INTAKE_TEST_MAX_ITEMS})
          </button>
          <button type="submit" disabled={busy} className={intakePrimaryButtonClass}>
            {pending === 'preview' ? 'Previewing…' : 'Preview mapping'}
          </button>
          <button type="button" disabled={busy} onClick={() => void intake.run(false)} className={intakeSecondaryButtonClass}>
            {pending === 'save' ? 'Saving…' : 'Save to workflow'}
          </button>
          <button type="button" disabled={busy} onClick={intake.reset} className={intakeSecondaryButtonClass}>
            Reset
          </button>
        </div>
      </form>

      {intake.error ? (
        <p role="alert" className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-[var(--chip-danger-ink)]">{intake.error}</p>
      ) : null}

      {intake.result ? <div className="mt-4"><IntakeApiTestResult result={intake.result} /></div> : null}

      <details className="mt-4 text-[0.8rem] text-[var(--muted)]">
        <summary className="cursor-pointer font-semibold text-[var(--ink)]">Request body and curl for the public endpoint</summary>
        <pre className="mt-2 overflow-x-auto rounded-lg border border-[var(--line)] p-3 font-mono text-[0.74rem] text-[var(--ink)]">{JSON.stringify(intake.requestBody, null, 2)}</pre>
        <pre className="mt-2 overflow-x-auto rounded-lg border border-[var(--line)] p-3 font-mono text-[0.74rem] text-[var(--ink)]">{buildIntakeCurl(intake.requestBody, window.location.origin)}</pre>
      </details>
    </section>
  );
}
