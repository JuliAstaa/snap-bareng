import type { RoomSocket } from "./ws";

let offset = 0;

/** Server time in epoch ms, corrected with the last measured offset. */
export function serverNow() {
  return Date.now() + offset;
}

export function clockOffset() {
  return offset;
}

/**
 * NTP-style sync: send `samples` pings, keep the sample with the smallest round trip,
 * and assume the server stamped `ts` halfway through it.
 */
export async function syncClock(sock: RoomSocket, samples = 5): Promise<{ offset: number; rtt: number }> {
  let best: { offset: number; rtt: number } | null = null;
  for (let i = 0; i < samples; i++) {
    const r = await pingOnce(sock);
    if (r && (!best || r.rtt < best.rtt)) best = r;
    await new Promise((res) => setTimeout(res, 60));
  }
  if (best) offset = best.offset;
  return best ?? { offset, rtt: -1 };
}

function pingOnce(sock: RoomSocket): Promise<{ offset: number; rtt: number } | null> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p0 = performance.now();
    const timer = setTimeout(() => {
      unsub();
      resolve(null);
    }, 2000);
    const unsub = sock.subscribe((m) => {
      if (m.type !== "pong" || m.t0 !== t0) return;
      clearTimeout(timer);
      unsub();
      const rtt = performance.now() - p0;
      resolve({ offset: m.ts - (t0 + rtt / 2), rtt });
    });
    sock.send({ type: "ping", t0 });
  });
}
