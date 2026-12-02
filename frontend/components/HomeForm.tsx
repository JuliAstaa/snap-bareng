"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useClientValue } from "@/lib/client";
import { API, loadName, saveIdentity, saveName } from "@/lib/config";
import type { Mode } from "@/lib/types";

const MODES: { value: Mode; title: string; body: string }[] = [
  { value: "remote", title: "Jarak jauh", body: "Beda tempat, 2 device" },
  { value: "local", title: "Jarak dekat", body: "Bareng di 1 device" },
];

const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

export function HomeForm() {
  const router = useRouter();
  const savedName = useClientValue(loadName, "");
  const [typed, setName] = useState<string | null>(null);
  const name = typed ?? savedName;
  const [mode, setMode] = useState<Mode>("remote");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${API}/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: n, mode }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message ?? "Gagal membuat room");
      saveName(n);
      saveIdentity(body.code, { token: body.token, name: n });
      router.push(`/r/${body.code}`);
    } catch (err) {
      setError((err as Error).message === "Failed to fetch" ? "Server tidak bisa dihubungi" : (err as Error).message);
      setBusy(false);
    }
  };

  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, "");

  return (
    <div className="space-y-6">
      <form onSubmit={create} className="space-y-3">
        <div role="radiogroup" aria-label="Mode foto" className="grid grid-cols-2 gap-2">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={mode === m.value}
              onClick={() => setMode(m.value)}
              className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                mode === m.value ? "border-foreground bg-foreground text-background" : "border-line hover:border-muted"
              }`}
            >
              <span className="block text-sm font-semibold">{m.title}</span>
              <span className={`block text-xs ${mode === m.value ? "opacity-75" : "text-muted"}`}>{m.body}</span>
            </button>
          ))}
        </div>
        <label className="block">
          <span className="label">{mode === "local" ? "Nama di strip" : "Nama kamu"}</span>
          <input
            className="input mt-1.5"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            placeholder={mode === "local" ? "mis. Ana & Budi" : "mis. Ana"}
            autoComplete="nickname"
          />
        </label>
        <button className="btn-primary w-full" disabled={!name.trim() || busy}>
          {busy ? "Menyiapkan…" : mode === "local" ? "Mulai foto" : "Buat room"}
        </button>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </form>

      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" /> diundang teman? masukkan kode <span className="h-px flex-1 bg-line" />
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (CODE_RE.test(normalized)) router.push(`/r/${normalized}`);
        }}
      >
        <input
          className="input flex-1 font-mono uppercase tracking-[0.3em]"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={6}
          placeholder="KODE"
          aria-label="Kode room"
          autoCapitalize="characters"
        />
        <button className="btn" disabled={!CODE_RE.test(normalized)}>
          Gabung
        </button>
      </form>
    </div>
  );
}
