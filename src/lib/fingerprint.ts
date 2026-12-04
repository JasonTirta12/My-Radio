export type FingerprintResult = {
  artist: string;
  title: string;
  album?: string;
  cover?: string;
} | null;

/** Grab ~`seconds` of raw audio from a stream (assumes ~128 kbps). */
async function sampleStream(url: string, seconds = 12): Promise<Uint8Array | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok || !res.body) return null;
    const target = seconds * 16000;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < target) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
    ctrl.abort();
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Identify the current song via AudD. Requires AUDD_API_TOKEN. */
export async function fingerprintStream(url: string): Promise<FingerprintResult> {
  const token = process.env.AUDD_API_TOKEN;
  if (!token) return null;
  const sample = await sampleStream(url);
  if (!sample || sample.length < 50_000) return null;

  const form = new FormData();
  form.set("api_token", token);
  form.set("return", "apple_music,spotify");
  form.set("file", new Blob([sample as BlobPart]), "sample.aac");

  try {
    const res = await fetch("https://api.audd.io/", { method: "POST", body: form });
    const json = await res.json();
    const r = json?.result;
    if (!r?.title) return null;
    return {
      artist: r.artist ?? "",
      title: r.title,
      album: r.album,
      cover: r.spotify?.album?.images?.[0]?.url ?? r.apple_music?.artwork?.url?.replace("{w}x{h}", "400x400"),
    };
  } catch {
    return null;
  }
}
