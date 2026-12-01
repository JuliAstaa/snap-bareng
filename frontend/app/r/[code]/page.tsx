import { Suspense } from "react";
import RoomClient from "@/components/room/RoomClient";
import { Shell, Spinner } from "@/components/room/ui";

export const metadata = {
  title: "Room · snap.bareng",
};

export default function RoomPage({ params }: PageProps<"/r/[code]">) {
  return (
    <Suspense
      fallback={
        <Shell>
          <Spinner label="Membuka room…" />
        </Shell>
      }
    >
      {params.then(({ code }) => (
        <RoomClient code={code.toUpperCase()} />
      ))}
    </Suspense>
  );
}
