"use client";

import { useState } from "react";
import { setMicEnabled } from "@/store/media";
import { useFriend, useIsLocal, useMe, useRoom } from "@/store/room";
import { VideoTile } from "./ui";

export function VideoTiles() {
  const local = useRoom((s) => s.localStream);
  const remote = useRoom((s) => s.remoteStream);
  const link = useRoom((s) => s.link);
  const me = useMe();
  const friend = useFriend();
  const [mic, setMic] = useState(true);
  const oneDevice = useIsLocal();

  if (oneDevice) {
    return <VideoTile stream={local} muted mirror className="aspect-[3/4] w-full sm:aspect-video" />;
  }

  const friendLabel = friend ? friend.name : "teman";
  return (
    <div className="grid grid-cols-2 gap-3">
      <VideoTile stream={local} muted mirror label={`${me?.name ?? "Kamu"} (kamu)`} className="aspect-[3/4] sm:aspect-video">
        <button
          className="absolute right-2 top-2 rounded-full bg-black/55 px-2.5 py-1 text-xs text-white"
          onClick={() => {
            setMicEnabled(!mic);
            setMic(!mic);
          }}
          aria-pressed={!mic}
        >
          {mic ? "Mic on" : "Mic off"}
        </button>
      </VideoTile>
      <VideoTile stream={friend?.connected ? remote : null} label={friendLabel} className="aspect-[3/4] sm:aspect-video">
        {friend?.connected && !remote && (
          <span className="absolute right-2 top-2 rounded-full bg-black/55 px-2.5 py-1 text-xs text-white">
            {link === "failed" ? "Video gagal, foto tetap jalan" : "Menyambung video…"}
          </span>
        )}
      </VideoTile>
    </div>
  );
}
