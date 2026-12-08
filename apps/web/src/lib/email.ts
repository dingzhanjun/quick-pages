import "server-only";
import { Resend } from "resend";
import { env } from "./env";

interface Email {
  to: string;
  subject: string;
  /** Plain-text body; the HTML version is derived from it. */
  text: string;
  /** Primary call to action, rendered as a button in HTML. */
  action?: { label: string; url: string };
}

let resend: Resend | undefined;

export async function sendEmail(email: Email): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM } = env();
  const text = email.action
    ? `${email.text}\n\n${email.action.label}: ${email.action.url}\n`
    : email.text;

  if (!RESEND_API_KEY) {
    console.info(
      `[email] (not sent: RESEND_API_KEY unset)\nTo: ${email.to}\nSubject: ${email.subject}\n\n${text}`,
    );
    return;
  }
  resend ??= new Resend(RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: EMAIL_FROM,
    to: email.to,
    subject: email.subject,
    text,
    html: renderHtml(email),
  });
  if (error) throw new Error(`Failed to send email: ${error.message}`);
}

function renderHtml(email: Email): string {
  const paragraphs = email.text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const button = email.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(email.action.url)}" style="background:#111;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(email.action.label)}</a></p>` +
      `<p style="margin:0;color:#666;font-size:13px">Or open this link: ${escapeHtml(email.action.url)}</p>`
    : "";
  return `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#111;max-width:520px">${paragraphs}${button}</div>`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
