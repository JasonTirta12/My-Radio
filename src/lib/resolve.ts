const cache = new Map<string, { url: string; at: number }>();
const TTL = 60_000;

/** Follow the station's redirect once (it hands out short-lived tokens) and cache the result. */
export async function resolveStreamUrl(url: string, force = false): Promise<string> {
  const hit = cache.get(url);
  if (!force && hit && Date.now() - hit.at < TTL) return hit.url;
  let final = url;
  try {
    const res = await fetch(url, { redirect: "manual", headers: { "User-Agent": "JakartaRadio/0.1" }, cache: "no-store" });
    const loc = res.headers.get("location");
    if (loc) final = new URL(loc, url).toString();
    res.body?.cancel().catch(() => {});
  } catch {}
  cache.set(url, { url: final, at: Date.now() });
  return final;
}
