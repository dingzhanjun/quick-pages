"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Turnstile } from "@/components/turnstile";
import { Alert, Button, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import type { AuthConfig } from "./auth-config";
import { GoogleButton } from "./google-button";
import { useCaptcha } from "./use-captcha";

export function SignInForm({ turnstileSiteKey, googleEnabled }: AuthConfig) {
  const router = useRouter();
  const captcha = useCaptcha(turnstileSiteKey);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.email(
      {
        email: String(form.get("email")),
        password: String(form.get("password")),
        callbackURL: "/dashboard",
      },
      { headers: captcha.headers() },
    );
    captcha.reset();
    if (error) {
      setPending(false);
      setError(
        error.status === 403
          ? "Please confirm your email first. We just sent you a new confirmation link."
          : (error.message ?? "Sign-in failed. Please try again."),
      );
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label="Email">
          <Input name="email" type="email" required autoComplete="email" />
        </Field>
        <Field label="Password">
          <Input name="password" type="password" required autoComplete="current-password" />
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
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      {googleEnabled && <GoogleButton />}
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="underline">
          Forgot password?
        </Link>
        <Link href="/sign-up" className="underline">
          Create an account
        </Link>
      </div>
    </div>
  );
}
