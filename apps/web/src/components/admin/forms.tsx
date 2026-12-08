"use client";

import { useActionState } from "react";
import type { AdminActionState } from "@/app/admin/actions";
import { Alert, Button, Field } from "@/components/ui";

type FormAction = (state: AdminActionState, form: FormData) => Promise<AdminActionState>;

function Result({ state }: { state: AdminActionState }) {
  return state.message ? (
    <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>
  ) : null;
}

/** A single button bound to an action that needs no input (approve, unsuspend, dismiss). */
export function ActionButton({
  action: boundAction,
  label,
  variant = "primary",
}: {
  action: () => Promise<AdminActionState>;
  label: string;
  variant?: "primary" | "secondary";
}) {
  const [state, action, pending] = useActionState(boundAction, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <div>
        <Button type="submit" variant={variant} disabled={pending}>
          {pending ? "Working…" : label}
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}

/** An action that needs a reason the affected owner will read (reject, take down, suspend). */
export function ReasonForm({
  action: boundAction,
  label,
  placeholder,
  danger = false,
}: {
  action: FormAction;
  label: string;
  placeholder: string;
  danger?: boolean;
}) {
  const [state, action, pending] = useActionState(boundAction, {});
  return (
    <details className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
      <summary className="cursor-pointer text-sm font-medium">{label}</summary>
      <form action={action} className="mt-3 flex flex-col gap-3">
        <Field label="Reason (sent to the owner)">
          <textarea
            name="reason"
            required
            minLength={5}
            maxLength={1000}
            rows={3}
            placeholder={placeholder}
            className="rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-base font-normal dark:border-neutral-700"
          />
        </Field>
        <div>
          <Button
            type="submit"
            disabled={pending}
            className={danger ? "!bg-red-700 !text-white" : ""}
          >
            {pending ? "Working…" : label}
          </Button>
        </div>
        <Result state={state} />
      </form>
    </details>
  );
}
