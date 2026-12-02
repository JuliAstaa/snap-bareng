"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useClientValue } from "@/lib/client";
import { syncClock } from "@/lib/clock";
import { API, forgetIdentity, loadIdentity, saveIdentity, saveName, type SavedIdentity } from "@/lib/config";
import { PeerLink } from "@/lib/rtc";
import { RoomSocket } from "@/lib/ws";
import { startCamera, stopCamera } from "@/store/media";
import { set, toast, useRoom } from "@/store/room";
import { JoinForm } from "./JoinForm";
import { LobbyView } from "./LobbyView";
import { ResultView } from "./ResultView";
import { ReviewGrid } from "./ReviewGrid";
import { SessionView } from "./SessionView";
import { StripEditor } from "./StripEditor";
import { Shell, Spinner } from "./ui";

type Stage =
  | { kind: "checking" }
  | { kind: "join"; host: string }
  | { kind: "room"; identity: SavedIdentity }
  | { kind: "missing" }
  | { kind: "full" };

export default function RoomClient({ code }: { code: string }) {
  // A saved token means we were here before: rejoin straight away (FR-04).
  const hasIdentity = useClientValue<boolean | undefined>(() => loadIdentity(code) !== null, undefined);
  const saved = useMemo(() => (hasIdentity ? loadIdentity(code) : null), [hasIdentity, code]);
  const [explicit, setStage] = useState<Stage | null>(null);
  const stage: Stage = explicit ?? (saved ? { kind: "room", identity: saved } : { kind: "checking" });

  useEffect(() => {
    if (hasIdentity !== false) return;
    let cancelled = false;
    fetch(`${API}/rooms/${code}`)
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) return setStage({ kind: "missing" });
        const info = (await res.json()) as { full: boolean; host: string };
        setStage(info.full ? { kind: "full" } : { kind: "join", host: info.host });
      })
      .catch(() => !cancelled && setStage({ kind: "missing" }));
    return () => {
      cancelled = true;
    };
  }, [code, hasIdentity]);

  switch (stage.kind) {
    case "checking":
      return (
        <Shell>
          <Spinner label="Membuka room…" />
        </Shell>
      );
    case "missing":
      return <Gone title="Room tidak ditemukan" body="Link mungkin salah ketik, atau room sudah kedaluwarsa (2 jam tanpa aktivitas)." />;
    case "full":
      return <Gone title="Room sudah penuh" body="Satu room hanya untuk 2 orang. Minta temanmu membuat room baru." />;
    case "join":
      return (
        <JoinForm
          code={code}
          host={stage.host}
          onJoin={(name) => {
            saveName(name);
            setStage({ kind: "room", identity: { name, token: "" } });
          }}
        />
      );
    case "room":
      return (
        <Connected
          code={code}
          identity={stage.identity}
          onFatal={(kind) => {
            forgetIdentity(code);
            setStage({ kind });
          }}
        />
      );
  }
}

function Gone({ title, body }: { title: string; body: string }) {
  return (
    <Shell>
      <div className="mx-auto max-w-sm py-16 text-center">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted">{body}</p>
        <Link href="/" className="btn-primary mt-6 inline-flex">
          Buat room baru
        </Link>
      </div>
    </Shell>
  );
}

function Connected({
  code,
  identity,
  onFatal,
}: {
  code: string;
  identity: SavedIdentity;
  onFatal: (kind: "missing" | "full") => void;
}) {
  const phase = useRoom((s) => s.state?.phase);
  const role = useRoom((s) => s.role);
  const local = useRoom((s) => s.state?.mode === "local");
  const status = useRoom((s) => s.status);
  const sockRef = useRef<RoomSocket | null>(null);
  const onFatalRef = useRef(onFatal);
  useEffect(() => {
    onFatalRef.current = onFatal;
  });

  // Socket lifecycle.
  useEffect(() => {
    const idRef = { current: identity };
    set({
      code,
      status: "connecting",
      error: null,
      role: null,
      token: null,
      state: null,
      schedule: null,
      uploads: {},
      remoteStream: null,
    });
    const sock = new RoomSocket(
      code,
      () => ({ name: idRef.current.name, ...(idRef.current.token ? { token: idRef.current.token } : {}) }),
      (status) => set({ status }),
    );
    sockRef.current = sock;
    set({ send: (m) => sock.send(m) });

    const resync = () => syncClock(sock).then((c) => set({ clock: c }));

    const unsub = sock.subscribe((m) => {
      switch (m.type) {
        case "welcome":
          idRef.current = { ...idRef.current, token: m.token };
          saveIdentity(code, idRef.current);
          set({ role: m.you, token: m.token, state: m.state, schedule: m.state.schedule, error: null });
          void resync();
          break;
        case "state": {
          const prev = useRoom.getState().state;
          set({ state: m.state, schedule: m.state.schedule });
          // Re-measure the clock at the start of every session (devices drift).
          if (prev?.phase !== "lobby" && m.state.phase === "lobby") void resync();
          break;
        }
        case "schedule":
          set({ schedule: { round: m.round, shots: m.shots } });
          break;
        case "peer_left": {
          const p = useRoom.getState().state?.peers.find((x) => x.role === m.who);
          toast(`${p?.name ?? "Teman"} terputus`);
          break;
        }
        case "error":
          if (m.code === "room_full") onFatalRef.current("full");
          else if (m.code === "room_not_found") onFatalRef.current("missing");
          else toast(m.message);
          break;
      }
    });
    sock.connect();

    const onVisible = () => {
      if (document.visibilityState === "visible") sock.poke();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      unsub();
      sock.close();
      sockRef.current = null;
      set({ send: () => {} });
    };
  }, [code, identity]);

  // Camera: open once we are in the room. One-device rooms need no mic.
  useEffect(() => {
    if (!role) return;
    void startCamera({ audio: !local });
  }, [role, local]);
  useEffect(() => () => stopCamera(), []);

  // Live video link.
  const bothConnected = useRoom((s) => (s.state?.peers.filter((p) => p.connected).length ?? 0) === 2);
  const localStream = useRoom((s) => s.localStream);
  const linkRef = useRef<PeerLink | null>(null);
  useEffect(() => {
    const sock = sockRef.current;
    if (!role || !sock || local) return;
    const link = new PeerLink(
      sock,
      role,
      (remoteStream) => set({ remoteStream }),
      (link) => set({ link }),
    );
    linkRef.current = link;
    return () => {
      link.close();
      linkRef.current = null;
    };
  }, [role, local]);
  useEffect(() => {
    linkRef.current?.setLocalStream(localStream);
  }, [localStream, role]);
  useEffect(() => {
    if (bothConnected) void linkRef.current?.ensure().catch((e) => console.warn("rtc", e));
  }, [bothConnected, role]);

  // Expose clock resync for the ready button.
  useEffect(() => {
    set({
      send: (m: object) => {
        const sock = sockRef.current;
        if (!sock) return;
        sock.send(m);
        if ((m as { type: string; ready?: boolean }).type === "ready" && (m as { ready?: boolean }).ready) {
          void syncClock(sock).then((c) => set({ clock: c }));
        }
      },
    });
  }, [role]);

  if (!phase) {
    return (
      <Shell>
        <Spinner label={status === "reconnecting" ? "Menyambung ulang…" : "Masuk ke room…"} />
      </Shell>
    );
  }

  return (
    <Shell code={code}>
      {phase === "lobby" && <LobbyView />}
      {phase === "session" && <SessionView />}
      {phase === "review" && <ReviewGrid />}
      {phase === "edit" && <StripEditor />}
      {phase === "result" && <ResultView />}
    </Shell>
  );
}
