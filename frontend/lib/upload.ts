import { API } from "./config";

export class UploadError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** POSTs a blob with up to `tries` attempts; 4xx responses are not retried. */
export async function uploadWithRetry<T = unknown>(
  path: string,
  blob: Blob,
  token: string,
  tries = 3,
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(`${API}${path}`, {
        method: "POST",
        headers: { "Content-Type": blob.type, "X-Peer-Token": token },
        body: blob,
      });
      if (res.ok) return (await res.json()) as T;
      const body = await res.json().catch(() => ({}));
      const err = new UploadError(body.message ?? `Upload gagal (${res.status})`, res.status);
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) throw err;
      lastErr = err;
    } catch (e) {
      if (e instanceof UploadError && e.status >= 400 && e.status < 500) throw e;
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 600 * 2 ** i));
  }
  throw lastErr instanceof Error ? lastErr : new Error("Upload gagal");
}
