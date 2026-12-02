"use client";

import type { Photo } from "@/lib/types";
import { useIsHost, useRoom } from "@/store/room";

export function ReviewGrid() {
  const state = useRoom((s) => s.state);
  const send = useRoom((s) => s.send);
  const isHost = useIsHost();
  if (!state) return null;
  const host = state.peers.find((p) => p.role === "host");
  const guest = state.peers.find((p) => p.role === "guest");
  const local = state.mode === "local";
  const okCount = state.shots.filter((s) => s.host && (local || s.guest)).length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Cek hasil jepretan</h1>
        <p className="text-sm text-muted">
          {local
            ? "Ada yang merem atau blur? Retake satu jepretan saja."
            : "Ada yang merem atau blur? Minta retake satu jepretan, nanti diulang serentak."}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {state.shots.map((s) => (
          <div key={s.index} className="card overflow-hidden">
            {local ? (
              <Thumb photo={s.host} wide />
            ) : (
              <div className="grid grid-cols-2 gap-0.5 bg-line">
                <Thumb photo={s.host} name={host?.name} />
                <Thumb photo={s.guest} name={guest?.name} />
              </div>
            )}
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-sm">
                #{s.index + 1}
                {s.failed && <span className="ml-2 text-xs text-red-500">foto tidak masuk</span>}
              </span>
              <button className="btn py-1.5" onClick={() => send({ type: "retake", index: s.index })}>
                Retake
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="card sticky bottom-3 flex flex-wrap items-center justify-between gap-3 p-3 shadow-lg">
        <span className="text-sm text-muted">
          {okCount} dari {state.shots.length} jepretan {local ? "masuk" : "lengkap"}
        </span>
        {isHost ? (
          <button className="btn-primary" disabled={okCount === 0} onClick={() => send({ type: "phase", phase: "edit" })}>
            Lanjut susun strip
          </button>
        ) : (
          <span className="text-sm">Menunggu {host?.name ?? "host"} lanjut…</span>
        )}
      </div>
    </div>
  );
}

function Thumb({ photo, name, wide }: { photo: Photo | null; name?: string; wide?: boolean }) {
  return (
    <div className={`relative bg-card ${wide ? "aspect-[4/3]" : "aspect-square"}`}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo.url} alt={`Foto ${name ?? ""}`} className="h-full w-full object-cover" />
      ) : (
        <div className="grid h-full place-items-center text-xs text-muted">Tidak ada foto</div>
      )}
      {name && (
        <span className="absolute bottom-1.5 left-1.5 max-w-[85%] truncate rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white">
          {name}
        </span>
      )}
    </div>
  );
}
