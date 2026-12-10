"use client";

import { useActionState } from "react";
import { sendContactMessage, type ContactState } from "./actions";

const INITIAL: ContactState = { status: "idle" };

export function ContactForm() {
  const [state, action, pending] = useActionState(sendContactMessage, INITIAL);

  if (state.status === "sent") {
    return (
      <p className="contact-done" role="status">
        Thanks, your message was sent. We&apos;ll reply to {state.email}.
      </p>
    );
  }

  const errors = state.status === "error" ? (state.fields ?? {}) : {};
  const values = state.status === "error" ? state.values : undefined;
  return (
    <form className="contact-form" action={action} noValidate>
      {state.status === "error" && (
        <p className="contact-error" role="alert">
          {state.message}
        </p>
      )}
      <div className="contact-row">
        <label>
          <span>Name</span>
          <input
            name="name"
            autoComplete="name"
            maxLength={100}
            required
            defaultValue={values?.name}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "contact-name-error" : undefined}
          />
          {errors.name && <small id="contact-name-error">{errors.name}</small>}
        </label>
        <label>
          <span>Email</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            maxLength={200}
            required
            defaultValue={values?.email}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "contact-email-error" : undefined}
          />
          {errors.email && <small id="contact-email-error">{errors.email}</small>}
        </label>
      </div>
      <label>
        <span>Message</span>
        <textarea
          name="message"
          rows={6}
          maxLength={5000}
          required
          defaultValue={values?.message}
          aria-invalid={Boolean(errors.message)}
          aria-describedby={errors.message ? "contact-message-error" : undefined}
        />
        {errors.message && <small id="contact-message-error">{errors.message}</small>}
      </label>
      {/* Honeypot for bots; hidden from people and assistive technology. */}
      <label className="contact-trap" aria-hidden="true">
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <div>
        <button className="button primary" type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send message"}
        </button>
      </div>
    </form>
  );
}
