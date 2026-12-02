"use client";

import { useEffect, useRef, useState } from "react";
import { captureJpeg } from "@/lib/camera";
import { serverNow } from "@/lib/clock";
import { uploadWithRetry } from "@/lib/upload";
import { set, useFriend, useIsLocal, useRoom, type UploadStatus } from "@/store/room";
import { VideoTile } from "./ui";

// A shot whose time passed more than this long ago (e.g. after a reconnect) is skipped.
const MISSED_AFTER_MS = 1500;

function setUpload(key: string, status: UploadStatus) {
  set((s) => ({ uploads: { ...s.uploads, [key]: status } }));
}

export function SessionView() {
  const schedule = useRoom((s) => s.schedule);
  const shots = useRoom((s) => s.state?.shots ?? []);
  const retakeIndex = useRoom((s) => s.state?.retakeIndex ?? -1);
  const local = useRoom((s) => s.localStream);
  const remote = useRoom((s) => s.remoteStream);
  const friend = useFriend();
  const oneDevice = useIsLocal();

  const videoEl = useRef<HTMLVideoElement | null>(null);
  const handled = useRef(new Set<string>());
  const [count, setCount] = useState<number | null>(null);
  const [current, setCurrent] = useState(0);
  const [flash, setFlash] = useState(0);

  useEffect(() => {
    if (!schedule) return;
    const { round, shots: items } = schedule;

    const capture = async (index: number) => {
      const key = `${round}:${index}`;
      const { code, token } = useRoom.getState();
      const video = videoEl.current;
      if (!video || !token) {
        setUpload(key, "failed");
        return;
      }
      setUpload(key, "capturing");
      try {
        const blob = await captureJpeg(video);
        setFlash((f) => f + 1);
        setUpload(key, "uploading");
        await uploadWithRetry(`/rooms/${code}/shots/${round}/${index}`, blob, token);
        setUpload(key, "done");
      } catch (e) {
        console.warn("shot", index, e);
        setUpload(key, "failed");
      }
    };

    // Poll the corrected server clock instead of one long setTimeout: timers drift
    // and get throttled when the tab is busy.
    const tick = () => {
      const now = serverNow();
      let next: { pos: number; remaining: number } | null = null;
      items.forEach((it, pos) => {
        const key = `${round}:${it.index}`;
        if (handled.current.has(key)) return;
        const remaining = it.at - now;
        if (remaining <= 0) {
          handled.current.add(key);
          if (remaining > -MISSED_AFTER_MS) void capture(it.index);
          return;
        }
        if (!next) next = { pos, remaining };
      });
      const n = next as { pos: number; remaining: number } | null;
      setCount(n ? Math.ceil(n.remaining / 1000) : null);
      if (n) setCurrent(n.pos);
    };
    tick();
    const id = setInterval(tick, 25);
    return () => clearInterval(id);
  }, [schedule]);

  const total = schedule?.shots.length ?? 0;
  const isRetake = retakeIndex >= 0;
  const countdownLen = useRoom((s) => s.state?.settings.countdown ?? 3);

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold">
          {isRetake ? `Retake jepretan #${retakeIndex + 1}` : `Jepretan ${Math.min(current + 1, total)} / ${total}`}
        </h1>
        <span className="text-sm text-muted">Lihat ke kamera!</span>
      </div>

      <div className="relative mx-auto max-w-3xl">
        <VideoTile
          stream={local}
          muted
          mirror
          videoRef={(el) => {
            videoEl.current = el;
          }}
          className="aspect-[3/4] sm:aspect-video"
        >
          {count !== null && count <= countdownLen && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <span
                key={count}
                className="animate-pop text-[min(40vw,12rem)] font-bold leading-none text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)]"
              >
                {count}
              </span>
            </div>
          )}
          {count !== null && count > countdownLen && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <span className="rounded-full bg-black/50 px-4 py-2 text-sm text-white">Bersiap…</span>
            </div>
          )}
          {flash > 0 && <div key={flash} className="animate-flash pointer-events-none absolute inset-0 bg-white" />}
        </VideoTile>
        {!oneDevice && (
          <div className="absolute bottom-3 right-3 w-[28%]">
            <VideoTile
              stream={friend?.connected ? remote : null}
              label={friend?.name}
              className="aspect-[3/4] border-2 border-white/70 shadow-lg sm:aspect-video"
            />
          </div>
        )}
      </div>

      <Progress shots={shots} schedule={schedule} />
    </div>
  );
}

function Progress({
  shots,
  schedule,
}: {
  shots: { index: number; host: unknown; guest: unknown }[];
  schedule: { round: number; shots: { index: number }[] } | null;
}) {
  const peers = useRoom((s) => s.state?.peers ?? []);
  const uploads = useRoom((s) => s.uploads);
  const role = useRoom((s) => s.role);
  if (!schedule) return null;
  return (
    <div className="card mx-auto max-w-3xl p-4">
      <p className="label mb-3">Foto masuk</p>
      <div className="space-y-2">
        {peers.map((p) => (
          <div key={p.role} className="flex items-center gap-3 text-sm">
            <span className="w-24 truncate">{p.name}</span>
            <div className="flex gap-1.5">
              {schedule.shots.map(({ index }) => {
                const s = shots[index];
                const got = p.role === "host" ? !!s?.host : !!s?.guest;
                const mine = p.role === role ? uploads[`${schedule.round}:${index}`] : undefined;
                const state = got ? "done" : mine === "failed" ? "failed" : mine ? "busy" : "wait";
                return (
                  <span
                    key={index}
                    title={`Jepretan ${index + 1}`}
                    className={`grid size-7 place-items-center rounded-md text-xs font-medium ${
                      state === "done"
                        ? "bg-ok text-white"
                        : state === "failed"
                          ? "bg-red-500 text-white"
                          : state === "busy"
                            ? "animate-pulse bg-amber-400 text-black"
                            : "border border-line text-muted"
                    }`}
                  >
                    {index + 1}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
