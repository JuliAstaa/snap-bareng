"use client";

import { useState } from "react";
import { loadName } from "@/lib/config";
import { Shell } from "./ui";

export function JoinForm({ code, host, onJoin }: { code: string; host: string; onJoin: (name: string) => void }) {
  const [name, setName] = useState(() => (typeof window === "undefined" ? "" : loadName()));
  return (
    <Shell>
      <div className="mx-auto max-w-sm py-12">
        <p className="label">Undangan foto bareng</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          {host || "Temanmu"} ngajak foto bareng
        </h1>
        <p className="mt-2 text-sm text-muted">
          Room <span className="font-mono tracking-widest">{code}</span>. Isi nama, lalu izinkan kamera.
        </p>
        <form
          className="mt-8 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onJoin(name.trim());
          }}
        >
          <label className="block">
            <span className="label">Nama kamu</span>
            <input
              className="input mt-1.5"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={24}
              autoFocus
              autoComplete="nickname"
              placeholder="mis. Budi"
            />
          </label>
          <button className="btn-primary w-full" disabled={!name.trim()}>
            Masuk room
          </button>
        </form>
      </div>
    </Shell>
  );
}
