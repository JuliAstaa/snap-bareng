"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { startCamera } from "@/store/media";
import { useRoom } from "@/store/room";

export function Logo() {
  return (
    <Link href="/" className="font-semibold tracking-tight">
      snap<span className="text-accent">.</span>bareng
    </Link>
  );
}

export function Shell({ children, code }: { children: ReactNode; code?: string }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 pb-10 sm:px-6">
      <header className="flex items-center justify-between py-4">
        <Logo />
        {code && <StatusPill code={code} />}
      </header>
      {code && <Banners />}
      <main className="flex-1">{children}</main>
      <Toast />
    </div>
  );
}

function StatusPill({ code }: { code: string }) {
  const status = useRoom((s) => s.status);
  const color =
    status === "open" ? "bg-ok" : status === "closed" ? "bg-red-500" : "bg-amber-500 animate-pulse";
  const label = status === "open" ? "Terhubung" : status === "closed" ? "Terputus" : "Menyambung…";
  return (
    <div className="flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs">
      <span className={`size-2 rounded-full ${color}`} aria-hidden />
      <span className="font-mono tracking-widest">{code}</span>
      <span className="sr-only">{label}</span>
    </div>
  );
}

function Banners() {
  const cameraError = useRoom((s) => s.cameraError);
  const cameraLost = useRoom((s) => s.cameraLost);
  const status = useRoom((s) => s.status);
  return (
    <div className="space-y-2 pb-3">
      {status === "reconnecting" && (
        <div className="rounded-xl bg-amber-500/15 px-4 py-2 text-sm">Koneksi terputus, menyambung ulang…</div>
      )}
      {(cameraError || cameraLost) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent/10 px-4 py-2 text-sm">
          <span>{cameraLost ? "Kamera berhenti (tab sempat di background)." : cameraError}</span>
          <button className="btn py-1.5" onClick={() => void startCamera()}>
            Aktifkan kamera lagi
          </button>
        </div>
      )}
    </div>
  );
}

function Toast() {
  const toast = useRoom((s) => s.toast);
  if (!toast) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-6 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-foreground px-4 py-2 text-sm text-background shadow-lg"
    >
      {toast}
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-24 text-sm text-muted">
      <span className="size-6 animate-spin rounded-full border-2 border-line border-t-accent" />
      {label}
    </div>
  );
}

export function VideoTile({
  stream,
  muted,
  mirror,
  label,
  videoRef,
  className = "",
  children,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  label?: string;
  videoRef?: (el: HTMLVideoElement | null) => void;
  className?: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (v.srcObject !== stream) v.srcObject = stream;
    if (stream) void v.play().catch(() => {});
  }, [stream]);
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-neutral-900 ${className}`}>
      <video
        ref={(el) => {
          ref.current = el;
          videoRef?.(el);
        }}
        autoPlay
        playsInline
        muted={muted}
        className={`h-full w-full object-cover ${mirror ? "-scale-x-100" : ""} ${stream ? "" : "invisible"}`}
      />
      {!stream && (
        <div className="absolute inset-0 grid place-items-center text-sm text-neutral-400">
          {label ? `Menunggu video ${label}…` : "Tanpa video"}
        </div>
      )}
      {label && (
        <span className="absolute bottom-2 left-2 max-w-[80%] truncate rounded-full bg-black/55 px-2.5 py-1 text-xs text-white">
          {label}
        </span>
      )}
      {children}
    </div>
  );
}
