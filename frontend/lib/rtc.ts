import { API } from "./config";
import type { Role, ServerMsg } from "./types";
import type { RoomSocket } from "./ws";

let iceCache: { servers: RTCIceServer[]; until: number } | null = null;

async function iceServers(): Promise<RTCIceServer[]> {
  if (iceCache && Date.now() < iceCache.until) return iceCache.servers;
  try {
    const res = await fetch(`${API}/ice`);
    const body = (await res.json()) as { iceServers: RTCIceServer[]; ttl: number };
    iceCache = { servers: body.iceServers ?? [], until: Date.now() + (body.ttl * 1000) / 2 };
    return iceCache.servers;
  } catch {
    return [{ urls: "stun:stun.l.google.com:19302" }];
  }
}

export type LinkState = "idle" | "connecting" | "connected" | "failed";

/**
 * One RTCPeerConnection to the other person, using the "perfect negotiation" pattern
 * (guest is polite) with signaling relayed over the room WebSocket. Video is a bonus:
 * the photo session works without it.
 */
export class PeerLink {
  private pc: RTCPeerConnection | null = null;
  private makingOffer = false;
  private ignoreOffer = false;
  private unsub: () => void;
  private local: MediaStream | null = null;
  private building: Promise<RTCPeerConnection> | null = null;

  constructor(
    private sock: RoomSocket,
    private role: Role,
    private onRemote: (s: MediaStream | null) => void,
    private onState: (s: LinkState) => void,
  ) {
    this.unsub = sock.subscribe((m) => this.onMessage(m));
  }

  private get polite() {
    return this.role === "guest";
  }

  setLocalStream(s: MediaStream | null) {
    this.local = s;
    const pc = this.pc;
    if (!pc || !s) return;
    // Camera re-opened (or opened late): swap tracks in place where possible.
    for (const track of s.getTracks()) {
      const tr = pc.getTransceivers().find((t) => t.receiver.track.kind === track.kind);
      if (!tr) {
        pc.addTrack(track, s);
        continue;
      }
      if (tr.sender.track?.id === track.id) continue;
      void tr.sender.replaceTrack(track);
      tr.sender.setStreams?.(s);
      if (tr.direction === "recvonly") tr.direction = "sendrecv";
    }
  }

  /** Called when both peers are present. Safe to call repeatedly. */
  async ensure(): Promise<RTCPeerConnection> {
    if (this.pc) return this.pc;
    if (this.building) return this.building;
    this.building = (async () => {
      const pc = new RTCPeerConnection({ iceServers: await iceServers() });
      this.pc = pc;
      this.onState("connecting");
      const remote = new MediaStream();
      pc.ontrack = (e) => {
        remote.addTrack(e.track);
        e.track.onunmute = () => this.onRemote(remote);
        this.onRemote(remote);
      };
      pc.onicecandidate = (e) => {
        if (e.candidate) this.sock.send({ type: "signal", candidate: e.candidate.toJSON() });
      };
      pc.onnegotiationneeded = async () => {
        try {
          this.makingOffer = true;
          await pc.setLocalDescription();
          this.sock.send({ type: "signal", sdp: pc.localDescription });
        } catch (err) {
          console.warn("negotiation", err);
        } finally {
          this.makingOffer = false;
        }
      };
      pc.onconnectionstatechange = () => {
        const s = pc.connectionState;
        if (s === "connected") this.onState("connected");
        else if (s === "failed") {
          this.onState("failed");
          pc.restartIce();
        } else if (s === "connecting" || s === "new") this.onState("connecting");
      };
      if (this.local) {
        for (const t of this.local.getTracks()) pc.addTrack(t, this.local);
      } else {
        pc.addTransceiver("video", { direction: "recvonly" });
        pc.addTransceiver("audio", { direction: "recvonly" });
      }
      return pc;
    })();
    try {
      return await this.building;
    } finally {
      this.building = null;
    }
  }

  private async onMessage(m: ServerMsg) {
    if (m.type === "peer_left") {
      this.reset();
      return;
    }
    if (m.type !== "signal") return;
    const pc = await this.ensure();
    try {
      if (m.sdp) {
        const collision = m.sdp.type === "offer" && (this.makingOffer || pc.signalingState !== "stable");
        this.ignoreOffer = !this.polite && collision;
        if (this.ignoreOffer) return;
        await pc.setRemoteDescription(m.sdp);
        if (m.sdp.type === "offer") {
          await pc.setLocalDescription();
          this.sock.send({ type: "signal", sdp: pc.localDescription });
        }
      } else if (m.candidate) {
        try {
          await pc.addIceCandidate(m.candidate);
        } catch (err) {
          if (!this.ignoreOffer) console.warn("ice candidate", err);
        }
      }
    } catch (err) {
      console.warn("signal", err);
    }
  }

  /** Drops the connection (peer left); a new one is built on the next ensure(). */
  reset() {
    this.pc?.close();
    this.pc = null;
    this.makingOffer = false;
    this.ignoreOffer = false;
    this.onRemote(null);
    this.onState("idle");
  }

  close() {
    this.unsub();
    this.reset();
  }
}
