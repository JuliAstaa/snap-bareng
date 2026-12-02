"use client";

import { useFriend, useIsLocal, useRoom } from "@/store/room";
import { ReadyBar, StartBar } from "./ReadyBar";
import { SettingsPanel } from "./SettingsPanel";
import { SharePanel } from "./SharePanel";
import { StripCanvas, useStripInput } from "./StripCanvas";
import { VideoTiles } from "./VideoTiles";

export function LobbyView() {
  const code = useRoom((s) => s.code);
  const friend = useFriend();
  const input = useStripInput();
  const local = useIsLocal();

  if (local) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div className="space-y-4">
            <VideoTiles />
            <SettingsPanel />
          </div>
          <aside className="mx-auto w-full max-w-[260px] lg:sticky lg:top-4 lg:self-start">
            <p className="label mb-2 text-center">Preview</p>
            {input && <StripCanvas input={input} />}
          </aside>
        </div>
        <StartBar />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          <VideoTiles />
          {!friend && <SharePanel code={code} />}
          <SettingsPanel />
          {friend && (
            <details className="card p-4 text-sm">
              <summary className="cursor-pointer text-muted">Undang ulang / link room</summary>
              <div className="mt-3">
                <SharePanel code={code} />
              </div>
            </details>
          )}
        </div>
        <aside className="mx-auto w-full max-w-[260px] lg:sticky lg:top-4 lg:self-start">
          <p className="label mb-2 text-center">Preview</p>
          {input && <StripCanvas input={input} />}
        </aside>
      </div>
      <ReadyBar />
    </div>
  );
}
