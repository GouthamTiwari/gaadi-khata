"use client";

// The map itself: Leaflet with OpenStreetMap tiles (no key needed). Loaded only
// on the Map section. One marker per truck and the route driven so far.

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";

export interface MapTruck {
  id: number;
  label: string;
  lat: number;
  lng: number;
  trail: [number, number][];
}

interface FleetMapProps {
  trucks: MapTruck[];
  selected: number | null;
  onSelect: (id: number) => void;
  label: string;
}

/** Marker with the truck's name. Built as DOM nodes, so a name can never inject markup. */
function markerIcon(label: string, active: boolean): L.DivIcon {
  const pill = document.createElement("span");
  pill.className = [
    "absolute bottom-0 left-0 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border-2 px-2.5 py-1 text-[13px] font-semibold shadow-gk-soft",
    active ? "gk-marker-active border-white bg-gk-in text-white" : "border-gk-in bg-gk-ink text-gk-text",
  ].join(" ");
  pill.textContent = label;
  return L.divIcon({ html: pill, className: "", iconSize: [0, 0] });
}

export default function FleetMap({ trucks, selected, onSelect, label }: FleetMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef("");
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: false, fadeAnimation: false }).setView([20.5, 79], 5);
    m.attributionControl.setPrefix(false);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(box.current);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
      fitted.current = "";
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    for (const t of trucks) {
      const active = t.id === selected;
      // The route in the look's own colours (classic: #8cc8e8 / #3987b5).
      const css = getComputedStyle(document.documentElement);
      const color = css.getPropertyValue(active ? "--gk-sky" : "--gk-in").trim() || (active ? "#8cc8e8" : "#3987b5");
      L.polyline(t.trail, { color, weight: active ? 4 : 3, opacity: active ? 0.95 : 0.6 }).addTo(g);
      L.marker([t.lat, t.lng], { icon: markerIcon(t.label, active), title: t.label, alt: t.label, zIndexOffset: active ? 1000 : 0 })
        .on("click", () => select.current(t.id))
        .addTo(g);
    }
    // Move the view only when the choice or the set of trucks changes, never under the owner's finger.
    const view = `${selected}|${trucks.map((t) => t.id).join()}`;
    if (view === fitted.current || trucks.length === 0) return;
    fitted.current = view;
    const chosen = trucks.find((t) => t.id === selected);
    const points = chosen ? chosen.trail : trucks.map((t): [number, number] => [t.lat, t.lng]);
    m.fitBounds(L.latLngBounds(points), { padding: [56, 56], maxZoom: chosen ? 11 : 9 });
  }, [trucks, selected]);

  return <div ref={box} role="region" aria-label={label} dir="ltr" className="gk-map isolate size-full" />;
}
