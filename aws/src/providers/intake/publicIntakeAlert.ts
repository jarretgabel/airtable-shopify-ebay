import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { logError, logInfo } from '../../shared/logging.js';
import { getOptionalSecret } from '../../shared/secrets.js';

// Best effort, like sale alerts: a failed alert never fails the submission.
export async function sendPublicIntakeVolumeAlert(threshold: number): Promise<void> {
  logInfo('Public intake volume alert', { code: 'INTAKE_PUBLIC_VOLUME_ALERT', threshold });
  const recipients = getOptionalSecret('INTAKE_ALERT_EMAIL') ?? getOptionalSecret('SALE_ALERT_EMAIL');
  if (!recipients) return;

  const addresses = recipients.split(',').map((value) => value.trim()).filter(Boolean);
  const appBaseUrl = getOptionalSecret('APP_BASE_URL') ?? '';
  try {
    await new SESv2Client({}).send(new SendEmailCommand({
      FromEmailAddress: addresses[0],
      Destination: { ToAddresses: addresses },
      Content: {
        Simple: {
          Subject: { Data: `[Intake] ${threshold}+ public submissions in the last hour` },
          Body: {
            Text: {
              Data: [
                `The public intake form has received ${threshold} or more submissions in the last hour.`,
                'That is well above normal traffic. Check Pending Review for spam.',
                ...(appBaseUrl ? [`Pending Review: ${appBaseUrl}/parking-lot`] : []),
                'Public intake pauses automatically at the pauseHour limit (INTAKE_PUBLIC_RATE_LIMITS).',
              ].join('\n'),
            },
          },
        },
      },
    }));
  } catch (error) {
    logError('Public intake volume alert email failed', error);
  }
}
