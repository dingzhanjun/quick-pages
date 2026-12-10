// Contact form: validation, a small per-visitor rate limit, and delivery through Brevo.
// Server-only (imported from the "use server" action in app/actions.ts).

const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";

export interface ContactMessage {
  name: string;
  email: string;
  message: string;
}

export type ContactField = keyof ContactMessage;

export const CONTACT_LIMITS = {
  name: 100,
  email: 200,
  messageMin: 10,
  messageMax: 5000,
} as const;

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Field errors for a submission, keyed by field; empty when it's valid. */
export function validateContact(input: ContactMessage): Partial<Record<ContactField, string>> {
  const errors: Partial<Record<ContactField, string>> = {};
  if (!input.name) errors.name = "Enter your name.";
  else if (/[\u0000-\u001f\u007f]/.test(input.name)) errors.name = "Enter your name on one line.";
  else if (input.name.length > CONTACT_LIMITS.name)
    errors.name = `Keep your name under ${CONTACT_LIMITS.name} characters.`;
  if (!EMAIL_PATTERN.test(input.email) || input.email.length > CONTACT_LIMITS.email)
    errors.email = "Enter an email address we can reply to.";
  if (input.message.length < CONTACT_LIMITS.messageMin)
    errors.message = `Write at least ${CONTACT_LIMITS.messageMin} characters.`;
  else if (input.message.length > CONTACT_LIMITS.messageMax)
    errors.message = `Keep your message under ${CONTACT_LIMITS.messageMax} characters.`;
  return errors;
}

// At most MAX_PER_WINDOW messages per visitor per hour. In memory: one `web` container.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const recent = new Map<string, number[]>();

/** Records an attempt for `key` and returns false once the visitor is over the limit. */
export function allowContactAttempt(key: string, now = Date.now()): boolean {
  const times = (recent.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= MAX_PER_WINDOW) {
    recent.set(key, times);
    return false;
  }
  times.push(now);
  recent.set(key, times);
  if (recent.size > 10_000) {
    for (const [k, v] of recent) if (v.every((t) => now - t >= WINDOW_MS)) recent.delete(k);
  }
  return true;
}

/** Where messages go: CONTACT_EMAIL, else the first address in ADMIN_EMAILS. */
export function contactRecipient(): string | null {
  const direct = process.env.CONTACT_EMAIL?.trim();
  if (direct) return direct;
  const admin = process.env.ADMIN_EMAILS?.split(",")[0]?.trim();
  return admin || null;
}

/**
 * Emails the message to the contact address, with Reply-To set to the visitor. Without
 * BREVO_API_KEY (local development) it is printed to the log instead.
 */
export async function deliverContactMessage(msg: ContactMessage, to: string): Promise<void> {
  const subject = `Contact form: ${msg.name}`;
  const text = `From: ${msg.name} <${msg.email}>\n\n${msg.message}`;
  const apiKey = process.env.BREVO_API_KEY?.trim();
  if (!apiKey) {
    console.info(
      `[contact] (not sent: BREVO_API_KEY unset)\nTo: ${to}\nSubject: ${subject}\n\n${text}`,
    );
    return;
  }
  const response = await fetch(BREVO_SEND_URL, {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: parseSender(process.env.EMAIL_FROM?.trim() || "levrapage <no-reply@levrapage.com>"),
      to: [{ email: to }],
      replyTo: { email: msg.email, name: msg.name },
      subject,
      textContent: text,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Brevo returned ${response.status} ${await response.text()}`);
  }
}

/** "Name <address>" or a bare address → Brevo's sender object. */
function parseSender(from: string): { name?: string; email: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  if (!match) return { email: from };
  return match[1] ? { name: match[1], email: match[2]! } : { email: match[2]! };
}
