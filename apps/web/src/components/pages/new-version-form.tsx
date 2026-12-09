"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, Field } from "@/components/ui";
import { DESCRIPTION_MIN_LENGTH } from "@/lib/page-input";
import { DescriptionField } from "./description-field";
import { postUpload } from "./upload-request";

export function NewVersionForm({
  pageId,
  description: initialDescription,
  maxZipMb,
}: {
  pageId: string;
  description: string;
  maxZipMb: number;
}) {
  const router = useRouter();
  const [description, setDescription] = useState(initialDescription);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    form.set("pageId", pageId);
    const file = form.get("file");
    if (file instanceof File && file.size > maxZipMb * 1024 * 1024) {
      return setResult({ ok: false, message: `The file must be smaller than ${maxZipMb} MB.` });
    }
    setResult(null);
    setProgress(0);
    postUpload(form, setProgress).then((res) => {
      setProgress(null);
      if (res.ok) {
        formElement.reset();
        setResult({
          ok: true,
          message: "Uploaded. The new version will be reviewed before it replaces the live one.",
        });
        router.refresh();
      } else {
        setResult({ ok: false, message: res.error ?? "Upload failed." });
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <DescriptionField value={description} onChange={setDescription} />
      <Field label={`ZIP file or single HTML file (up to ${maxZipMb} MB)`}>
        <input
          name="file"
          type="file"
          accept=".zip,.html,.htm,application/zip,text/html"
          required
          className="text-sm font-normal"
        />
      </Field>
      {result && <Alert tone={result.ok ? "success" : "error"}>{result.message}</Alert>}
      {progress !== null && (
        <div className="flex flex-col gap-1 text-sm">
          <progress value={progress} max={100} className="w-full" />
          {progress < 100 ? `Uploading… ${progress}%` : "Upload complete, saving…"}
        </div>
      )}
      <div>
        <Button
          type="submit"
          disabled={progress !== null || description.trim().length < DESCRIPTION_MIN_LENGTH}
        >
          Upload new version
        </Button>
      </div>
    </form>
  );
}
