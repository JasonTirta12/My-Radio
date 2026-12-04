import { NextResponse } from "next/server";
import { getStation } from "@/lib/stations";
import { readIcyTitle, splitTitle, looksLikeSong } from "@/lib/icy";
import { lookupSong } from "@/lib/cover";
import { fingerprintStream } from "@/lib/fingerprint";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type NowPlaying = {
  artist: string | null;
  title: string | null;
  album?: string;
  cover?: string;
  url?: string;
  source: "icy" | "fingerprint" | "none";
  updatedAt: number;
};

const cache = new Map<string, NowPlaying>();
const ICY_TTL = 8_000;
const FP_TTL = 45_000; // fingerprinting is slow/paid: re-check rarely

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const station = getStation(id);
  if (!station) return NextResponse.json({ error: "Unknown station" }, { status: 404 });
  if (!station.streamUrl) return NextResponse.json({ error: "Stream URL not configured" }, { status: 503 });

  const cached = cache.get(id);
  const age = cached ? Date.now() - cached.updatedAt : Infinity;
  if (cached && age < (cached.source === "fingerprint" ? FP_TTL : ICY_TTL)) {
    return NextResponse.json(cached);
  }

  // 1) Stream metadata
  const icy = await readIcyTitle(station.streamUrl);
  if (looksLikeSong(icy.title)) {
    const { artist, title } = splitTitle(icy.title);
    const { swapped, ...info } = (await lookupSong(artist, title)) ?? {};
    const result: NowPlaying = swapped && artist
      ? { artist: title, title: artist, ...info, source: "icy", updatedAt: Date.now() }
      : { artist, title, ...info, source: "icy", updatedAt: Date.now() };
    cache.set(id, result);
    return NextResponse.json(result);
  }

  // 2) Fingerprint fallback
  if (station.fingerprintFallback) {
    const fp = await fingerprintStream(station.streamUrl);
    const info = fp && (fp.cover ? null : await lookupSong(fp.artist, fp.title));
    const result: NowPlaying = fp
      ? { artist: fp.artist, title: fp.title, album: fp.album, cover: fp.cover, ...info, source: "fingerprint", updatedAt: Date.now() }
      : { artist: null, title: null, source: "none", updatedAt: Date.now() };
    cache.set(id, result);
    return NextResponse.json(result);
  }

  const none: NowPlaying = { artist: null, title: null, source: "none", updatedAt: Date.now() };
  cache.set(id, none);
  return NextResponse.json(none);
}
