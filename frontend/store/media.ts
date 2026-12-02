import { cameraErrorMessage, openCamera } from "@/lib/camera";
import { set, useRoom } from "./room";

let opening: Promise<void> | null = null;

/** Opens (or re-opens) the local camera and publishes it to the store. */
export function startCamera(opts: { audio?: boolean } = {}): Promise<void> {
  if (opening) return opening;
  opening = (async () => {
    try {
      useRoom.getState().localStream?.getTracks().forEach((t) => t.stop());
      const stream = await openCamera(opts.audio ?? true);
      for (const track of stream.getVideoTracks()) {
        // Safari iOS stops the camera when the tab goes to the background.
        track.addEventListener("ended", () => {
          if (useRoom.getState().localStream === stream) set({ cameraLost: true });
        });
      }
      set({ localStream: stream, cameraError: null, cameraLost: false });
    } catch (e) {
      set({ cameraError: cameraErrorMessage(e) });
    } finally {
      opening = null;
    }
  })();
  return opening;
}

export function stopCamera() {
  useRoom.getState().localStream?.getTracks().forEach((t) => t.stop());
  set({ localStream: null });
}

/** Mutes/unmutes the microphone track. */
export function setMicEnabled(on: boolean) {
  useRoom
    .getState()
    .localStream?.getAudioTracks()
    .forEach((t) => (t.enabled = on));
}
