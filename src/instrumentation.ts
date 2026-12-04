// Node tries IPv6 first and stalls on networks without a working IPv6 route
// (causing intermittent 502s on stream requests). Prefer IPv4.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const dns = await import("node:dns");
    const net = await import("node:net");
    dns.setDefaultResultOrder("ipv4first");
    net.setDefaultAutoSelectFamily(false);
  }
}
