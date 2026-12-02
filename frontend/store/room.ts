import { create } from "zustand";
import type { LinkState } from "@/lib/rtc";
import type { Peer, Role, RoomState, Schedule } from "@/lib/types";
import type { SocketStatus } from "@/lib/ws";

export type UploadStatus = "capturing" | "uploading" | "done" | "failed";

interface RoomStore {
  code: string;
  status: SocketStatus | "idle";
  error: { code: string; message: string } | null;
  toast: string | null;

  role: Role | null;
  token: string | null;
  state: RoomState | null;
  /** Latest schedule; arrives as its own message before the state snapshot. */
  schedule: Schedule | null;

  clock: { offset: number; rtt: number } | null;

  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  cameraError: string | null;
  cameraLost: boolean;
  link: LinkState;

  /** Local upload progress keyed by `${round}:${index}`. */
  uploads: Record<string, UploadStatus>;

  /** Sends a message on the room socket (set by RoomClient). */
  send: (msg: object) => void;
}

export const useRoom = create<RoomStore>(() => ({
  code: "",
  status: "idle",
  error: null,
  toast: null,
  role: null,
  token: null,
  state: null,
  schedule: null,
  clock: null,
  localStream: null,
  remoteStream: null,
  cameraError: null,
  cameraLost: false,
  link: "idle",
  uploads: {},
  send: () => {},
}));

export const set = useRoom.setState;

export function useMe(): Peer | undefined {
  return useRoom((s) => s.state?.peers.find((p) => p.role === s.role));
}

export function useFriend(): Peer | undefined {
  return useRoom((s) => s.state?.peers.find((p) => p.role !== s.role));
}

export function useIsLocal() {
  return useRoom((s) => s.state?.mode === "local");
}

export function useIsHost() {
  return useRoom((s) => s.role === "host");
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function toast(msg: string) {
  set({ toast: msg });
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => set({ toast: null }), 3500);
}
