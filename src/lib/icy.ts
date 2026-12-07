export type IcyResult = { title: string | null; hasMetadata: boolean };

/** Read the current ICY "StreamTitle" from a SHOUTcast/Icecast stream. */
export async function readIcyTitle(url: string, timeoutMs = 8000): Promise<IcyResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "Icy-MetaData": "1", "User-Agent": "JakartaRadio/0.1" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    const metaint = Number(res.headers.get("icy-metaint"));
    if (!res.ok || !res.body || !metaint) {
      ctrl.abort();
      return { title: null, hasMetadata: false };
    }

    const reader = res.body.getReader();
    let buf = new Uint8Array(0);
    const need = async (n: number) => {
      while (buf.length < n) {
        const { done, value } = await reader.read();
        if (done) throw new Error("stream ended");
        const merged = new Uint8Array(buf.length + value.length);
        merged.set(buf);
        merged.set(value, buf.length);
        buf = merged;
      }
    };

    await need(metaint + 1);
    const len = buf[metaint] * 16;
    let title: string | null = null;
    if (len > 0) {
      await need(metaint + 1 + len);
      const block = new TextDecoder("utf-8").decode(buf.slice(metaint + 1, metaint + 1 + len));
      const m = block.match(/StreamTitle='([^]*?)';/);
      title = m?.[1]?.trim() || null;
    }
    ctrl.abort();
    return { title, hasMetadata: true };
  } catch {
    return { title: null, hasMetadata: false };
  } finally {
    clearTimeout(timer);
  }
}

/** Split "Artist - Title" into parts; falls back to title only. */
export function splitTitle(raw: string): { artist: string | null; title: string } {
  const i = raw.indexOf(" - ");
  if (i > 0) return { artist: raw.slice(0, i).trim(), title: raw.slice(i + 3).trim() };
  return { artist: null, title: raw };
}

/** Titles that are really station idents/slogans/ads, not songs. */
const NOT_SONG = [
  /^(unknown|n\/a|-|live|radio|iklan|ads?|jingle)$/,
  /hit music station/, // "Indonesian No.1 Hit Music Station"
  /\bno\.?\s?1\b.*\b(station|radio|music)\b/,
  /\btop radio\b/, // "Top Radio in Jakarta"
  /\bradio (in|di) jakarta\b/,
  /\bjakarta\b.*\bradio\b|\bradio\b.*\bjakarta\b/,
  /\b(prambors|jak ?fm|hard ?rock ?fm|the rockin life|gen ?fm|delta ?fm|trax ?fm)\b/,
  /\b\d{2,3}([.,]\d)?\s?fm\b/, // "102.2 FM", "Jak 101 FM"
  /\bjak\b.*\b10[01]\b|\bjak\s?10[01]/, // "Jak 101", "Jak101 FM"
  /\b(live streaming|now playing|commercial break|station id)\b/,
];

export function looksLikeSong(raw: string | null): raw is string {
  if (!raw) return false;
  const t = raw.toLowerCase().trim();
  return t.length > 2 && !NOT_SONG.some((r) => r.test(t));
}
