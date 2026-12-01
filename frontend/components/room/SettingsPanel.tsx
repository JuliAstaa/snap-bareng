"use client";

import { useEffect, useRef, useState } from "react";
import { FRAME_SWATCH } from "@/lib/strip";
import { FILTER_LABEL, FRAME_LABEL, LAYOUT_LABEL, type Filter, type Frame, type Layout } from "@/lib/types";
import { useIsHost, useRoom } from "@/store/room";

/** Debounced caption input that does not fight the server echo while typing. */
export function CaptionInput({ disabled }: { disabled: boolean }) {
  const caption = useRoom((s) => s.state?.settings.caption ?? "");
  const send = useRoom((s) => s.send);
  const [value, setValue] = useState(caption);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!focused.current) setValue(caption);
  }, [caption]);
  return (
    <input
      className="input py-2.5 text-sm"
      value={value}
      maxLength={40}
      disabled={disabled}
      placeholder="Caption di bawah strip"
      onFocus={() => (focused.current = true)}
      onBlur={() => (focused.current = false)}
      onChange={(e) => {
        const v = e.target.value;
        setValue(v);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => send({ type: "settings", caption: v }), 120);
      }}
    />
  );
}

export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  disabled,
  render,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  disabled: boolean;
  render: (v: T) => React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          className="chip"
          data-on={o === value}
          disabled={disabled && o !== value}
          aria-pressed={o === value}
          onClick={() => !disabled && o !== value && onChange(o)}
        >
          {render(o)}
        </button>
      ))}
    </div>
  );
}

export function FramePicker({ disabled }: { disabled: boolean }) {
  const frame = useRoom((s) => s.state?.settings.frame ?? "classic");
  const send = useRoom((s) => s.send);
  return (
    <Chips<Frame>
      options={Object.keys(FRAME_LABEL) as Frame[]}
      value={frame}
      disabled={disabled}
      onChange={(v) => send({ type: "settings", frame: v })}
      render={(v) => (
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-full border border-black/20" style={{ background: FRAME_SWATCH[v] }} />
          {FRAME_LABEL[v]}
        </span>
      )}
    />
  );
}

export function FilterPicker({ disabled }: { disabled: boolean }) {
  const filter = useRoom((s) => s.state?.settings.filter ?? "none");
  const send = useRoom((s) => s.send);
  return (
    <Chips<Filter>
      options={Object.keys(FILTER_LABEL) as Filter[]}
      value={filter}
      disabled={disabled}
      onChange={(v) => send({ type: "settings", filter: v })}
      render={(v) => FILTER_LABEL[v]}
    />
  );
}

export function SettingsPanel() {
  const isHost = useIsHost();
  const settings = useRoom((s) => s.state?.settings);
  const send = useRoom((s) => s.send);
  if (!settings) return null;
  const ro = !isHost;
  return (
    <div className="card space-y-4 p-4">
      <div className="flex items-baseline justify-between">
        <p className="label">Pengaturan strip</p>
        {ro && <span className="text-xs text-muted">Diatur host</span>}
      </div>
      <Field label="Layout">
        <Chips<Layout>
          options={["strip3", "strip4", "grid"]}
          value={settings.layout}
          disabled={ro}
          onChange={(v) => send({ type: "settings", layout: v })}
          render={(v) => LAYOUT_LABEL[v]}
        />
      </Field>
      <Field label="Frame">
        <FramePicker disabled={ro} />
      </Field>
      <Field label="Countdown">
        <Chips<number>
          options={[3, 5, 10]}
          value={settings.countdown}
          disabled={ro}
          onChange={(v) => send({ type: "settings", countdown: v })}
          render={(v) => `${v} detik`}
        />
      </Field>
      <Field label="Caption">
        <CaptionInput disabled={ro} />
      </Field>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      {children}
    </div>
  );
}
