export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export interface EmailVerificationTemplateInput {
  fullName: string;
  verificationUrl: string;
  expiresInHours: number;
  isResend?: boolean;
}

export interface PasswordResetTemplateInput {
  fullName: string;
  resetUrl: string;
  expiresInMinutes: number;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMonochromeLayout(params: {
  title: string;
  greetingName: string;
  intro: string;
  ctaLabel: string;
  ctaUrl: string;
  expiryNote: string;
  ignoreNote: string;
}): string {
  const safeName = escapeHtml(params.greetingName);
  const safeTitle = escapeHtml(params.title);
  const safeIntro = escapeHtml(params.intro);
  const safeCtaLabel = escapeHtml(params.ctaLabel);
  const safeCtaUrl = escapeHtml(params.ctaUrl);
  const safeExpiryNote = escapeHtml(params.expiryNote);
  const safeIgnoreNote = escapeHtml(params.ignoreNote);

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:32px 16px;background-color:#FFFFFF;color:#111111;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#FAFAFA;border:1px solid #E5E5E5;border-radius:8px;">
      <tr>
        <td style="padding:32px;">
          <div style="margin-bottom:20px;">
            <span style="display:inline-block;padding:6px 10px;background-color:#000000;color:#FFFFFF;font-size:12px;font-weight:600;letter-spacing:0.06em;border-radius:4px;vertical-align:middle;">TH</span>
            <span style="display:inline-block;margin-left:10px;font-size:14px;font-weight:600;color:#111111;vertical-align:middle;">Talent Hunt</span>
            <div style="margin-top:6px;font-size:12px;color:#737373;letter-spacing:0.02em;">Discover. Showcase. Get Recognized.</div>
          </div>
          <h1 style="margin:0 0 8px 0;font-size:22px;line-height:1.3;font-weight:600;color:#111111;">${safeTitle}</h1>
          <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#111111;">Hi ${safeName},</p>
          <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#737373;">${safeIntro}</p>
          <p style="margin:0 0 24px 0;">
            <a href="${safeCtaUrl}" style="display:inline-block;padding:12px 22px;background-color:#000000;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:500;border-radius:6px;">${safeCtaLabel}</a>
          </p>
          <p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#737373;">${safeExpiryNote}</p>
          <p style="margin:0 0 20px 0;font-size:12px;line-height:1.5;color:#737373;word-break:break-all;">If the button does not work, open this link in your browser:<br />${safeCtaUrl}</p>
          <hr style="border:none;border-top:1px solid #E5E5E5;margin:20px 0;" />
          <p style="margin:0 0 8px 0;font-size:12px;line-height:1.5;color:#737373;">${safeIgnoreNote}</p>
          <p style="margin:0;font-size:11px;line-height:1.5;color:#737373;">Talent Hunt — Discover. Showcase. Get Recognized.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildEmailVerificationTemplate(
  input: EmailVerificationTemplateInput,
): RenderedEmailTemplate {
  const hourUnit = input.expiresInHours === 1 ? 'hour' : 'hours';
  const expiryNote = `This verification link expires in ${input.expiresInHours} ${hourUnit} and can only be used once.`;
  const isResend = Boolean(input.isResend);
  const subject = isResend
    ? 'Your new Talent Hunt verification link'
    : 'Welcome to Talent Hunt — Verify your email address';
  const title = isResend ? 'Verify your email address' : 'Welcome to Talent Hunt';
  const intro = isResend
    ? 'Here is a fresh verification link for your Talent Hunt account. Confirm your email address before signing in.'
    : 'Welcome to Talent Hunt. Confirm your email address to activate your account before signing in.';
  const ignoreNote =
    'If you did not create a Talent Hunt account, you can safely ignore this email.';

  return {
    subject,
    html: renderMonochromeLayout({
      title,
      greetingName: input.fullName,
      intro,
      ctaLabel: 'Verify Email Address',
      ctaUrl: input.verificationUrl,
      expiryNote,
      ignoreNote,
    }),
    text: [
      'Talent Hunt — Discover. Showcase. Get Recognized.',
      '',
      `Hi ${input.fullName},`,
      '',
      intro,
      '',
      `Verify your email: ${input.verificationUrl}`,
      '',
      expiryNote,
      ignoreNote,
    ].join('\n'),
  };
}

export function buildPasswordResetTemplate(
  input: PasswordResetTemplateInput,
): RenderedEmailTemplate {
  const minuteUnit = input.expiresInMinutes === 1 ? 'minute' : 'minutes';
  const expiryNote = `This password reset link expires in ${input.expiresInMinutes} ${minuteUnit} and can only be used once.`;
  const intro =
    'We received a request to reset your Talent Hunt password. Choose a new password using the link below.';
  const ignoreNote =
    'If you did not request a password reset, you can safely ignore this email. Your existing password remains unchanged.';

  return {
    subject: 'Reset your Talent Hunt password',
    html: renderMonochromeLayout({
      title: 'Reset your password',
      greetingName: input.fullName,
      intro,
      ctaLabel: 'Reset Password',
      ctaUrl: input.resetUrl,
      expiryNote,
      ignoreNote,
    }),
    text: [
      'Talent Hunt — Discover. Showcase. Get Recognized.',
      '',
      `Hi ${input.fullName},`,
      '',
      intro,
      '',
      `Reset your password: ${input.resetUrl}`,
      '',
      expiryNote,
      ignoreNote,
    ].join('\n'),
  };
}
