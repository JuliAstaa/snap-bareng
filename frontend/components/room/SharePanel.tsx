"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useClientValue, useOrigin } from "@/lib/client";
import { toast } from "@/store/room";

export function SharePanel({ code }: { code: string }) {
  const origin = useOrigin();
  const url = origin ? `${origin}/r/${code}` : "";
  const canShare = useClientValue(() => typeof navigator.share === "function", false);
  const [qr, setQr] = useState("");

  useEffect(() => {
    if (!url) return;
    QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: "#1d1b19", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(""));
  }, [url]);

  const message = `Yuk foto bareng di snap.bareng! Buka link ini: ${url}`;

  return (
    <div className="card p-4">
      <p className="label">Undang teman</p>
      <div className="mt-3 flex gap-4">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={`QR code untuk ${url}`} className="size-28 shrink-0 rounded-lg border border-line bg-white p-1" />
        ) : (
          <div className="size-28 shrink-0 rounded-lg bg-line" />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="truncate rounded-lg bg-background px-3 py-2 font-mono text-xs">{url || "…"}</div>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn py-2"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  toast("Link disalin");
                } catch {
                  toast("Tidak bisa menyalin, salin manual ya");
                }
              }}
            >
              Salin
            </button>
            <a
              className="btn py-2"
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Kirim ke WA
            </a>
            {canShare && (
              <button
                className="btn py-2"
                onClick={() =>
                  navigator.share({ title: "snap.bareng", text: "Yuk foto bareng!", url }).catch(() => {})
                }
              >
                Bagikan
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
