import nodemailer, { type Transporter } from 'nodemailer';

// Sends emails (confirm address, new password) through any SMTP server.
// With Amazon SES: create SMTP credentials in the SES console and verify the sending address / domain, then set
//   SMTP_HOST=email-smtp.<region>.amazonaws.com  SMTP_PORT=587  SMTP_USER=…  SMTP_PASS=…  MAIL_FROM="W3Map <no-reply@w3map.net>"
// Without SMTP_HOST (on your computer) nothing is sent: the email is written in the backend's log instead,
// so the link can be copied from there.
let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!process.env.SMTP_HOST) return null;
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465, // 465 = TLS from the start; 587 = STARTTLS
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transporter;
}

export function mailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST);
}

export async function sendMail(to: string, subject: string, text: string, html: string): Promise<void> {
  const t = getTransporter();
  if (!t) {
    if (process.env.NODE_ENV === 'production') {
      console.error(`Email to ${to} not sent: SMTP_HOST is not set`);
    } else {
      console.log(`\n--- Email (not sent: no SMTP_HOST) ---\nTo: ${to}\nSubject: ${subject}\n\n${text}\n--------------------------------------\n`);
    }
    return;
  }
  await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html });
}

// The site's address for links in emails, e.g. https://w3map.net (SITE_URL, else the first CORS origin)
export function siteUrl(): string {
  const url = process.env.SITE_URL || process.env.CORS_ORIGIN?.split(',')[0]?.trim() || 'http://localhost:5173';
  return url.replace(/\/+$/, '');
}
