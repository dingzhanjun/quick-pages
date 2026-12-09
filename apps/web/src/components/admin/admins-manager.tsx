"use client";

import { useState, useTransition, type FormEvent } from "react";
import { demoteAdmin, promoteAdmin, type AdminActionState } from "@/app/admin/actions";
import { Alert, Button, Field, Input } from "@/components/ui";

export interface AdminRow {
  id: string;
  name: string;
  email: string;
  /** Admin because of ADMIN_EMAILS. */
  listed: boolean;
  /** Admin because someone promoted them (can be removed here). */
  promoted: boolean;
  isMe: boolean;
}

/** The admin list and the "add an admin" form share one message, so it always shows the latest result. */
export function AdminsManager({ admins }: { admins: AdminRow[] }) {
  const [result, setResult] = useState<AdminActionState>({});
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<AdminActionState>) {
    startTransition(async () => setResult(await action()));
  }

  function onPromote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    run(async () => {
      const state = await promoteAdmin({}, form);
      if (state.ok) formElement.reset();
      return state;
    });
  }

  return (
    <>
      <ul className="flex flex-col gap-3">
        {admins.map((admin) => (
          <li
            key={admin.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-neutral-200 p-3 dark:border-neutral-800"
          >
            <span>
              {admin.name} ({admin.email}){admin.isMe && " · you"}
              <span className="ml-2 text-xs text-neutral-500">
                {[admin.listed && "from ADMIN_EMAILS", admin.promoted && "promoted"]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {admin.promoted && !admin.isMe && (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => run(() => demoteAdmin(admin.id))}
              >
                Remove admin
              </Button>
            )}
          </li>
        ))}
      </ul>

      {result.message && <Alert tone={result.ok ? "success" : "error"}>{result.message}</Alert>}

      <section className="flex flex-col gap-3 border-t border-neutral-200 pt-6 dark:border-neutral-800">
        <h2 className="text-lg font-semibold">Add an admin</h2>
        <form onSubmit={onPromote} className="flex flex-wrap items-end gap-3">
          <Field label="Email of an existing account">
            <Input name="email" type="email" required autoComplete="off" />
          </Field>
          <Button type="submit" disabled={pending}>
            {pending ? "Working…" : "Make admin"}
          </Button>
        </form>
      </section>
    </>
  );
}
