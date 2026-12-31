import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { getOptionalSecret } from '../shared/secrets.js';
import type { Problem } from './dataCheck.js';

const MAX_LINES = 25;
const HEADINGS: Record<Problem['kind'], string> = {
  'lost-request': 'Quote requests in JotForm that are not in Signal Path',
  'fewer-photos': 'Quote requests with fewer photos than the seller sent',
  'lost-document': 'Documents sellers sent that were not saved',
  'lost-photos': 'Items whose photos disappeared since the last check',
  'missing-file': 'Items with photo files missing from storage',
};

/** `open` counts problems from earlier emails that are still there. */
export function buildDataCheckEmail(problems: Problem[], open: number, appBaseUrl: string): { subject: string; body: string } {
  const base = appBaseUrl.replace(/\/+$/, '');
  const sections = (Object.keys(HEADINGS) as Array<Problem['kind']>).flatMap((kind) => {
    const found = problems.filter((problem) => problem.kind === kind);
    if (found.length === 0) return [];
    return [
      `${HEADINGS[kind]} (${found.length}):`,
      ...found.slice(0, MAX_LINES).map(({ text, recordId }) => `- ${text}${recordId && base ? ` ${base}/listings/${recordId}` : ''}`),
      ...(found.length > MAX_LINES ? [`- and ${found.length - MAX_LINES} more`] : []),
      '',
    ];
  });
  return {
    subject: `[Signal Path] Daily check: ${problems.length} new ${problems.length === 1 ? 'problem' : 'problems'}`,
    body: [
      ...sections,
      ...(open > 0 ? [`${open} from earlier emails ${open === 1 ? 'is' : 'are'} still there.`, ''] : []),
      'This check only reads. Nothing was changed.',
    ].join('\n'),
  };
}

/** Unlike the other alerts, a failure here is thrown, so the job's error alarm goes off instead of the problem being lost. */
export async function sendDataCheckEmail(problems: Problem[], open: number): Promise<void> {
  const addresses = (getOptionalSecret('SALE_ALERT_EMAIL') ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  if (addresses.length === 0) throw new Error('SALE_ALERT_EMAIL is required to send the daily check.');
  const { subject, body } = buildDataCheckEmail(problems, open, getOptionalSecret('APP_BASE_URL') ?? '');
  await new SESv2Client({}).send(new SendEmailCommand({
    FromEmailAddress: addresses[0],
    Destination: { ToAddresses: addresses },
    Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: body } } } },
  }));
}
