import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo, Spinner } from "@/components/room/ui";

export const metadata: Metadata = {
  title: "Hasil foto · snap.bareng",
  robots: { index: false },
};

interface ResultMeta {
  id: string;
  url: string;
  expiresAt: number;
}

const backend = process.env.BACKEND_URL ?? "http://localhost:8080";

async function getResult(id: string): Promise<ResultMeta | null> {
  if (!/^[a-z0-9]{12}$/.test(id)) return null;
  try {
    const res = await fetch(`${backend}/api/results/${id}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as ResultMeta;
  } catch {
    return null;
  }
}

export default function ResultPage({ params }: PageProps<"/h/[id]">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 sm:px-6">
      <header className="py-4">
        <Logo />
      </header>
      <main className="flex-1 py-6">
        <Suspense fallback={<Spinner label="Memuat hasil…" />}>
          {params.then(({ id }) => (
            <Result id={id} />
          ))}
        </Suspense>
      </main>
    </div>
  );
}

async function Result({ id }: { id: string }) {
  const r = await getResult(id);
  if (!r) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-2xl font-semibold">Hasil tidak ditemukan</h1>
        <p className="mt-2 text-sm text-muted">Link hasil hanya berlaku 7 hari.</p>
        <Link href="/" className="btn-primary mt-6 inline-flex">
          Foto bareng lagi
        </Link>
      </div>
    );
  }
  const expires = new Date(r.expiresAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const download = r.url + (r.url.includes("?") ? "&" : "?") + "download=1";
  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,320px)_1fr] md:items-start">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={r.url}
        alt="Photostrip snap.bareng"
        className="mx-auto w-full max-w-[320px] rounded-lg shadow-[0_10px_30px_-12px_rgba(0,0,0,0.35)]"
      />
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Photostrip snap.bareng</h1>
        <p className="text-sm text-muted">Berlaku sampai {expires}. Simpan sebelum link ini kedaluwarsa.</p>
        <a className="btn-primary w-full" href={download} download>
          Download PNG
        </a>
        <Link href="/" className="btn w-full">
          Foto bareng juga
        </Link>
      </div>
    </div>
  );
}
