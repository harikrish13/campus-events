"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { EventArea } from "@/schemas/event";
import type { LatLng } from "./pin-map";

// Leaflet touches `window`, so the map renders in the browser only.
const PinMap = dynamic(() => import("./pin-map"), {
  ssr: false,
  loading: () => <div className="h-72 w-full animate-pulse rounded-lg border bg-muted" aria-hidden />,
});

/**
 * Map pin picker (ui-design §4.4). Click the map, or — keyboard accessible (NFR-07) —
 * pan with the arrow keys and press "Place pin at map centre". If the map tiles fail to
 * load, the button still places the pin at the campus centre (NFR-12). The chosen
 * coordinates are submitted as hidden fields; the database re-checks the event area.
 */
export function PinPicker({
  area,
  center,
  initial,
  errorId,
  invalid,
}: {
  area: EventArea;
  center: LatLng;
  initial: LatLng | null;
  errorId?: string;
  invalid?: boolean;
}) {
  const [pin, setPin] = useState<LatLng | null>(initial);
  const [mapCenter, setMapCenter] = useState<LatLng>(initial ?? center);

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={["pin-hint", errorId].filter(Boolean).join(" ")}
      aria-invalid={invalid || undefined}>
      <legend className="mb-2 text-sm font-medium">Location</legend>
      <p id="pin-hint" className="text-sm text-muted-foreground">
        Click the map, or move it with the arrow keys and place the pin at the centre. Pins must be on or near campus.
      </p>
      <PinMap area={area} center={center} pin={pin} onPick={setPin} onCenter={setMapCenter} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" className="h-11 px-4 text-base" onClick={() => setPin(mapCenter)}>
          Place pin at map centre
        </Button>
        {pin && (
          <Button type="button" variant="ghost" className="h-11 px-4 text-base" onClick={() => setPin(null)}>
            Remove pin
          </Button>
        )}
      </div>
      <p role="status" aria-live="polite" className="text-sm">
        {pin ? `Pin placed at ${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}.` : "No pin yet."}
      </p>
      <input type="hidden" name="lat" value={pin ? String(pin.lat) : ""} />
      <input type="hidden" name="lng" value={pin ? String(pin.lng) : ""} />
    </fieldset>
  );
}
