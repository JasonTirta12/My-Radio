export type SongInfo = { cover?: string; album?: string; url?: string; swapped?: boolean };

const cache = new Map<string, SongInfo | null>();

const norm = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** Remove "(feat. X)", "[Remix]", "- Radio Edit", "official video" etc. */
const cleanTitle = (t: string) =>
  t.replace(/[\(\[].*?[\)\]]/g, " ").replace(/\s-\s.*(edit|version|remaster|mix|live).*$/i, "").replace(/\b(official|lyrics?|video|audio|hd)\b/gi, " ").replace(/\s+/g, " ").trim();
const mainArtist = (a: string) => a.split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bfeaturing\b|\bx\b|\bwith\b|\band\b|\/)\s*/i)[0].trim();

const ok = (hitTitle: string, hitArtist: string, title: string, artist: string | null) => {
  const ht = norm(hitTitle);
  const t = norm(title);
  if (!(ht.includes(t) || t.includes(ht))) return false;
  if (!artist) return true;
  const ha = norm(hitArtist);
  const a = norm(mainArtist(artist));
  return ha.includes(a) || a.includes(ha);
};

async function getJson(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
  return res.json();
}

async function itunes(term: string, title: string, artist: string | null): Promise<SongInfo | null> {
  const j = await getJson(`https://itunes.apple.com/search?media=music&entity=song&limit=10&term=${encodeURIComponent(term)}`);
  const hit = j.results?.find((r: any) => ok(r.trackName ?? "", r.artistName ?? "", title, artist));
  return hit ? { cover: hit.artworkUrl100?.replace("100x100", "600x600"), album: hit.collectionName, url: hit.trackViewUrl } : null;
}

async function deezer(term: string, title: string, artist: string | null): Promise<SongInfo | null> {
  const j = await getJson(`https://api.deezer.com/search?limit=10&q=${encodeURIComponent(term)}`);
  const hit = j.data?.find((r: any) => ok(r.title ?? "", r.artist?.name ?? "", title, artist));
  return hit ? { cover: hit.album?.cover_xl ?? hit.album?.cover_big, album: hit.album?.title, url: hit.link } : null;
}

async function search(artist: string | null, rawTitle: string): Promise<SongInfo | null> {
  const title = cleanTitle(rawTitle) || rawTitle;
  const main = artist ? mainArtist(artist) : null;
  const terms = Array.from(new Set([[artist, title].filter(Boolean).join(" "), [main, title].filter(Boolean).join(" "), title]));
  for (const source of [itunes, deezer]) {
    for (const term of terms) {
      try {
        const r = await source(term, title, artist);
        if (r?.cover) return r;
      } catch {}
    }
  }
  return null;
}

/**
 * Find album art + a link: iTunes first, Deezer as backup, several query variants each.
 * Some stations send "Song - Artist" instead of "Artist - Song", so if the normal order
 * finds nothing we try it reversed and report `swapped: true`.
 */
export async function lookupSong(artist: string | null, title: string): Promise<SongInfo | null> {
  const key = `${artist ?? ""}|${title}`.toLowerCase();
  if (cache.has(key)) return cache.get(key)!;

  let result = await search(artist, title);
  if (!result && artist) {
    const rev = await search(title, artist);
    if (rev) result = { ...rev, swapped: true };
  }
  // Don't cache misses forever: a transient network failure shouldn't stick.
  if (result) cache.set(key, result);
  return result;
}
