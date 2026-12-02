export async function openCamera(audio = true): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Browser tidak mendukung kamera (pastikan pakai HTTPS).");
  }
  const video = { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } };
  if (!audio) return navigator.mediaDevices.getUserMedia({ video, audio: false });
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio: true });
  } catch (e) {
    // No mic, or mic permission denied: photos only need video.
    if ((e as { name?: string })?.name === "NotAllowedError" && !(await videoAllowed())) throw e;
    return navigator.mediaDevices.getUserMedia({ video, audio: false });
  }
}

async function videoAllowed(): Promise<boolean> {
  try {
    const st = await navigator.permissions?.query({ name: "camera" as PermissionName });
    return st?.state !== "denied";
  } catch {
    return true;
  }
}

export function cameraErrorMessage(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError") return "Izin kamera ditolak. Aktifkan izin kamera di pengaturan browser.";
  if (name === "NotFoundError") return "Kamera tidak ditemukan.";
  if (name === "NotReadableError") return "Kamera sedang dipakai aplikasi lain.";
  return (e as Error)?.message || "Kamera tidak bisa dibuka.";
}

/**
 * Captures the frame currently shown by a *visible* video element (hidden videos can be
 * paused by the browser and yield black frames). Mirrored to match the selfie preview.
 */
export function captureJpeg(video: HTMLVideoElement, maxSide = 1280, quality = 0.85): Promise<Blob> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return Promise.reject(new Error("Video kamera belum siap"));
  const scale = Math.min(1, maxSide / Math.max(vw, vh));
  const w = Math.round(vw * scale);
  const h = Math.round(vh * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, w, h);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Gagal membuat JPEG"))), "image/jpeg", quality),
  );
}
