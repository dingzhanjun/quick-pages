"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import { primaryActionColors } from "@/components/ui";

const ACCEPT = ".zip,.html,.htm,application/zip,text/html";
const ALLOWED_NAME = /\.(zip|html?)$/i;

/**
 * File input for uploads: a drop zone with a clear "Choose a file" button, drag and drop, and the
 * chosen file's name and size. The native input stays in the form (name="file"), so FormData picks
 * it up. Calls `onChange` with the file once it passes the type and size checks, otherwise null.
 */
export function FilePicker({
  name = "file",
  maxMb,
  onChange,
}: {
  name?: string;
  maxMb: number;
  onChange: (file: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  function accept(next: File | null) {
    if (next && !ALLOWED_NAME.test(next.name)) {
      return reject(`“${next.name}” isn't a ZIP or HTML file.`);
    }
    if (next && next.size > maxMb * 1024 * 1024) {
      return reject(`“${next.name}” is ${formatSize(next.size)}. The limit is ${maxMb} MB.`);
    }
    setError(null);
    setFile(next);
    onChange(next);
  }

  function reject(message: string) {
    if (inputRef.current) inputRef.current.value = "";
    setError(message);
    setFile(null);
    onChange(null);
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files;
    if (!dropped.length || !inputRef.current) return;
    // Put the dropped file into the real input so the form submits it.
    const transfer = new DataTransfer();
    transfer.items.add(dropped[0]!);
    inputRef.current.files = transfer.files;
    accept(dropped[0]!);
  }

  function clear() {
    if (inputRef.current) inputRef.current.value = "";
    setError(null);
    setFile(null);
    onChange(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center gap-3 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand dark:has-[:focus-visible]:outline-accent ${
          dragging
            ? "border-brand bg-brand/10 dark:border-accent dark:bg-accent/10"
            : file
              ? "border-neutral-300 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900"
              : "border-neutral-300 hover:border-brand hover:bg-brand/5 dark:border-neutral-700 dark:hover:border-accent dark:hover:bg-accent/5"
        }`}
      >
        <input
          ref={inputRef}
          name={name}
          type="file"
          accept={ACCEPT}
          required
          aria-describedby={hintId}
          className="sr-only"
          onChange={(e) => accept(e.target.files?.[0] ?? null)}
        />
        {file ? (
          <>
            <FileIcon />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium break-all">{file.name}</span>
              <span className="text-xs font-normal text-neutral-500">{formatSize(file.size)}</span>
            </span>
            <span className="text-sm font-medium text-brand underline underline-offset-2 dark:text-accent">
              Choose a different file
            </span>
          </>
        ) : (
          <>
            <UploadIcon />
            <span className={`rounded-md px-4 py-2 text-sm font-medium ${primaryActionColors}`}>
              Choose a file
            </span>
            <span className="text-sm font-normal text-neutral-600 dark:text-neutral-400">
              or drag it here
            </span>
          </>
        )}
        <span id={hintId} className="text-xs font-normal text-neutral-500">
          ZIP or HTML file, up to {maxMb} MB
        </span>
      </label>
      {file && (
        <div>
          <button
            type="button"
            onClick={clear}
            className="text-sm font-normal text-neutral-600 underline underline-offset-2 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
          >
            Remove file
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-normal text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function UploadIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-8 w-8 fill-none stroke-neutral-400 stroke-[1.6]"
    >
      <path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" strokeLinecap="round" />
    </svg>
  );
}

function FileIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-8 w-8 fill-none stroke-brand stroke-[1.6] dark:stroke-accent"
    >
      <path
        d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z"
        strokeLinejoin="round"
      />
      <path d="M14 3v5h5" strokeLinejoin="round" />
    </svg>
  );
}
