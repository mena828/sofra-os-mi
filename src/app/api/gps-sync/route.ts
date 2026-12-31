import { NextResponse } from "next/server";
import { fetchGpsPairFromSupabase, saveGpsPairToSupabase } from "@/lib/supabaseRest";

interface GpsEntry {
  lat: number;
  lng: number;
  accuracy: number;
  createdAt: number;
}

const g = globalThis as unknown as {
  __sofraGpsPairs?: Map<string, GpsEntry>;
};

if (!g.__sofraGpsPairs) {
  g.__sofraGpsPairs = new Map<string, GpsEntry>();
}

const PAIR_ID_RE = /^[a-zA-Z0-9_-]{6,80}$/;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { pairId, lat, lng, accuracy } = body as {
      pairId?: string;
      lat?: number;
      lng?: number;
      accuracy?: number;
    };
    if (
      !pairId ||
      !PAIR_ID_RE.test(pairId) ||
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return NextResponse.json({ error: "Invalid GPS payload" }, { status: 400 });
    }
    const cleanLat = Number(lat.toFixed(6));
    const cleanLng = Number(lng.toFixed(6));
    const cleanAcc = Math.max(0, Math.min(100_000, Math.round(accuracy || 0)));

    g.__sofraGpsPairs!.set(pairId, {
      lat: cleanLat,
      lng: cleanLng,
      accuracy: cleanAcc,
      createdAt: Date.now(),
    });
    await saveGpsPairToSupabase(pairId, cleanLat, cleanLng, cleanAcc);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to save GPS" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const pairId = searchParams.get("pairId") || "";
  if (!PAIR_ID_RE.test(pairId)) {
    return NextResponse.json({ found: false }, { status: 400 });
  }

  const memEntry = g.__sofraGpsPairs!.get(pairId);
  if (memEntry && Date.now() - memEntry.createdAt <= 10 * 60 * 1000) {
    return NextResponse.json({
      found: true,
      lat: memEntry.lat,
      lng: memEntry.lng,
      accuracy: memEntry.accuracy,
    });
  }

  const dbEntry = await fetchGpsPairFromSupabase(pairId);
  if (dbEntry) {
    return NextResponse.json({
      found: true,
      lat: dbEntry.lat,
      lng: dbEntry.lng,
      accuracy: dbEntry.accuracy,
    });
  }

  return NextResponse.json({ found: false });
}
