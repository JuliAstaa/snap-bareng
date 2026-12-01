import { wsURL } from "./config";
import type { ServerMsg } from "./types";

export type SocketStatus = "connecting" | "open" | "reconnecting" | "closed";

type Listener = (m: ServerMsg) => void;

// Errors after which reconnecting makes no sense.
const FATAL = new Set(["room_full", "room_not_found", "bad_message"]);

/**
 * WebSocket to one room with automatic reconnect. Every (re)connect starts with a
 * `join` built from getJoin(), so a dropped connection rejoins with the same token.
 * Messages sent while disconnected are queued and flushed after the next welcome.
 */
export class RoomSocket {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private queue: string[] = [];
  private joined = false;
  private stopped = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private code: string,
    private getJoin: () => { name: string; token?: string },
    private onStatus: (s: SocketStatus) => void,
  ) {}

  connect() {
    if (this.stopped) return;
    this.onStatus(this.attempt === 0 ? "connecting" : "reconnecting");
    const ws = new WebSocket(wsURL(`/ws/rooms/${this.code}`));
    this.ws = ws;
    this.joined = false;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join", ...this.getJoin() }));
    };
    ws.onmessage = (ev) => {
      let m: ServerMsg;
      try {
        m = JSON.parse(ev.data as string);
      } catch {
        return;
      }
      if (m.type === "welcome") {
        this.joined = true;
        this.attempt = 0;
        this.onStatus("open");
        const q = this.queue;
        this.queue = [];
        q.forEach((s) => ws.send(s));
      }
      if (m.type === "error" && FATAL.has(m.code)) {
        this.stopped = true;
      }
      this.listeners.forEach((l) => l(m));
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.joined = false;
      if (this.stopped) {
        this.onStatus("closed");
        return;
      }
      this.onStatus("reconnecting");
      const delay = Math.min(8000, 400 * 2 ** this.attempt) + Math.random() * 300;
      this.attempt++;
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
  }

  /** Reconnect now (e.g. after the tab becomes visible again). */
  poke() {
    if (this.stopped || this.ws) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.connect();
  }

  get isOpen() {
    return this.joined && this.ws?.readyState === WebSocket.OPEN;
  }

  send(msg: object) {
    const s = JSON.stringify(msg);
    if (this.isOpen) this.ws!.send(s);
    else if ((msg as { type?: string }).type !== "ping" && (msg as { type?: string }).type !== "signal") {
      this.queue.push(s);
    }
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  }

  close() {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.ws?.close();
    this.ws = null;
  }
}
