"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import {
  DESCRIPTION_MAX_LENGTH,
  DESCRIPTION_MIN_LENGTH,
  LIFETIME_LABELS,
  PAGE_LIFETIMES,
  slugSchema,
} from "@/lib/page-input";

type SlugStatus = { state: "idle" | "checking" | "ok" } | { state: "error"; message: string };
type Availability = { slug: string; available: boolean; error?: string };

export function UploadForm({ pagesUrl, maxZipMb }: { pagesUrl: string; maxZipMb: number }) {
  const router = useRouter();
  const [slug, setSlug] = useState("");
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);

  // Format rules are checked locally; only availability needs the server.
  const parsedSlug = slug ? slugSchema.safeParse(slug) : null;
  const validSlug = parsedSlug?.success ? parsedSlug.data : null;

  useEffect(() => {
    if (!validSlug) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/slugs?slug=${encodeURIComponent(validSlug)}`, {
          signal: controller.signal,
        });
        const body = (await res.json()) as { available?: boolean; error?: string };
        setAvailability({ slug: validSlug, available: Boolean(body.available), error: body.error });
      } catch {
        // Aborted or offline: the server checks again on submit.
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [validSlug]);

  const slugStatus: SlugStatus = !parsedSlug
    ? { state: "idle" }
    : !parsedSlug.success
      ? { state: "error", message: parsedSlug.error.issues[0]?.message ?? "Invalid address" }
      : availability?.slug !== validSlug
        ? { state: "checking" }
        : availability.available
          ? { state: "ok" }
          : { state: "error", message: availability.error ?? "Not available" };

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (file instanceof File && file.size > maxZipMb * 1024 * 1024) {
      return setError(`The ZIP file must be smaller than ${maxZipMb} MB.`);
    }
    setError(null);
    setProgress(0);

    // XMLHttpRequest rather than fetch: it reports upload progress.
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status === 201) {
        router.push("/dashboard");
        router.refresh();
        return;
      }
      setProgress(null);
      try {
        setError((JSON.parse(xhr.responseText) as { error?: string }).error ?? "Upload failed.");
      } catch {
        setError(
          xhr.status === 413
            ? `The ZIP file must be smaller than ${maxZipMb} MB.`
            : "Upload failed. Please try again.",
        );
      }
    };
    xhr.onerror = () => {
      setProgress(null);
      setError("Upload failed. Check your connection and try again.");
    };
    xhr.send(form);
  }

  const uploading = progress !== null;
  const descriptionLength = description.trim().length;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      <Field label="Page address">
        <div className="flex items-center gap-1 text-base font-normal">
          <span className="shrink-0 text-neutral-500">{pagesUrl.replace(/^https?:\/\//, "")}/</span>
          <Input
            name="slug"
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            placeholder="travel-to-japan"
            autoComplete="off"
            spellCheck={false}
            maxLength={60}
          />
        </div>
        <span
          aria-live="polite"
          className={`text-xs font-normal ${slugStatus.state === "error" ? "text-red-600 dark:text-red-400" : "text-neutral-500"}`}
        >
          {slugStatus.state === "checking" && "Checking…"}
          {slugStatus.state === "ok" && "Available"}
          {slugStatus.state === "error" && slugStatus.message}
          {slugStatus.state === "idle" && "Lowercase letters, numbers and hyphens."}
        </span>
      </Field>

      <Field label="Description">
        <textarea
          name="description"
          required
          minLength={DESCRIPTION_MIN_LENGTH}
          maxLength={DESCRIPTION_MAX_LENGTH}
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What is this page about? This helps us review it."
          className="rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-base font-normal outline-none focus:border-neutral-900 dark:border-neutral-700 dark:focus:border-neutral-100"
        />
        <span className="text-xs font-normal text-neutral-500">
          {descriptionLength < DESCRIPTION_MIN_LENGTH
            ? `At least ${DESCRIPTION_MIN_LENGTH} characters (${descriptionLength} so far)`
            : `${descriptionLength}/${DESCRIPTION_MAX_LENGTH}`}
        </span>
      </Field>

      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Keep the page online for</legend>
        {PAGE_LIFETIMES.map((value) => (
          <label key={value} className="flex items-center gap-2">
            <input
              type="radio"
              name="lifetime"
              value={value}
              defaultChecked={value === "30d"}
              required
            />
            {LIFETIME_LABELS[value]}
          </label>
        ))}
        <span className="text-xs text-neutral-500">Counted from when the page is approved.</span>
      </fieldset>

      <Field label={`Website ZIP file (up to ${maxZipMb} MB)`}>
        <input
          name="file"
          type="file"
          accept=".zip,application/zip"
          required
          className="text-sm font-normal"
        />
        <span className="text-xs font-normal text-neutral-500">
          Must contain an index.html. JavaScript is removed, and every image, stylesheet and font
          must be inside the ZIP. YouTube and Google Maps embeds are allowed.
        </span>
      </Field>

      {error && <Alert tone="error">{error}</Alert>}
      {uploading && (
        <div className="flex flex-col gap-1 text-sm">
          <progress value={progress} max={100} className="w-full" />
          {progress < 100 ? `Uploading… ${progress}%` : "Upload complete, saving…"}
        </div>
      )}
      <Button
        type="submit"
        disabled={
          uploading || slugStatus.state === "error" || descriptionLength < DESCRIPTION_MIN_LENGTH
        }
      >
        Upload for review
      </Button>
    </form>
  );
}
