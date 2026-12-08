/** POSTs a form to /api/uploads with progress (fetch can't report upload progress). */
export function postUpload(
  form: FormData,
  onProgress: (percent: number) => void,
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status === 201) return resolve({ ok: true });
      try {
        resolve({
          ok: false,
          error: (JSON.parse(xhr.responseText) as { error?: string }).error ?? "Upload failed.",
        });
      } catch {
        resolve({
          ok: false,
          error:
            xhr.status === 413 ? "The ZIP file is too large." : "Upload failed. Please try again.",
        });
      }
    };
    xhr.onerror = () =>
      resolve({ ok: false, error: "Upload failed. Check your connection and try again." });
    xhr.send(form);
  });
}
