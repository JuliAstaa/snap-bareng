import { HomeForm } from "@/components/HomeForm";
import { Logo } from "@/components/room/ui";

const steps = [
  ["Buat room", "Dapat link dan QR, kirim ke teman lewat WA."],
  ["Atur di lobby", "Ngobrol lewat video, pilih layout, frame, dan caption."],
  ["Jepret serentak", "Countdown jalan bareng, foto diambil dari kamera masing-masing."],
  ["Satu strip berdua", "Pilih jepretan terbaik, download hasil yang sama."],
];

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 sm:px-6">
      <header className="py-4">
        <Logo />
      </header>
      <main className="grid flex-1 items-center gap-12 py-10 md:grid-cols-[1.1fr_1fr]">
        <section>
          <p className="label">Photobooth online</p>
          <h1 className="mt-3 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
            Foto bareng,
            <br />
            walau beda tempat.
          </h1>
          <p className="mt-4 max-w-md text-muted">
            Jarak jauh: dua orang, satu room, countdown serentak, satu photostrip berdua dari kamera masing-masing.
            Jarak dekat: rame-rame di depan satu HP atau laptop, langsung jepret.
          </p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2">
            {steps.map(([title, body], i) => (
              <li key={title} className="flex gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-xs font-semibold text-background">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="text-sm text-muted">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section className="card p-6 shadow-[0_20px_50px_-30px_rgba(0,0,0,0.4)]">
          <HomeForm />
          <p className="mt-6 text-xs text-muted">
            Tanpa akun. Foto mentah dihapus maksimal 2 jam setelah room tidak dipakai, hasil akhir disimpan 7 hari.
          </p>
        </section>
      </main>
    </div>
  );
}
