import { resolveStreamUrl } from "@/lib/resolve";
import { getStation } from "@/lib/stations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Proxy the station stream so the browser avoids CORS / mixed-content blocks. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const station = getStation(id);
  if (!station) return new Response("Unknown station", { status: 404 });
  if (!station.streamUrl) return new Response("Stream URL not configured", { status: 503 });

  const open = (u: string) =>
    fetch(u, { headers: { "User-Agent": "JakartaRadio/0.1" }, signal: req.signal, cache: "no-store" }).catch(() => null);

  let upstream = await open(await resolveStreamUrl(station.streamUrl));
  if (!upstream || !upstream.ok || !upstream.body) {
    upstream = await open(await resolveStreamUrl(station.streamUrl, true)); // token expired: retry once
  }

  if (!upstream || !upstream.ok || !upstream.body) {
    return new Response("Upstream unavailable", { status: 502 });
  }

  return new Response(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "audio/mpeg",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
