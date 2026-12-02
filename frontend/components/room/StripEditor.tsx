"use client";

import { useState } from "react";
import { renderStripPng } from "@/lib/strip";
import { uploadWithRetry } from "@/lib/upload";
import { toast, useIsHost, useRoom } from "@/store/room";
import { CaptionInput, Field, FilterPicker, FramePicker } from "./SettingsPanel";
import { StripCanvas, useStripInput } from "./StripCanvas";

export function StripEditor() {
  const state = useRoom((s) => s.state);
  const send = useRoom((s) => s.send);
  const isHost = useIsHost();
  const input = useStripInput();
  const [saving, setSaving] = useState(false);
  if (!state || !input) return null;

  const { slots } = state.settings;
  const host = state.peers.find((p) => p.role === "host");

  const assign = (slot: number, shot: number) => {
    const next = [...slots];
    // Swap if the shot is already used in another slot.
    const prev = next.indexOf(shot);
    if (prev >= 0 && prev !== slot) next[prev] = next[slot];
    next[slot] = shot;
    send({ type: "settings", slots: next });
  };

  const finish = async () => {
    const { code, token } = useRoom.getState();
    if (!token) return;
    setSaving(true);
    try {
      const blob = await renderStripPng(input, 2);
      await uploadWithRetry(`/rooms/${code}/result`, blob, token);
      // The server switches both peers to the result screen.
    } catch (e) {
      toast((e as Error).message || "Gagal menyimpan strip");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        <div>
          <h1 className="text-lg font-semibold">Susun strip</h1>
          <p className="text-sm text-muted">
            {isHost ? "Pilih jepretan untuk tiap slot, lalu filter." : `${host?.name ?? "Host"} sedang menyusun strip.`}
          </p>
        </div>

        <div className="card space-y-3 p-4">
          <p className="label">Slot</p>
          {slots.map((current, slot) => (
            <div key={slot} className="flex items-center gap-3">
              <span className="w-14 shrink-0 text-sm text-muted">Slot {slot + 1}</span>
              <div className="flex flex-wrap gap-1.5">
                {state.shots.map((s) => {
                  const complete = !!(s.host && (state.mode === "local" || s.guest));
                  return (
                    <button
                      key={s.index}
                      className="relative size-12 overflow-hidden rounded-lg border-2 disabled:opacity-40"
                      style={{ borderColor: current === s.index ? "var(--accent)" : "transparent" }}
                      disabled={!isHost || (!complete && current !== s.index)}
                      onClick={() => assign(slot, s.index)}
                      aria-pressed={current === s.index}
                      aria-label={`Jepretan ${s.index + 1} untuk slot ${slot + 1}`}
                    >
                      {s.host ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.host.url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="grid h-full place-items-center bg-line text-xs">—</span>
                      )}
                      <span className="absolute bottom-0 right-0 rounded-tl bg-black/60 px-1 text-[10px] text-white">
                        {s.index + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="card space-y-4 p-4">
          <Field label="Filter">
            <FilterPicker disabled={!isHost} />
          </Field>
          <Field label="Frame">
            <FramePicker disabled={!isHost} />
          </Field>
          <Field label="Caption">
            <CaptionInput disabled={!isHost} />
          </Field>
        </div>

        {isHost && (
          <div className="flex flex-wrap gap-3">
            <button className="btn" onClick={() => send({ type: "phase", phase: "review" })} disabled={saving}>
              Kembali ke review
            </button>
            <button className="btn-primary flex-1" onClick={finish} disabled={saving}>
              {saving ? "Menyimpan…" : "Selesai & simpan"}
            </button>
          </div>
        )}
      </div>
      <aside className="mx-auto w-full max-w-[300px] lg:sticky lg:top-4 lg:self-start">
        <p className="label mb-2 text-center">Preview live</p>
        <StripCanvas input={input} />
      </aside>
    </div>
  );
}
