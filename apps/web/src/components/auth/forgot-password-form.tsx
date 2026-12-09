"use client";

import { useState, type FormEvent } from "react";
import { Turnstile } from "@/components/turnstile";
import { Alert, Button, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { useCaptcha } from "./use-captcha";

export function ForgotPasswordForm({ turnstileSiteKey }: { turnstileSiteKey: string | null }) {
  const captcha = useCaptcha(turnstileSiteKey);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset(
      { email: String(form.get("email")), redirectTo: "/reset-password" },
      { headers: captcha.headers() },
    );
    setPending(false);
    captcha.reset();
    if (error) setError(error.message ?? "Something went wrong. Please try again.");
    else setDone(true);
  }

  if (done) {
    return (
      <Alert tone="success">
        If an account exists for that email, we sent a link to reset the password.
      </Alert>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field label="Email">
        <Input name="email" type="email" required autoComplete="email" />
      </Field>
      {captcha.siteKey && (
        <Turnstile
          siteKey={captcha.siteKey}
          onToken={captcha.setToken}
          resetKey={captcha.resetKey}
        />
      )}
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" disabled={pending || !captcha.ready}>
        {pending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}
