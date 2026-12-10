"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button } from "@/components/ui";
import { DESCRIPTION_MIN_LENGTH } from "@/lib/page-input";
import { DescriptionField } from "./description-field";
import { FilePicker } from "./file-picker";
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
  const [file, setFile] = useState<File | null>(null);
  // Bumped after a successful upload to clear the file picker.
  const [pickerKey, setPickerKey] = useState(0);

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
        setFile(null);
        setPickerKey((k) => k + 1);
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
      <div className="flex flex-col gap-1 text-sm font-medium">
        <span>New version</span>
        <FilePicker key={pickerKey} maxMb={maxZipMb} onChange={setFile} />
      </div>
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
          disabled={
            progress !== null || !file || description.trim().length < DESCRIPTION_MIN_LENGTH
          }
        >
          Upload new version
        </Button>
      </div>
    </form>
  );
}
