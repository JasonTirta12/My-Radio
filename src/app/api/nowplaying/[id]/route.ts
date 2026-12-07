import { NextResponse } from "next/server";
import { getStation } from "@/lib/stations";
import { readIcyTitle, splitTitle, looksLikeSong } from "@/lib/icy";
import { lookupSong, type SongInfo } from "@/lib/cover";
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
  /** seconds since this song began, when the server saw it start (else absent) */
  elapsed?: number;
};

const cache = new Map<string, NowPlaying>();
const ICY_TTL = 2_500;
const FP_TTL = 45_000; // fingerprinting is slow/paid: re-check rarely


/** When did the server first see the current song? Lets the client estimate playback position. */
const seen = new Map<string, { key: string | null; since: number; known: boolean }>();
function track(id: string, r: NowPlaying): NowPlaying {
  const key = r.title ? `${r.artist ?? ""}|${r.title}`.toLowerCase() : null;
  const prev = seen.get(id);
  if (!prev || prev.key !== key) {
    // first sighting after server start = unknown position; a change we watched = song just began
    seen.set(id, { key, since: Date.now() - 1500, known: !!prev && (prev.key !== null || prev.known) });
  }
  const t = seen.get(id)!;
  return key && t.known ? { ...r, elapsed: (Date.now() - t.since) / 1000 } : r;
}

const watching = new Map<string, { until: number; timer: ReturnType<typeof setInterval> }>();
/** Keep polling a station while somebody is listening, so song starts are caught within seconds. */
function watch(id: string) {
  const w = watching.get(id);
  if (w) { w.until = Date.now() + 120_000; return; }
  const timer = setInterval(() => {
    const cur = watching.get(id);
    if (!cur || Date.now() > cur.until) { clearInterval(timer); watching.delete(id); return; }
    compute(id).catch(() => {});
  }, 3000);
  watching.set(id, { until: Date.now() + 120_000, timer });
}

const lastGood = new Map<string, { at: number; r: NowPlaying }>();
const GRACE = 20_000; // keep showing the last song this long if detection briefly finds nothing

/** Detection can blip (stream hiccup, API unreachable): don't drop the song right away. */
async function compute(id: string): Promise<NowPlaying> {
  let r: NowPlaying | null = null;
  try { r = await detect(id); } catch {}
  const now = Date.now();
  if (r?.title) { lastGood.set(id, { at: now, r }); return r; }
  const g = lastGood.get(id);
  if (g && now - g.at < GRACE) return track(id, { ...g.r, updatedAt: now });
  return r ?? { artist: null, title: null, source: "none", updatedAt: now };
}

async function detect(id: string): Promise<NowPlaying> {
  const station = getStation(id)!;
  const url = station.streamUrl!;
  const cached = cache.get(id);
  const age = cached ? Date.now() - cached.updatedAt : Infinity;
  if (cached && age < (cached.source === "fingerprint" ? FP_TTL : ICY_TTL)) {
    return track(id, cached);
  }

  // 1) Stream metadata
  const icy = await readIcyTitle(url);
  if (looksLikeSong(icy.title)) {
    const { artist, title } = splitTitle(icy.title);
    const found = await lookupSong(artist, title);
    if (found === "error") {
      // Lookup service unreachable: show the stream's title as-is, without a cover.
      const result: NowPlaying = { artist, title, source: "icy", updatedAt: Date.now() };
      cache.set(id, result);
      return track(id, result);
    }
    if (found) {
      const { swapped, ...info } = found;
      const result: NowPlaying = swapped && artist
        ? { artist: title, title: artist, ...info, source: "icy", updatedAt: Date.now() }
        : { artist, title, ...info, source: "icy", updatedAt: Date.now() };
      cache.set(id, result);
      return track(id, result);
    }
    // Searched fine but it's not a real song (slogan/jingle): fall through, show filler.
  }

  // 2) Fingerprint fallback
  if (station.fingerprintFallback) {
    const fp = await fingerprintStream(url);
    const found = fp && !fp.cover ? await lookupSong(fp.artist, fp.title) : null;
    const { swapped: _s, ...info } = found && found !== "error" ? found : ({} as SongInfo);
    const result: NowPlaying = fp
      ? { artist: fp.artist, title: fp.title, album: fp.album, cover: fp.cover, ...info, source: "fingerprint", updatedAt: Date.now() }
      : { artist: null, title: null, source: "none", updatedAt: Date.now() };
    cache.set(id, result);
    return track(id, result);
  }

  const none: NowPlaying = { artist: null, title: null, source: "none", updatedAt: Date.now() };
  cache.set(id, none);
  return track(id, none);
}

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const station = getStation(id);
  if (!station) return NextResponse.json({ error: "Unknown station" }, { status: 404 });
  if (!station.streamUrl) return NextResponse.json({ error: "Stream URL not configured" }, { status: 503 });
  watch(id);
  return NextResponse.json(await compute(id));
}
