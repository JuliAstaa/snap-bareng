// REST calls are always same-origin (/api), proxied by Nginx in prod and by Next in dev.
export const API = "/api";

export function wsURL(path: string): string {
  const env = process.env.NEXT_PUBLIC_WS_URL;
  if (env) {
    const u = new URL(env);
    // Dev convenience: open the dev site from another device on the LAN.
    if (u.hostname === "localhost" && location.hostname !== "localhost") {
      u.hostname = location.hostname;
    }
    return u.origin.replace(/^http/, "ws") + path;
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}${path}`;
}

const tokenKey = (code: string) => `snapbareng:${code}`;

export interface SavedIdentity {
  token: string;
  name: string;
}

export function loadIdentity(code: string): SavedIdentity | null {
  try {
    const raw = localStorage.getItem(tokenKey(code));
    return raw ? (JSON.parse(raw) as SavedIdentity) : null;
  } catch {
    return null;
  }
}

export function saveIdentity(code: string, id: SavedIdentity) {
  try {
    localStorage.setItem(tokenKey(code), JSON.stringify(id));
  } catch {
    // private mode: rejoin just won't work
  }
}

export function forgetIdentity(code: string) {
  try {
    localStorage.removeItem(tokenKey(code));
  } catch {}
}

export function loadName(): string {
  try {
    return localStorage.getItem("snapbareng:name") ?? "";
  } catch {
    return "";
  }
}

export function saveName(name: string) {
  try {
    localStorage.setItem("snapbareng:name", name);
  } catch {}
}
