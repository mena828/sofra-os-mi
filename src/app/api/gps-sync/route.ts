import { NextResponse } from "next/server";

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

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { pairId, lat, lng, accuracy } = body as {
      pairId?: string;
      lat?: number;
      lng?: number;
      accuracy?: number;
    };
    if (!pairId || typeof lat !== "number" || typeof lng !== "number") {
      return NextResponse.json({ error: "Invalid GPS payload" }, { status: 400 });
    }
    g.__sofraGpsPairs!.set(pairId, {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      accuracy: Math.round(accuracy || 0),
      createdAt: Date.now(),
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to save GPS" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const pairId = searchParams.get("pairId");
  if (!pairId) {
    return NextResponse.json({ found: false }, { status: 400 });
  }
  const entry = g.__sofraGpsPairs!.get(pairId);
  if (!entry) {
    return NextResponse.json({ found: false });
  }
  // Expire after 10 minutes
  if (Date.now() - entry.createdAt > 10 * 60 * 1000) {
    g.__sofraGpsPairs!.delete(pairId);
    return NextResponse.json({ found: false });
  }
  return NextResponse.json({
    found: true,
    lat: entry.lat,
    lng: entry.lng,
    accuracy: entry.accuracy,
  });
}
