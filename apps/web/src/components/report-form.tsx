"use client";

import { useActionState, useState } from "react";
import { submitReport } from "@/app/report/actions";
import { Turnstile } from "@/components/turnstile";
import { Alert, Button, Field, Input } from "@/components/ui";

export function ReportForm({
  slug,
  turnstileSiteKey,
}: {
  slug: string;
  turnstileSiteKey: string | null;
}) {
  const [state, action, pending] = useActionState(submitReport, {});
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  if (state.ok) return <Alert tone="success">{state.message}</Alert>;
  return (
    <form
      action={(form) => {
        setResetKey((k) => k + 1); // Turnstile tokens are single-use
        return action(form);
      }}
      className="flex flex-col gap-4"
    >
      <Field label="Page address">
        <Input name="slug" defaultValue={slug} required maxLength={60} />
      </Field>
      <Field label="What's wrong with this page?">
        <textarea
          name="reason"
          required
          minLength={10}
          maxLength={2000}
          rows={5}
          placeholder="For example: it impersonates my bank, it's spam, it contains my private information…"
          className="rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-base font-normal dark:border-neutral-700"
        />
      </Field>
      <Field label="Your email (optional, if we may contact you)">
        <Input name="email" type="email" maxLength={200} autoComplete="email" />
      </Field>
      <input type="hidden" name="captcha" value={token ?? ""} />
      {turnstileSiteKey && (
        <Turnstile siteKey={turnstileSiteKey} onToken={setToken} resetKey={resetKey} />
      )}
      {state.message && <Alert tone="error">{state.message}</Alert>}
      <div>
        <Button type="submit" disabled={pending || (Boolean(turnstileSiteKey) && !token)}>
          {pending ? "Sending…" : "Send report"}
        </Button>
      </div>
    </form>
  );
}
