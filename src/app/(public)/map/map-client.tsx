"use client";
import dynamic from "next/dynamic";
import { useState, type ComponentProps } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { createRealtimeClient } from "@neon/realtime/client";
import { RealtimeProvider } from "@neon/realtime-react";
import { Skeleton } from "@/components/ui/skeleton";
import type MapView from "./map-view";

// Leaflet reads `window` on import, so the map renders only in the browser.
const LazyMap = dynamic(() => import("./map-view"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

type Props = ComponentProps<typeof MapView> & { realtimeUrl: string };

export function MapClient({ realtimeUrl, ...props }: Props) {
  const [client] = useState(() => createRealtimeClient({ url: realtimeUrl }));
  return (
    <div className="relative h-[calc(100dvh-7rem)] w-full md:h-[calc(100dvh-4rem)]">
      <ErrorBoundary fallback={<p role="alert" className="p-6">The map could not load. Please refresh the page.</p>}>
        <RealtimeProvider client={client}>
          <LazyMap {...props} />
        </RealtimeProvider>
      </ErrorBoundary>
    </div>
  );
}
