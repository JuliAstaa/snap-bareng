"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { loadImage, renderStrip, stripSize, type StripInput, type StripPair } from "@/lib/strip";
import type { RoomState } from "@/lib/types";
import { useRoom } from "@/store/room";

/** Loads the photos that the current slots point at. */
export function useSlotPairs(state: RoomState | null): (StripPair | null)[] {
  const [pairs, setPairs] = useState<(StripPair | null)[]>([]);
  const key = state
    ? state.settings.slots
        .map((i) => {
          const s = state.shots[i];
          return `${s?.host?.url ?? ""}|${s?.guest?.url ?? ""}`;
        })
        .join(",")
    : "";
  useEffect(() => {
    if (!state) return;
    let cancelled = false;
    const load = (url?: string) => (url ? loadImage(url).catch(() => null) : Promise.resolve(null));
    Promise.all(
      state.settings.slots.map(async (i) => {
        const s = state.shots[i];
        if (!s) return null;
        const [host, guest] = await Promise.all([load(s.host?.url), load(s.guest?.url)]);
        return { host, guest };
      }),
    ).then((p) => !cancelled && setPairs(p));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return pairs;
}

export function useStripInput(): StripInput | null {
  const state = useRoom((s) => s.state);
  const pairs = useSlotPairs(state);
  const host = state?.peers.find((p) => p.role === "host")?.name ?? "";
  const guest = state?.peers.find((p) => p.role === "guest")?.name ?? "";
  const single = state?.mode === "local";
  const s = state?.settings;
  return useMemo(
    () =>
      s
        ? { layout: s.layout, frame: s.frame, filter: s.filter, caption: s.caption, names: [host, guest], single, pairs }
        : null,
    [s, host, guest, single, pairs],
  );
}

export function StripCanvas({ input, className = "" }: { input: StripInput; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    renderStrip(ref.current, input, dpr);
  }, [input]);
  const { width, height } = stripSize(input.layout, 1, input.single);
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label="Preview photostrip"
      className={`h-auto w-full rounded-lg shadow-[0_10px_30px_-12px_rgba(0,0,0,0.35)] ${className}`}
      style={{ aspectRatio: `${width} / ${height}` }}
    />
  );
}
