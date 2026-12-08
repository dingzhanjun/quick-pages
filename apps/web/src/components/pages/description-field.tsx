"use client";

import { Field } from "@/components/ui";
import { DESCRIPTION_MAX_LENGTH, DESCRIPTION_MIN_LENGTH } from "@/lib/page-input";

export function DescriptionField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const length = value.trim().length;
  return (
    <Field label="Description">
      <textarea
        name="description"
        required
        minLength={DESCRIPTION_MIN_LENGTH}
        maxLength={DESCRIPTION_MAX_LENGTH}
        rows={4}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="What is this page about? This helps us review it."
        className="rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-base font-normal outline-none focus:border-neutral-900 dark:border-neutral-700 dark:focus:border-neutral-100"
      />
      <span className="text-xs font-normal text-neutral-500">
        {length < DESCRIPTION_MIN_LENGTH
          ? `At least ${DESCRIPTION_MIN_LENGTH} characters (${length} so far)`
          : `${length}/${DESCRIPTION_MAX_LENGTH}`}
      </span>
    </Field>
  );
}
