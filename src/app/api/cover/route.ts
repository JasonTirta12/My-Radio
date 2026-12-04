export const runtime = "nodejs";

const ALLOWED = [/\.mzstatic\.com$/, /\.dzcdn\.net$/, /\.deezer\.com$/];

/** Same-origin proxy for album art so ad-blockers / hotlink rules can't break it. */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams.get("u");
  let target: URL;
  try {
    target = new URL(u ?? "");
  } catch {
    return new Response("Bad url", { status: 400 });
  }
  if (target.protocol !== "https:" || !ALLOWED.some((r) => r.test(target.hostname))) {
    return new Response("Host not allowed", { status: 400 });
  }
  const res = await fetch(target, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!res || !res.ok || !res.body) return new Response("Upstream error", { status: 502 });
  return new Response(res.body, {
    headers: {
      "Content-Type": res.headers.get("content-type") ?? "image/jpeg",
      "Cache-Control": "public, max-age=604800, immutable",
    },
  });
}
