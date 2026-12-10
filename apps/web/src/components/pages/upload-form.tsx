"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { DescriptionField } from "./description-field";
import { FilePicker } from "./file-picker";
import { postUpload } from "./upload-request";
import {
  DESCRIPTION_MIN_LENGTH,
  LIFETIME_LABELS,
  OG_DESCRIPTION_MAX_LENGTH,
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
  const [file, setFile] = useState<File | null>(null);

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
      return setError(`The file must be smaller than ${maxZipMb} MB.`);
    }
    setError(null);
    setProgress(0);

    postUpload(form, setProgress).then((result) => {
      if (result.ok) {
        router.push("/dashboard");
        router.refresh();
      } else {
        setProgress(null);
        setError(result.error ?? "Upload failed.");
      }
    });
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

      <Field label="Link preview description (optional)">
        <textarea
          name="ogDescription"
          rows={2}
          maxLength={OG_DESCRIPTION_MAX_LENGTH}
          placeholder="Ten days in Kyoto and Tokyo: temples, trains and too much ramen."
          className="rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-base font-normal outline-none focus:border-neutral-900 dark:border-neutral-700 dark:focus:border-neutral-100"
        />
        <span className="text-xs font-normal text-neutral-500">
          The short text shown under your page&apos;s title when the link is shared in chats and on
          social media. Up to {OG_DESCRIPTION_MAX_LENGTH} characters.
        </span>
      </Field>

      <DescriptionField value={description} onChange={setDescription} />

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

      {/* Not a <Field>: the picker has its own <label>, and labels can't be nested. */}
      <div className="flex flex-col gap-1 text-sm font-medium">
        <span>Your website</span>
        <FilePicker maxMb={maxZipMb} onChange={setFile} />
        <span className="text-xs font-normal text-neutral-500">
          A ZIP needs an index.html, or just one HTML page. A single HTML file becomes the page
          whatever its name, so embed its images in it. JavaScript is removed, and images,
          stylesheets and fonts from other websites are removed too. YouTube and Google Maps embeds
          are allowed.
        </span>
      </div>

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
          uploading ||
          !file ||
          slugStatus.state === "error" ||
          descriptionLength < DESCRIPTION_MIN_LENGTH
        }
      >
        Upload for review
      </Button>
    </form>
  );
}
