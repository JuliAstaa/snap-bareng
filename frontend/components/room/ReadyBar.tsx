"use client";

import { useFriend, useIsHost, useMe, useRoom } from "@/store/room";

export function ReadyBar() {
  const me = useMe();
  const friend = useFriend();
  const isHost = useIsHost();
  const send = useRoom((s) => s.send);
  const cameraOk = useRoom((s) => !!s.localStream && !s.cameraLost);

  const bothReady = !!me?.ready && !!friend?.ready && !!friend?.connected;
  let hint = "";
  if (!friend || !friend.connected) hint = "Menunggu teman masuk…";
  else if (!me?.ready) hint = "Tandai siap kalau sudah pas posenya";
  else if (!friend.ready) hint = `Menunggu ${friend.name} siap…`;
  else hint = isHost ? "Semua siap. Mulai!" : `Menunggu ${friend.name} memulai…`;

  return (
    <div className="card sticky bottom-3 z-10 flex flex-wrap items-center gap-3 p-3 shadow-lg">
      <div className="flex min-w-0 flex-1 items-center gap-3 text-sm">
        <Dot on={!!me?.ready} label={me?.name ?? "Kamu"} />
        <Dot on={!!friend?.ready && !!friend.connected} label={friend?.name ?? "Teman"} dim={!friend?.connected} />
        <span className="hidden truncate text-muted sm:inline">{hint}</span>
      </div>
      <button
        className="btn"
        onClick={() => send({ type: "ready", ready: !me?.ready })}
        aria-pressed={!!me?.ready}
        disabled={!cameraOk && !me?.ready}
        title={cameraOk ? undefined : "Kamera belum aktif"}
      >
        {me?.ready ? "Batal siap" : "Saya siap"}
      </button>
      {isHost && (
        <button className="btn-primary" disabled={!bothReady} onClick={() => send({ type: "start" })}>
          Mulai foto
        </button>
      )}
      <p className="w-full text-xs text-muted sm:hidden">{hint}</p>
    </div>
  );
}

/** One-device rooms: no friend to wait for, just pose and start. */
export function StartBar() {
  const send = useRoom((s) => s.send);
  const cameraOk = useRoom((s) => !!s.localStream && !s.cameraLost);
  const countdown = useRoom((s) => s.state?.settings.countdown ?? 3);
  return (
    <div className="card sticky bottom-3 z-10 flex flex-wrap items-center gap-3 p-3 shadow-lg">
      <span className="min-w-0 flex-1 text-sm text-muted">
        {cameraOk
          ? `Masuk frame semua, ada hitung mundur ${countdown} detik tiap jepretan.`
          : "Menunggu kamera aktif…"}
      </span>
      <button className="btn-primary" disabled={!cameraOk} onClick={() => send({ type: "start" })}>
        Mulai foto
      </button>
    </div>
  );
}

function Dot({ on, label, dim }: { on: boolean; label: string; dim?: boolean }) {
  return (
    <span className={`flex min-w-0 items-center gap-1.5 ${dim ? "opacity-50" : ""}`}>
      <span className={`size-2.5 shrink-0 rounded-full ${on ? "bg-ok" : "border border-muted"}`} aria-hidden />
      <span className="truncate">{label}</span>
      <span className="sr-only">{on ? "siap" : "belum siap"}</span>
    </span>
  );
}
