import "server-only";
import { env } from "./env";

/**
 * Client for apps/worker's internal storage API (see apps/worker/src/internal.ts). R2 is only
 * reachable through the Worker, so the app never holds Cloudflare credentials.
 */
async function call(path: string, init: RequestInit): Promise<Response> {
  const { WORKER_URL, INTERNAL_API_SECRET } = env();
  const response = await fetch(new URL(`/_internal/${path}`, WORKER_URL), {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${INTERNAL_API_SECRET}` },
  });
  if (!response.ok) {
    throw new Error(
      `Storage request ${init.method} ${path} failed: ${response.status} ${await response.text()}`,
    );
  }
  return response;
}

export async function putObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
  await call(`objects/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: body as BodyInit,
    headers: { "Content-Type": contentType },
  });
}

/** Deletes every object under `prefix` (must end with "/"). */
export async function deletePrefix(prefix: string): Promise<void> {
  await call(`objects?prefix=${encodeURIComponent(prefix)}`, { method: "DELETE" });
}

export function siteFilesPrefix(pageId: string, deployId: string): string {
  return `sites/${pageId}/${deployId}/`;
}

export function originalZipKey(pageId: string, deployId: string): string {
  return `uploads/${pageId}/${deployId}.zip`;
}
