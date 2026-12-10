"use server";

import { headers } from "next/headers";
import {
  allowContactAttempt,
  contactRecipient,
  deliverContactMessage,
  validateContact,
  type ContactField,
} from "@/lib/contact";

export type ContactState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | {
      status: "error";
      message: string;
      fields?: Partial<Record<ContactField, string>>;
      values?: Record<ContactField, string>;
    };

/** Server Action behind the contact form (also works before the page's JavaScript loads). */
export async function sendContactMessage(
  _previous: ContactState,
  form: FormData,
): Promise<ContactState> {
  const values = {
    name: String(form.get("name") ?? "").trim(),
    email: String(form.get("email") ?? "").trim(),
    message: String(form.get("message") ?? "").trim(),
  };
  // Honeypot: people never see this field; bots that fill it get a quiet "sent".
  if (String(form.get("website") ?? "")) return { status: "sent", email: values.email };

  const fields = validateContact(values);
  if (Object.keys(fields).length > 0) {
    return { status: "error", message: "Check the highlighted fields.", fields, values };
  }

  // The app is reachable only through the Cloudflare Tunnel, so this header is Cloudflare's.
  const visitor = (await headers()).get("cf-connecting-ip") ?? "unknown";
  if (!allowContactAttempt(visitor)) {
    return {
      status: "error",
      message: "You've sent several messages in the last hour. Try again later.",
      values,
    };
  }

  const to = contactRecipient();
  if (!to) {
    console.error("[contact] CONTACT_EMAIL and ADMIN_EMAILS are both unset");
    return { status: "error", message: "The contact form isn't available right now.", values };
  }
  try {
    await deliverContactMessage(values, to);
  } catch (error) {
    console.error("[contact] failed to send", error);
    return {
      status: "error",
      message: "Your message couldn't be sent. Try again in a few minutes.",
      values,
    };
  }
  return { status: "sent", email: values.email };
}
