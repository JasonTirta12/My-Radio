"use client";

import { useEffect, useRef, useState } from "react";
import type { Station } from "@/lib/stations";

type View = { kind: "all" } | { kind: "fav" } | { kind: "tag"; tag: string };

type NowPlaying = {
  artist: string | null;
  title: string | null;
  album?: string;
  cover?: string;
  url?: string;
  source: "icy" | "fingerprint" | "none";
};

const proxied = (u: string) => `/api/cover?u=${encodeURIComponent(u)}`;

/** Album art with graceful fallback (station logo, then initial) if it fails to load. */
function Art({ cover, logo, ini }: { cover?: string; logo?: string; ini: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [cover]);
  if (cover && !bad) return <img src={proxied(cover)} alt="" onError={() => setBad(true)} />;
  if (logo) return <img src={logo} alt="" className="contain" />;
  return <span>{ini}</span>;
}

const nice = (t: string) => (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s(\-/&])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : t);
const ago = (t: number) => {
  const m = Math.floor((Date.now() - t) / 60000);
  return m < 1 ? "Just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
};

export default function Player({ stations, categories }: { stations: Station[]; categories: string[] }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const triedProxy = useRef(false);
  const [current, setCurrent] = useState<Station | null>(null);
  const [playing, setPlaying] = useState(false);
  const [np, setNp] = useState<NowPlaying | null>(null);
  const [history, setHistory] = useState<{ artist: string | null; title: string; at: number; cover?: string; url?: string; logo?: string; ini: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: "all" });
  const [query, setQuery] = useState("");
  const [volume, setVolume] = useState(0.8);
  const [favs, setFavs] = useState<string[]>([]);

  useEffect(() => {
    try { setFavs(JSON.parse(localStorage.getItem("favs") ?? "[]")); } catch {}
  }, []);
  useEffect(() => {
    const v = Number(localStorage.getItem("volume"));
    if (localStorage.getItem("volume") !== null && !Number.isNaN(v)) setVolume(v);
  }, []);
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
    localStorage.setItem("volume", String(volume));
  }, [volume]);

  function toggleFav(id: string) {
    setFavs((f) => {
      const n = f.includes(id) ? f.filter((x) => x !== id) : [...f, id];
      localStorage.setItem("favs", JSON.stringify(n));
      return n;
    });
  }

  const q = query.trim().toLowerCase();
  const visible = stations.filter((s) => {
    if (view.kind === "fav" && !favs.includes(s.id)) return false;
    if (view.kind === "tag" && !s.tags.includes(view.tag)) return false;
    return !q || `${s.name} ${s.frequency} ${s.genre}`.toLowerCase().includes(q);
  });
  const title = view.kind === "all" ? "All stations" : view.kind === "fav" ? "Favorites" : view.tag;
  const nav = (v: View, label: string, count: number) => {
    const on = v.kind === view.kind && (v.kind !== "tag" || (view.kind === "tag" && view.tag === v.tag));
    return (
      <button key={label} className={`nav ${on ? "on" : ""}`} onClick={() => setView(v)}>
        <span>{label}</span>
        <em>{count}</em>
      </button>
    );
  };

  function play(s: Station) {
    if (!s.streamUrl) {
      setError(`${s.name} has no stream URL configured yet.`);
      return;
    }
    setError(null);
    setNp(null);
    setHistory([]);
    setCurrent(s);
    const a = audioRef.current!;
    // Direct connection skips our server hop; the proxy is the fallback (see onError).
    triedProxy.current = !s.streamUrl.startsWith("https://");
    a.src = triedProxy.current ? `/api/stream/${s.id}` : s.streamUrl;
    a.load();
    a.play().catch((e: DOMException) => {
      if (e.name === "AbortError") return; // interrupted by another click
      setError(`Could not start the stream (${e.name}: ${e.message})`);
    });
  }

  function toggle() {
    const a = audioRef.current;
    if (!a || !current) return;
    if (a.paused) a.play();
    else a.pause();
  }

  // Space bar = play / pause (unless typing in the search box).
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range") return;
      if (t.isContentEditable) return;
      e.preventDefault();
      toggleRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Poll now-playing while a station is selected.
  useEffect(() => {
    if (!current) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/nowplaying/${current.id}`, { cache: "no-store" });
        if (!res.ok) return;
        const data: NowPlaying = await res.json();
        if (stop) return;
        setNp(data);
        if (data.title) {
          const line = data.artist ? `${data.artist} - ${data.title}` : data.title;
          setHistory((h) => (h[0] && (h[0].artist ? `${h[0].artist} - ${h[0].title}` : h[0].title) === line ? h : [{ artist: data.artist, title: data.title!, at: Date.now(), cover: data.cover, url: data.url, logo: current.logo, ini: current.name[0] }, ...h].slice(0, 10)));
        }
      } catch {}
    };
    tick();
    const t = setInterval(tick, 10_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [current]);

  // Lock-screen / media key info.
  useEffect(() => {
    if (!current || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: np?.title ?? current.name,
      artist: np?.artist ?? `${current.name} ${current.frequency}`,
      artwork: np?.cover ? [{ src: `${location.origin}${proxied(np.cover)}`, sizes: "600x600" }] : [],
    });
  }, [current, np]);

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">Radio<b>.</b>Jakarta</div>
        <nav>
          {nav({ kind: "all" }, "All stations", stations.length)}
          {nav({ kind: "fav" }, "Favorites", favs.length)}
          <h4>Genres</h4>
          {categories.map((c) => nav({ kind: "tag", tag: c }, c, stations.filter((s) => s.tags.includes(c)).length))}
        </nav>
      </aside>

      <main className="main">
        <div className="top">
          <h1>{title}</h1>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search stations…" aria-label="Search stations" />
        </div>

        <section className="grid">
          {visible.map((s) => (
            <div key={s.id} className={`card ${current?.id === s.id ? "active" : ""} ${s.streamUrl ? "" : "off"}`}>
              <button className="open" onClick={() => play(s)} disabled={!s.streamUrl} title={s.streamUrl ? undefined : "No stream URL configured"}>
                <div className="logo">{s.logo ? <img src={s.logo} alt="" /> : <span>{s.name[0]}</span>}</div>
                <strong>{s.name}</strong>
                <small>{s.frequency} · {s.streamUrl ? s.genre : "No stream yet"}</small>
              </button>
              <button className={`fav ${favs.includes(s.id) ? "on" : ""}`} onClick={() => toggleFav(s.id)} aria-label="Favorite">
                {favs.includes(s.id) ? "★" : "☆"}
              </button>
            </div>
          ))}
          {visible.length === 0 && <p className="empty">{view.kind === "fav" ? "No favorites yet. Tap ☆ on a station." : "No stations found."}</p>}
        </section>

        {history.length > 0 && (
          <section className="history">
            <h3>Recently played</h3>
            <ul>
              {history.map((h, i) => (
                <li key={h.at} className={i === 0 ? "cur" : ""}>
                  {(() => {
                    const body = (
                      <>
                        <div className="th"><Art cover={h.cover} logo={h.logo} ini={h.ini} /></div>
                        <div className="tx">
                          <strong>{nice(h.title)}</strong>
                          <small>{h.artist ? nice(h.artist) : "Unknown artist"}</small>
                        </div>
                        <time>{i === 0 ? "Now" : ago(h.at)}</time>
                      </>
                    );
                    return h.url ? <a className="row" href={h.url} target="_blank" rel="noreferrer" title="Open in Apple Music">{body}</a> : <div className="row">{body}</div>;
                  })()}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <section className="now">
        {current ? (
          <>
            <div className="cover"><Art cover={np?.cover} logo={current.logo} ini={current.name[0]} /></div>
            <div className="info">
              <small>
                {current.name} {current.frequency}
                {np?.source && np.source !== "none" ? ` · via ${np.source === "icy" ? "stream" : "fingerprint"}` : ""}
              </small>
              <h2>{np?.title ?? (np ? "Song not detected" : "Detecting…")}</h2>
              <p>{np?.artist ?? ""}</p>
              {error && <p className="err">{error}</p>}
            </div>
            <label className="vol">
              <svg className="vi" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" />
                {volume === 0 ? <path d="m16 9 5 6m0-6-5 6" /> : <>
                  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                  {volume >= 0.5 && <path d="M18.5 5.5a9 9 0 0 1 0 13" />}
                </>}
              </svg>
              <input type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => setVolume(Number(e.target.value))} aria-label="Volume" style={{ ["--p" as string]: `${volume * 100}%` }} />
            </label>
            <button className="toggle" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
              {playing ? "❚❚" : "▶"}
            </button>
          </>
        ) : (
          <p>Pick a station to start listening.</p>
        )}
      </section>

      <audio preload="none" ref={audioRef} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => {
          if (!current) return;
          if (!triedProxy.current) {
            triedProxy.current = true;
            const a = audioRef.current!;
            a.src = `/api/stream/${current.id}`;
            a.play().catch(() => {});
            return;
          }
          setError("Stream unavailable. The URL may be expired or blocked.");
        }} />
    </div>
  );
}
