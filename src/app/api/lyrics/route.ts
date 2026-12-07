export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Hit = { trackName?: string; artistName?: string; plainLyrics?: string | null; syncedLyrics?: string | null };
const cache = new Map<string, { at: number; text: string | null; synced: string | null }>();

/** Lyrics from LRCLIB (free, no key). Returns { lyrics: string | null }. */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const artist = (sp.get("artist") ?? "").slice(0, 120);
  const title = (sp.get("title") ?? "").slice(0, 120);
  if (!title) return Response.json({ lyrics: null });

  const key = `${artist}|${title}`.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return Response.json({ lyrics: hit.text, synced: hit.synced });

  const get = async (path: string) => {
    try {
      const r = await fetch(`https://lrclib.net/api/${path}`, { headers: { "User-Agent": "JakartaRadio/0.1" }, signal: AbortSignal.timeout(6000) });
      return r.ok ? await r.json() : null;
    } catch {
      return undefined; // network error: don't cache
    }
  };

  const qs = new URLSearchParams({ track_name: title, ...(artist ? { artist_name: artist } : {}) });
  let text: string | null | undefined;
  let synced: string | null = null;
  const exact = (await get(`get?${qs}`)) as Hit | null | undefined;
  if (exact === undefined) return Response.json({ lyrics: null });
  text = exact?.plainLyrics ?? null;
  synced = exact?.syncedLyrics ?? null;
  if (!text || !synced) {
    const found = (await get(`search?${qs}`)) as Hit[] | null | undefined;
    if (found === undefined) return Response.json({ lyrics: null });
    const best = found?.find((h) => h.syncedLyrics) ?? found?.find((h) => h.plainLyrics);
    text = text ?? best?.plainLyrics ?? null;
    synced = synced ?? best?.syncedLyrics ?? null;
  }
  cache.set(key, { at: Date.now(), text, synced });
  return Response.json({ lyrics: text, synced });
}
