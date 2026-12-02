"use client";

import { useOrigin } from "@/lib/client";
import { toast, useIsHost, useRoom } from "@/store/room";

export function downloadUrl(url: string) {
  return url + (url.includes("?") ? "&" : "?") + "download=1";
}

export function ResultView() {
  const state = useRoom((s) => s.state);
  const send = useRoom((s) => s.send);
  const isHost = useIsHost();
  const origin = useOrigin();
  if (!state?.resultUrl || !state.resultId) return null;

  const pageUrl = `${origin}/h/${state.resultId}`;
  const host = state.peers.find((p) => p.role === "host");

  return (
    <div className="mx-auto grid max-w-4xl gap-8 md:grid-cols-[minmax(0,320px)_1fr] md:items-start">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={state.resultUrl}
        alt="Photostrip hasil foto bareng"
        className="mx-auto w-full max-w-[320px] rounded-lg shadow-[0_10px_30px_-12px_rgba(0,0,0,0.35)]"
      />
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Jadi! 🎞️</h1>
          <p className="mt-1 text-sm text-muted">
            {state.mode === "local"
              ? "Bagikan link ke yang ikut foto."
              : "Kalian berdua dapat strip yang sama."}{" "}
            Link hasil berlaku 7 hari, foto mentah dihapus saat room kedaluwarsa.
          </p>
        </div>
        <a className="btn-primary w-full" href={downloadUrl(state.resultUrl)} download>
          Download PNG
        </a>
        <div className="card space-y-2 p-4">
          <p className="label">Link hasil</p>
          <div className="truncate rounded-lg bg-background px-3 py-2 font-mono text-xs">{pageUrl}</div>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn py-2"
              onClick={() =>
                navigator.clipboard.writeText(pageUrl).then(
                  () => toast("Link disalin"),
                  () => toast("Tidak bisa menyalin"),
                )
              }
            >
              Salin
            </button>
            <a
              className="btn py-2"
              href={`https://wa.me/?text=${encodeURIComponent(`Hasil foto bareng kita: ${pageUrl}`)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Kirim ke WA
            </a>
          </div>
        </div>
        {isHost ? (
          <button className="btn w-full" onClick={() => send({ type: "phase", phase: "lobby" })}>
            {state.mode === "local" ? "Foto lagi" : "Sesi baru di room ini"}
          </button>
        ) : (
          <p className="text-center text-sm text-muted">{host?.name ?? "Host"} bisa memulai sesi baru dari room ini.</p>
        )}
      </div>
    </div>
  );
}
