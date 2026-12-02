// Mirrors backend/internal/room/state.go.

export type Phase = "lobby" | "session" | "review" | "edit" | "result";
export type Role = "host" | "guest";
/** remote: two people, two devices. local: everyone in front of one device. */
export type Mode = "remote" | "local";
export type Layout = "strip3" | "strip4" | "grid";
export type Frame = "classic" | "noir" | "blush" | "mint" | "film";
export type Filter = "none" | "bw" | "warm" | "cool" | "vintage";

export interface Settings {
  layout: Layout;
  frame: Frame;
  caption: string;
  countdown: 3 | 5 | 10;
  filter: Filter;
  slots: number[];
}

export interface Peer {
  role: Role;
  name: string;
  ready: boolean;
  connected: boolean;
}

export interface Photo {
  url: string;
  uploadedAt: string;
}

export interface Shot {
  index: number;
  round: number;
  at: number;
  host: Photo | null;
  guest: Photo | null;
  failed: boolean;
}

export interface ScheduleItem {
  index: number;
  at: number;
}

export interface Schedule {
  round: number;
  shots: ScheduleItem[];
}

export interface RoomState {
  code: string;
  mode: Mode;
  phase: Phase;
  round: number;
  settings: Settings;
  peers: Peer[];
  shots: Shot[];
  schedule: Schedule | null;
  retakeIndex: number;
  resultId?: string;
  resultUrl?: string;
}

export type ServerMsg =
  | { type: "welcome"; you: Role; role: Role; token: string; state: RoomState }
  | { type: "state"; state: RoomState }
  | { type: "schedule"; round: number; shots: ScheduleItem[] }
  | { type: "photo_uploaded"; who: Role; index: number; round: number; url: string }
  | { type: "pong"; t0: number; ts: number }
  | { type: "signal"; from: Role; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }
  | { type: "peer_left"; who: Role }
  | { type: "error"; code: string; message: string };

export const LAYOUT_SLOTS: Record<Layout, number> = { strip3: 3, strip4: 4, grid: 4 };

export const LAYOUT_LABEL: Record<Layout, string> = {
  strip3: "Strip 3",
  strip4: "Strip 4",
  grid: "Grid 2×2",
};

export const FRAME_LABEL: Record<Frame, string> = {
  classic: "Klasik",
  noir: "Noir",
  blush: "Blush",
  mint: "Mint",
  film: "Film",
};

export const FILTER_LABEL: Record<Filter, string> = {
  none: "Asli",
  bw: "Hitam putih",
  warm: "Hangat",
  cool: "Sejuk",
  vintage: "Vintage",
};
