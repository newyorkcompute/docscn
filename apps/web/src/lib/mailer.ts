import { createTransport, type Transporter } from 'nodemailer';
import { getAppOrigin } from './app-origin';

let transporter: Transporter | undefined;

function getMailConfig() {
  const url = process.env['SMTP_URL']?.trim();
  const from = process.env['EMAIL_FROM']?.trim();

  return url && from ? { url, from } : undefined;
}

/** Without SMTP, development logs links to the console instead. */
export function canSendEmail() {
  return Boolean(getMailConfig()) || process.env.NODE_ENV !== 'production';
}

async function sendMail(message: {
  to: string;
  subject: string;
  text: string;
}) {
  const config = getMailConfig();

  if (!config) {
    if (process.env.NODE_ENV === 'production') {
      console.warn(
        'Email was not sent: set SMTP_URL and EMAIL_FROM to enable it.',
      );
    } else {
      console.info(`[email to ${message.to}] ${message.text}`);
    }
    return;
  }

  transporter ??= createTransport({
    url: config.url,
    // Sign-up waits for this, so an unreachable server must fail quickly.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  });
  await transporter.sendMail({ from: config.from, ...message });
}

export async function sendVerificationEmail(input: {
  to: string;
  token: string;
}) {
  const url = new URL('/verify-email', getAppOrigin());
  url.searchParams.set('token', input.token);

  await sendMail({
    to: input.to,
    subject: 'Verify your email for docscn',
    text: [
      'Confirm this email address to open docscn pages shared with you:',
      url.toString(),
      'The link expires in 1 hour. If you did not create a docscn account, ignore this email.',
    ].join('\n\n'),
  });
}

export async function sendPasswordResetEmail(input: {
  to: string;
  token: string;
}) {
  const url = new URL('/reset-password', getAppOrigin());
  url.searchParams.set('token', input.token);

  await sendMail({
    to: input.to,
    subject: 'Reset your docscn password',
    text: [
      'Choose a new password for your docscn account:',
      url.toString(),
      'The link expires in 1 hour. If you did not ask for this, ignore this email and your password stays the same.',
    ].join('\n\n'),
  });
}

export async function sendNotificationEmail(input: {
  to: string;
  subject: string;
  excerpt: string;
  path: string;
}) {
  const origin = getAppOrigin();

  await sendMail({
    to: input.to,
    subject: input.subject.replace(/\s+/g, ' '),
    text: [
      `${input.subject}:`,
      input.excerpt,
      `Open it: ${new URL(input.path, origin)}`,
      `Turn these emails off in settings: ${new URL('/settings', origin)}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  });
}
