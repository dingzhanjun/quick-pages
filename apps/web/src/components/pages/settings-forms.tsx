"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import type { ActionState } from "@/app/dashboard/pages/[pageId]/actions";
import {
  LIFETIME_LABELS,
  PAGE_LIFETIMES,
  PAGE_PASSWORD_MIN_LENGTH,
  type PageLifetime,
} from "@/lib/page-input";

type FormAction = (state: ActionState, form: FormData) => Promise<ActionState>;

function Result({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>;
}

export function PasswordForm({
  hasPassword,
  setAction,
  removeAction,
}: {
  hasPassword: boolean;
  setAction: FormAction;
  removeAction: () => Promise<ActionState>;
}) {
  const [state, action, pending] = useActionState(setAction, {});
  const [removeState, remove, removing] = useActionState(removeAction, {});
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        {hasPassword
          ? "Visitors must enter a password to view this page."
          : "Anyone with the link can view this page."}
      </p>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <Field label={hasPassword ? "New password" : "Password"}>
          <Input
            name="password"
            type="password"
            required
            minLength={PAGE_PASSWORD_MIN_LENGTH}
            autoComplete="new-password"
          />
        </Field>
        <Button type="submit" disabled={pending}>
          {hasPassword ? "Change password" : "Set password"}
        </Button>
      </form>
      {hasPassword && (
        <form action={remove}>
          <Button type="submit" variant="secondary" disabled={removing}>
            Remove password
          </Button>
        </form>
      )}
      <Result state={state} />
      <Result state={removeState} />
    </div>
  );
}

export function LifetimeForm({
  lifetime,
  action: setAction,
}: {
  lifetime: PageLifetime;
  action: FormAction;
}) {
  const [state, action, pending] = useActionState(setAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="sr-only">Keep the page online for</legend>
        {PAGE_LIFETIMES.map((value) => (
          <label key={value} className="flex items-center gap-2">
            <input type="radio" name="lifetime" value={value} defaultChecked={value === lifetime} />
            {LIFETIME_LABELS[value]}
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-neutral-500">Counted from when the live version was approved.</p>
      <div>
        <Button type="submit" disabled={pending}>
          Save
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}

export function RenameForm({
  pagesHost,
  action: renameAction,
}: {
  pagesHost: string;
  action: FormAction;
}) {
  const [state, action, pending] = useActionState(renameAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <Field label="New address">
        <div className="flex items-center gap-1 text-base font-normal">
          <span className="shrink-0 text-neutral-500">{pagesHost}/</span>
          <Input name="slug" required maxLength={60} autoComplete="off" spellCheck={false} />
        </div>
      </Field>
      <p className="text-xs text-neutral-500">
        Renaming needs approval. The old address stops working once the new one is approved.
      </p>
      <div>
        <Button type="submit" disabled={pending}>
          Request rename
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}

export function DeleteForm({ slug, action: deleteAction }: { slug: string; action: FormAction }) {
  const [state, action, pending] = useActionState(deleteAction, {});
  const [confirm, setConfirm] = useState("");
  return (
    <form action={action} className="flex flex-col gap-3">
      <Field label={`Type ${slug} to confirm`}>
        <Input
          name="confirm"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="off"
        />
      </Field>
      <div>
        <Button
          type="submit"
          disabled={pending || confirm !== slug}
          className="!bg-red-700 !text-white"
        >
          Delete page permanently
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}
