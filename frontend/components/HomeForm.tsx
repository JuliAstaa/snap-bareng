"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useClientValue } from "@/lib/client";
import { API, loadName, saveIdentity, saveName } from "@/lib/config";

const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

export function HomeForm() {
  const router = useRouter();
  const savedName = useClientValue(loadName, "");
  const [typed, setName] = useState<string | null>(null);
  const name = typed ?? savedName;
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
        body: JSON.stringify({ name: n }),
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
        <label className="block">
          <span className="label">Nama kamu</span>
          <input
            className="input mt-1.5"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            placeholder="mis. Ana"
            autoComplete="nickname"
          />
        </label>
        <button className="btn-primary w-full" disabled={!name.trim() || busy}>
          {busy ? "Membuat room…" : "Buat room"}
        </button>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </form>

      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" /> atau punya kode? <span className="h-px flex-1 bg-line" />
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
