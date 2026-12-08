import "server-only";
import { env } from "./env";

const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";

interface Email {
  to: string;
  subject: string;
  /** Plain-text body; the HTML version is derived from it. */
  text: string;
  /** Primary call to action, rendered as a button in HTML. */
  action?: { label: string; url: string };
}

/** Sends a transactional email through Brevo. Locally (no API key) it is printed to the log. */
export async function sendEmail(email: Email): Promise<void> {
  const { BREVO_API_KEY, EMAIL_FROM } = env();
  const text = email.action
    ? `${email.text}\n\n${email.action.label}: ${email.action.url}\n`
    : email.text;

  if (!BREVO_API_KEY) {
    console.info(
      `[email] (not sent: BREVO_API_KEY unset)\nTo: ${email.to}\nSubject: ${email.subject}\n\n${text}`,
    );
    return;
  }
  const response = await fetch(BREVO_SEND_URL, {
    method: "POST",
    headers: {
      "api-key": BREVO_API_KEY,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: parseSender(EMAIL_FROM),
      to: [{ email: email.to }],
      subject: email.subject,
      textContent: text,
      htmlContent: renderHtml(email),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(
      `Failed to send email: Brevo returned ${response.status} ${await response.text()}`,
    );
  }
}

/** "Name <address>" or a bare address → Brevo's sender object. */
export function parseSender(from: string): { name?: string; email: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  if (!match) return { email: from.trim() };
  return match[1] ? { name: match[1], email: match[2]! } : { email: match[2]! };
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
