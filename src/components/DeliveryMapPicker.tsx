"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPin, Navigation, ExternalLink, Loader2 } from "lucide-react";

export interface DeliveryMapPickerProps {
  lat: number | null;
  lng: number | null;
  defaultLat?: number;
  defaultLng?: number;
  onChange: (coords: { lat: number; lng: number; mapUrl: string; address?: string }) => void;
  onAddressResolved?: (address: string) => void;
  isAr?: boolean;
}

const DEFAULT_FALLBACK_LAT = 24.0889;
const DEFAULT_FALLBACK_LNG = 32.8998;

export function buildGoogleMapsLink(lat: number, lng: number): string {
  return `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

async function reverseGeocodeNominatim(
  lat: number,
  lng: number,
  isAr: boolean
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const lang = isAr ? "ar" : "en";
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&zoom=18&addressdetails=1&accept-language=${lang}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      display_name?: string;
      address?: {
        road?: string;
        pedestrian?: string;
        footway?: string;
        house_number?: string;
        neighbourhood?: string;
        suburb?: string;
        quarter?: string;
        city_district?: string;
        village?: string;
        town?: string;
        city?: string;
        state?: string;
      };
    };
    const sep = isAr ? "، " : ", ";
    const a = data.address;
    if (a) {
      const street = [a.road || a.pedestrian || a.footway, a.house_number]
        .filter(Boolean)
        .join(" ")
        .trim();
      const area = (
        a.neighbourhood ||
        a.quarter ||
        a.suburb ||
        a.city_district ||
        a.village ||
        a.town ||
        ""
      ).trim();
      const city = (a.city || a.state || "").trim();
      const parts = [street, area, city && city !== area ? city : ""].filter(Boolean);
      if (parts.length > 0) return parts.join(sep);
    }
    if (data.display_name) {
      const fallbackParts = data.display_name
        .split(",")
        .slice(0, 3)
        .map((s) => s.trim())
        .filter(Boolean);
      if (fallbackParts.length > 0) return fallbackParts.join(sep);
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "sofra-map-pin-icon",
    html: `<div style="position:relative;width:30px;height:38px;display:flex;align-items:center;justify-content:center;">
      <div style="width:26px;height:26px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:linear-gradient(135deg,#f59e0b,#10b981);border:2.5px solid #09090b;box-shadow:0 6px 16px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;">
        <div style="width:9px;height:9px;border-radius:9999px;background:#09090b;"></div>
      </div>
    </div>`,
    iconSize: [30, 38],
    iconAnchor: [15, 34],
  });
}

export default function DeliveryMapPicker({
  lat,
  lng,
  defaultLat = DEFAULT_FALLBACK_LAT,
  defaultLng = DEFAULT_FALLBACK_LNG,
  onChange,
  onAddressResolved,
  isAr = true,
}: DeliveryMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const onAddressResolvedRef = useRef(onAddressResolved);
  const isArRef = useRef(isAr);
  const geocodeReqIdRef = useRef(0);
  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onAddressResolvedRef.current = onAddressResolved;
  }, [onAddressResolved]);

  useEffect(() => {
    isArRef.current = isAr;
  }, [isAr]);

  const emitWithReverseGeocode = (rawLat: number, rawLng: number) => {
    const nextLat = Number(rawLat.toFixed(6));
    const nextLng = Number(rawLng.toFixed(6));
    const mapUrl = buildGoogleMapsLink(nextLat, nextLng);
    onChangeRef.current({ lat: nextLat, lng: nextLng, mapUrl });

    const reqId = ++geocodeReqIdRef.current;
    setGeocoding(true);
    void reverseGeocodeNominatim(nextLat, nextLng, isArRef.current).then((resolved) => {
      if (geocodeReqIdRef.current !== reqId) return;
      setGeocoding(false);
      if (resolved) {
        onAddressResolvedRef.current?.(resolved);
        onChangeRef.current({ lat: nextLat, lng: nextLng, mapUrl, address: resolved });
      }
    });
  };

  const activeLat = lat ?? defaultLat;
  const activeLng = lng ?? defaultLng;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = [activeLat, activeLng];
    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 15,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker(initialCenter, {
      draggable: true,
      icon: createPinIcon(),
    }).addTo(map);

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      emitWithReverseGeocode(pos.lat, pos.lng);
    });

    map.on("click", (ev: L.LeafletMouseEvent) => {
      marker.setLatLng(ev.latlng);
      emitWithReverseGeocode(ev.latlng.lat, ev.latlng.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Force Leaflet to measure container size cleanly inside drawers/modals
    const t = setTimeout(() => {
      map.invalidateSize();
    }, 250);

    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (lat === null || lng === null) return;
    if (mapRef.current && markerRef.current) {
      const current = markerRef.current.getLatLng();
      if (Math.abs(current.lat - lat) > 0.00001 || Math.abs(current.lng - lng) > 0.00001) {
        markerRef.current.setLatLng([lat, lng]);
        mapRef.current.panTo([lat, lng], { animate: true });
      }
    }
  }, [lat, lng]);

  const handleUseMyLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError(
        isAr ? "المتصفح لا يدعم تحديد الموقع الجغرافي." : "Geolocation is not supported."
      );
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        if (mapRef.current && markerRef.current) {
          markerRef.current.setLatLng([nextLat, nextLng]);
          mapRef.current.setView([nextLat, nextLng], 17, { animate: true });
        }
        emitWithReverseGeocode(nextLat, nextLng);
        setLocating(false);
      },
      () => {
        setLocating(false);
        setGeoError(
          isAr
            ? "تعذر تحديد موقعك — اسمح بصلاحية GPS أو اسحب الدبوس على الخريطة."
            : "Could not get your location — allow GPS or drag the pin."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const mapUrl = lat !== null && lng !== null ? buildGoogleMapsLink(lat, lng) : null;

  return (
    <div className="rounded-xl border border-emerald-500/30 bg-[#0B0E14] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-emerald-300">
          <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span>{isAr ? "تحديد موقعي على الخريطة" : "Pin Delivery Location"}</span>
        </span>
        <button
          type="button"
          onClick={handleUseMyLocation}
          disabled={locating}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-zinc-950 hover:brightness-110 transition disabled:opacity-60"
        >
          {locating ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Navigation className="h-3 w-3" />
          )}
          <span>{locating ? (isAr ? "جاري التحديد..." : "Locating...") : isAr ? "موقعي الحالي" : "My Location"}</span>
        </button>
      </div>

      <div
        ref={containerRef}
        className="relative z-0 h-[190px] w-full rounded-lg overflow-hidden border border-white/15 bg-zinc-900"
        aria-label={isAr ? "خريطة تحديد موقع التوصيل" : "Delivery location map"}
      />

      {geocoding && (
        <p className="inline-flex items-center gap-1.5 text-[10px] font-bold text-amber-300">
          <Loader2 className="h-3 w-3 animate-spin shrink-0" />
          <span>
            {isAr ? "جاري جلب اسم الشارع والمنطقة تلقائياً..." : "Fetching street & neighborhood..."}
          </span>
        </p>
      )}

      {geoError && (
        <p className="text-[10px] font-bold text-rose-300">{geoError}</p>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] text-zinc-400">
        {lat !== null && lng !== null ? (
          <>
            <span dir="ltr" className="font-mono text-zinc-300 tabular-nums">
              {lat.toFixed(5)}, {lng.toFixed(5)}
            </span>
            {mapUrl && (
              <a
                href={mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-amber-300 hover:text-amber-200 underline underline-offset-2"
              >
                <ExternalLink className="h-3 w-3" />
                <span>{isAr ? "معاينة رابط Google Maps" : "Open Google Maps"}</span>
              </a>
            )}
          </>
        ) : (
          <span>
            {isAr
              ? "اضغط على الخريطة أو اسحب الدبوس لتحديد نقطة التوصيل بدقة"
              : "Tap map or drag pin to mark your exact drop-off point"}
          </span>
        )}
      </div>
    </div>
  );
}
