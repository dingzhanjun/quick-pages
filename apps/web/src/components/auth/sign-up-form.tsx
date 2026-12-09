"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Turnstile } from "@/components/turnstile";
import { Alert, Button, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import type { AuthConfig } from "./auth-config";
import { GoogleButton } from "./google-button";
import { useCaptcha } from "./use-captcha";

export function SignUpForm({ turnstileSiteKey, googleEnabled }: AuthConfig) {
  const captcha = useCaptcha(turnstileSiteKey);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    setPending(true);
    setError(null);
    const { error } = await authClient.signUp.email(
      {
        name: String(form.get("name")),
        email,
        password: String(form.get("password")),
        callbackURL: "/dashboard",
      },
      { headers: captcha.headers() },
    );
    setPending(false);
    captcha.reset();
    if (error) setError(error.message ?? "Sign-up failed. Please try again.");
    else setSentTo(email);
  }

  if (sentTo) {
    return (
      <Alert tone="success">
        Almost done! We sent a confirmation link to <strong>{sentTo}</strong>. Open it to activate
        your account.
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label="Name">
          <Input name="name" required autoComplete="name" maxLength={100} />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" required autoComplete="email" />
        </Field>
        <Field label="Password (at least 10 characters)">
          <Input
            name="password"
            type="password"
            required
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
          />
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
          {pending ? "Creating account…" : "Create account"}
        </Button>
      </form>
      {googleEnabled && <GoogleButton />}
      <p className="text-sm">
        Already have an account?{" "}
        <Link href="/sign-in" className="underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
