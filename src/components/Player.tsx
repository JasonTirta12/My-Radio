"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Vinyl from "@/components/Vinyl";
import type { Station } from "@/lib/stations";

type View = { kind: "all" } | { kind: "fav" } | { kind: "tag"; tag: string } | { kind: "settings" };
type PlayerStyle = "normal" | "vinyl";

type NowPlaying = {
  artist: string | null;
  title: string | null;
  album?: string;
  cover?: string;
  url?: string;
  source: "icy" | "fingerprint" | "none";
  elapsed?: number;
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
function parseLrc(src: string) {
  const out: { t: number; text: string }[] = [];
  for (const line of src.split("\n")) {
    const m = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (m) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text: m[3] });
  }
  return out.length ? out : null;
}
const ago = (t: number) => {
  const m = Math.floor((Date.now() - t) / 60000);
  return m < 1 ? "Just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
};

export default function Player({ stations, categories }: { stations: Station[]; categories: string[] }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const triedProxy = useRef(false);
  const dropped = useRef(false); // stream connection closed while paused
  const [current, setCurrent] = useState<Station | null>(null);
  const [playing, setPlaying] = useState(false);
  const [np, setNp] = useState<NowPlaying | null>(null);
  const [history, setHistory] = useState<{ artist: string | null; title: string; at: number; cover?: string; url?: string; logo?: string; ini: string; st?: string }[]>([]);
  const histLoaded = useRef(false);
  useEffect(() => {
    try { setHistory(JSON.parse(localStorage.getItem("history") ?? "[]")); } catch {}
    histLoaded.current = true;
  }, []);
  useEffect(() => {
    if (histLoaded.current) localStorage.setItem("history", JSON.stringify(history));
  }, [history]);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lyrics, setLyrics] = useState<string | null>(null);
  const [showLyrics, setShowLyrics] = useState(true);
  useEffect(() => { setShowLyrics(localStorage.getItem("lyrics") !== "off"); }, []);
  function toggleLyrics() {
    setShowLyrics((v) => { localStorage.setItem("lyrics", v ? "off" : "on"); return !v; });
  }
  const [lyDone, setLyDone] = useState(false); // lyrics lookup finished
  const [synced, setSynced] = useState<{ t: number; text: string }[] | null>(null);
  const songStart = useRef<number | null>(null); // wall-clock ms when the current song began (null = unknown)
  const lastSong = useRef(0); // last time a song was detected
  const manualSync = useRef(false); // user picked the line themselves for this song
  const [startSet, setStartSet] = useState(false);
  const [offset, setOffset] = useState(0); // manual sync nudge, seconds
  const [activeLine, setActiveLine] = useState(-1);
  const lyBox = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ kind: "all" });
  const [query, setQuery] = useState("");
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [style, setStyle] = useState<PlayerStyle>("vinyl");
  const [collapsed, setCollapsed] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const [away, setAway] = useState(false); // record page scrolled out of view
  useEffect(() => {
    const el = heroRef.current;
    if (!el) { setAway(false); return; }
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [style, view.kind]);
  const goToList = () => document.getElementById("stations")?.scrollIntoView({ behavior: "smooth", block: "start" });
  useEffect(() => {
    setCollapsed(localStorage.getItem("sidebar") === "hidden");
  }, []);
  function toggleSidebar() {
    setCollapsed((c) => {
      localStorage.setItem("sidebar", c ? "shown" : "hidden");
      return !c;
    });
  }
  useEffect(() => {
    const v = localStorage.getItem("style");
    if (v === "normal" || v === "vinyl") setStyle(v);
  }, []);
  function chooseStyle(v: PlayerStyle) {
    setStyle(v);
    localStorage.setItem("style", v);
  }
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

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  const setVol = useCallback((v: number) => {
    setVolume(v);
    if (v > 0) setMuted(false);
  }, []);

  function toggleFav(id: string) {
    setFavs((f) => {
      const n = f.includes(id) ? f.filter((x) => x !== id) : [...f, id];
      localStorage.setItem("favs", JSON.stringify(n));
      return n;
    });
  }

  // Dock: favorites first (random among them), then random others, 3 at start; the station you play jumps to the far left.
  const playable = stations.filter((x) => x.streamUrl);
  const [dockIds, setDockIds] = useState<string[]>(() => playable.slice(0, 3).map((x) => x.id));
  useEffect(() => {
    let f: string[] = [];
    try { f = JSON.parse(localStorage.getItem("favs") ?? "[]"); } catch {}
    const shuffle = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5);
    const fav = shuffle(playable.filter((x) => f.includes(x.id)));
    const rest = shuffle(playable.filter((x) => !f.includes(x.id)));
    setDockIds([...fav, ...rest].slice(0, 3).map((x) => x.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dockStations = dockIds.map((id) => playable.find((x) => x.id === id)).filter((x): x is Station => !!x);

  const q = query.trim().toLowerCase();
  const visible = stations.filter((s) => {
    if (view.kind === "fav" && !favs.includes(s.id)) return false;
    if (view.kind === "tag" && !s.tags.includes(view.tag)) return false;
    return !q || `${s.name} ${s.frequency} ${s.genre}`.toLowerCase().includes(q);
  });
  const title = view.kind === "all" ? "All stations" : view.kind === "fav" ? "Favorites" : view.kind === "settings" ? "Settings" : view.tag;
  const nav = (v: View, label: string, count?: number) => {
    const on = v.kind === "settings" ? settingsOpen : v.kind === view.kind && (v.kind !== "tag" || (view.kind === "tag" && view.tag === v.tag));
    return (
      <button key={label} className={`nav ${on ? "on" : ""} ${v.kind === "settings" ? "push" : ""}`} onClick={() => (v.kind === "settings" ? setSettingsOpen(true) : setView(v))}>
        <span>{v.kind === "settings" ? "⚙ " : ""}{label}</span>
        {count !== undefined && <em>{count}</em>}
      </button>
    );
  };

  function play(s: Station) {
    if (!s.streamUrl) {
      setError(`${s.name} has no stream URL configured yet.`);
      return;
    }
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" }); // bring the record into view
    setNp(null);
    lastSong.current = 0;
    setDockIds((d) => {
      const pool = [...d, ...playable.map((x) => x.id)].filter((id, i, a) => id !== s.id && a.indexOf(id) === i);
      const fav = pool.filter((id) => favs.includes(id));
      const rest = pool.filter((id) => !favs.includes(id));
      return [s.id, ...fav, ...rest].slice(0, 3);
    });
    setCurrent(s);
    connect(s);
  }

  // (Re)open the live stream from "now". Direct connection skips our server hop; the proxy is the fallback (see onError).
  function connect(s: Station) {
    const a = audioRef.current!;
    dropped.current = false;
    triedProxy.current = !s.streamUrl.startsWith("https://");
    a.src = triedProxy.current ? `/api/stream/${s.id}` : s.streamUrl;
    a.load();
    a.play().catch((e: DOMException) => {
      if (e.name === "AbortError") return; // interrupted by another click
      setError(`Could not start the stream (${e.name}: ${e.message})`);
    });
  }

  // Pausing a live stream must not keep buffering: close the connection so resuming jumps to the live position.
  function drop() {
    const a = audioRef.current;
    if (!a || dropped.current) return;
    dropped.current = true;
    a.removeAttribute("src");
    a.load();
  }

  function toggle() {
    const a = audioRef.current;
    if (!a || !current) return;
    if (a.paused) connect(current); // resume = back to live, nothing buffered
    else { a.pause(); drop(); }
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setSettingsOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  // Space bar = play / pause (unless typing in the search box).
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.code !== "Space" && e.code !== "KeyM") || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range") return;
      if (t.isContentEditable) return;
      e.preventDefault();
      if (e.code === "KeyM") setMuted((m) => !m);
      else toggleRef.current();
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
        if (data.title) lastSong.current = Date.now();
        // a blank reply right after a song is usually a blip: keep the last song for a while
        setNp((prev) => (!data.title && prev?.title && Date.now() - lastSong.current < 20_000 ? prev : data));
        // Server tells us how long ago this song started (when it saw it begin): fully automatic sync.
        if (manualSync.current) {
          // keep the line the user picked
        } else if (data.title && data.elapsed !== undefined) {
          songStart.current = Date.now() - data.elapsed * 1000;
          setStartSet(true);
        } else if (data.title) {
          songStart.current = null;
          setStartSet(false);
        } // no title (blip): leave the sync as it is
        if (data.title) {
          const line = data.artist ? `${data.artist} - ${data.title}` : data.title;
          setHistory((h) => (h[0] && h[0].st === current.name && (h[0].artist ? `${h[0].artist} - ${h[0].title}` : h[0].title) === line ? h : [{ artist: data.artist, title: data.title!, at: Date.now(), cover: data.cover, url: data.url, logo: current.logo, ini: current.name[0], st: current.name }, ...h].slice(0, 30)));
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

  // Lyrics for the current song (Apple-style player only).
  const lyKey = np?.title ? `${np.artist ?? ""}|${np.title}` : "";
  useEffect(() => {
    setLyrics(null);
    manualSync.current = false;
    setSynced(null);
    setLyDone(false);
    setActiveLine(-1);
    if (!lyKey || style !== "normal" || !showLyrics) return;
    const [artist, ...t] = lyKey.split("|");
    const ctl = new AbortController();
    fetch(`/api/lyrics?artist=${encodeURIComponent(artist)}&title=${encodeURIComponent(t.join("|"))}`, { signal: ctl.signal })
      .then((r) => r.json())
      .then((d) => {
        setLyrics(d.lyrics ?? null);
        setSynced(d.synced ? parseLrc(d.synced) : null);
        setLyDone(true);
      })
      .catch((e) => { if (e?.name !== "AbortError") setLyDone(true); });
    return () => ctl.abort();
  }, [lyKey, style, showLyrics]);

  // Follow the song: highlight the line that matches the estimated playback position.
  useEffect(() => {
    if (!synced || !playing) return;
    const id = setInterval(() => {
      if (songStart.current == null) return;
      const pos = (Date.now() - songStart.current) / 1000 + offset;
      let i = -1;
      for (let k = 0; k < synced.length && synced[k].t <= pos; k++) i = k;
      setActiveLine((p) => (p === i ? p : i));
    }, 250);
    return () => clearInterval(id);
  }, [synced, playing, offset, startSet]);
  useEffect(() => {
    const box = lyBox.current;
    const el = box?.querySelector<HTMLElement>(".cur");
    if (box && el) box.scrollTo({ top: el.offsetTop - box.clientHeight * 0.3, behavior: "smooth" });
  }, [activeLine]);

  // Lock-screen / media key info.
  useEffect(() => {
    if (!current || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: np?.title ?? current.name,
      artist: np?.artist ?? `${current.name} ${current.frequency}`,
      artwork: np?.cover ? [{ src: `${location.origin}${proxied(np.cover)}`, sizes: "600x600" }] : [],
    });
    navigator.mediaSession.setActionHandler("play", () => toggleRef.current());
    navigator.mediaSession.setActionHandler("pause", () => toggleRef.current());
  }, [current, np]);

  return (
    <div className={`shell style-${style} ${collapsed ? "collapsed" : ""} ${away ? "away" : ""}`}>
      <button className="side-toggle" onClick={toggleSidebar} aria-label={collapsed ? "Show sidebar" : "Hide sidebar"} title={collapsed ? "Show sidebar" : "Hide sidebar"}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M9 4v16" />
          {collapsed ? <path d="m14 10 2 2-2 2" /> : <path d="m16 10-2 2 2 2" />}
        </svg>
      </button>
      <aside className="side">
        <div className="brand">Radio<b>.</b>Kita</div>
        <nav>
          {nav({ kind: "all" }, "All stations", stations.length)}
          {nav({ kind: "fav" }, "Favorites", favs.length)}
          <h4>Genres</h4>
          {categories.map((c) => nav({ kind: "tag", tag: c }, c, stations.filter((s) => s.tags.includes(c)).length))}
          {nav({ kind: "settings" }, "Settings")}
        </nav>
      </aside>

      <main className="main">
        <>
        {style === "vinyl" && (
        <section ref={heroRef} className={`hero ${current ? "" : "idle"}`}>
          <Vinyl
            label={current ? <Art cover={np?.cover} logo={current.logo} ini={current.name[0]} /> : <span>♪</span>}
            playing={playing}
            volume={volume}
            muted={muted}
            disabled={!current}
            onToggle={toggle}
            onVolume={setVol}
          />
          <div className="hero-info">
            {current ? (
              <>
                <small>{current.name} {current.frequency}{np?.source && np.source !== "none" ? ` · via ${np.source === "icy" ? "stream" : "fingerprint"}` : ""}</small>
                <h2>{np?.title ? nice(np.title) : np ? "Live on air" : "Tuning in…"}</h2>
                <p>{np?.artist ? nice(np.artist) : np ? "Streaming live" : ""}</p>
                {np?.url && <a href={np.url} target="_blank" rel="noreferrer">Open in Apple Music ↗</a>}
                {error && <p className="err">{error}</p>}
              </>
            ) : (
              <>
                <h2>Pick a station</h2>
                <p>Choose one below to drop the needle.</p>
              </>
            )}
            <div className="dock" role="group" aria-label="Stations">
              {dockStations.map((x) => (
                <button key={x.id} className={`chip ${current?.id === x.id ? "on" : ""}`} onClick={() => play(x)}>
                  <span className="chip-logo">{x.logo ? <img src={x.logo} alt="" /> : x.name[0]}</span>
                  {x.name}
                </button>
              ))}
            </div>
          </div>
          <button className="more" onClick={goToList}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 15 6-6 6 6" /></svg>
            More radio
          </button>
        </section>
        )}

        {style === "normal" && (
        <section ref={heroRef} className={`hero apple ${current ? "" : "idle"} ${!showLyrics || (!lyrics && !synced && (lyDone || !lyKey)) ? "solo" : ""}`}>
          {current && <div className="apple-bg" style={np?.cover ? { backgroundImage: `url(${proxied(np.cover)})` } : undefined} />}
          <div className="apple-left">
            <div className="apple-art"><Art cover={np?.cover} logo={current?.logo} ini={current ? current.name[0] : "♪"} /></div>
            <div className="apple-meta">
              <h2>{!current ? "Pick a station" : np?.title ? nice(np.title) : np ? "Live on air" : "Tuning in…"}</h2>
              <p>{current ? (np?.artist ? nice(np.artist) : np ? `${current.name} ${current.frequency}` : "") : "Choose one below"}</p>
              {error && <p className="err">{error}</p>}
            </div>
            <div className="apple-row">
              <div className="apple-badge"><span className={`eq ${playing ? "on" : ""}`}><i /><i /><i /><i /></span>{current ? `${playing ? "Live" : "Paused"} · ${current.name} ${current.frequency}` : "Radio Kita"}</div>
              <button className={`ly-toggle ${showLyrics ? "on" : ""}`} onClick={toggleLyrics} aria-pressed={showLyrics} title={showLyrics ? "Hide lyrics" : "Show lyrics"}>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 6h16M4 12h16M4 18h9" /></svg>
                Lyrics
              </button>
            </div>
            <div className="apple-ctrl">
              <button className="big" onClick={toggle} disabled={!current} aria-label={playing ? "Pause" : "Play"}>
                {playing ? (
                  <svg viewBox="0 0 24 24" width="34" height="34" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="34" height="34" fill="currentColor"><path d="M7 4.5v15l13-7.5z" /></svg>
                )}
              </button>
              <label className="apple-vol">
                <button onClick={() => setMuted((m) => !m)} aria-label="Mute">{muted || volume === 0 ? "🔇" : "🔊"}</button>
                <input type="range" min={0} max={1} step={0.01} value={muted ? 0 : volume} onChange={(e) => setVol(Number(e.target.value))} aria-label="Volume" style={{ ["--p" as string]: `${(muted ? 0 : volume) * 100}%` }} />
              </label>
            </div>
            <div className="dock" role="group" aria-label="Stations">
              {dockStations.map((x) => (
                <button key={x.id} className={`chip ${current?.id === x.id ? "on" : ""}`} onClick={() => play(x)}>
                  <span className="chip-logo">{x.logo ? <img src={x.logo} alt="" /> : x.name[0]}</span>
                  {x.name}
                </button>
              ))}
            </div>
          </div>
          {showLyrics && (lyrics || synced) && (
          <div className="apple-lyrics-wrap">
            {synced && (
              <div className="ly-tools">
                {startSet ? <span>Synced automatically · click a line to adjust</span> : <span>Click the line being sung to sync</span>}
                {startSet && <><button onClick={() => setOffset((o) => o - 1)} aria-label="Lyrics earlier">−1s</button><button onClick={() => setOffset((o) => o + 1)} aria-label="Lyrics later">+1s</button></>}
              </div>
            )}
            <div className="apple-lyrics" aria-label="Lyrics" ref={lyBox}>
              {synced ? synced.map((l, i) => (
                  <p key={i} className={`tap ${i === activeLine ? "cur" : i < activeLine ? "past" : ""}`} title="Click to sync here" onClick={() => {
                    songStart.current = Date.now() - (l.t - offset) * 1000;
                    manualSync.current = true;
                    setStartSet(true);
                    setActiveLine(i);
                  }}>{l.text || "♪"}</p>
                ))
                : lyrics ? lyrics.split("\n").map((l, i) => <p key={i} className={l.trim() ? "" : "gap"}>{l}</p>)
                : null}
            </div>
          </div>
          )}
          <button className="more" onClick={goToList}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 15 6-6 6 6" /></svg>
            More radio
          </button>
        </section>
        )}

        <div className="list-page">
        <div className="top" id="stations">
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

        {(
          <section className="history">
            <div className="history-head">
              <h3>Recently played</h3>
              {history.length > 0 && <button className="clear" onClick={() => setHistory([])}>Clear</button>}
            </div>
            {history.length === 0 && <p className="empty">Songs you hear will show up here.</p>}
            <ul>
              {history.map((h, i) => (
                <li key={h.at} className={i === 0 && current && np?.title && nice(np.title) === nice(h.title) ? "cur" : ""}>
                  {(() => {
                    const body = (
                      <>
                        <div className="th"><Art cover={h.cover} logo={h.logo} ini={h.ini} /></div>
                        <div className="tx">
                          <strong>{nice(h.title)}</strong>
                          <small>{h.artist ? nice(h.artist) : "Unknown artist"}{h.st ? ` · ${h.st}` : ""}</small>
                        </div>
                        <time>{i === 0 && current && np?.title && nice(np.title) === nice(h.title) ? "Now" : ago(h.at)}</time>
                      </>
                    );
                    return h.url ? <a className="row" href={h.url} target="_blank" rel="noreferrer" title="Open in Apple Music">{body}</a> : <div className="row">{body}</div>;
                  })()}
                </li>
              ))}
            </ul>
          </section>
        )}
        </div>
        </>
      </main>

      {settingsOpen && (
          <div className="modal-bg" onClick={() => setSettingsOpen(false)}>
          <section className="settings modal" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
            <button className="modal-x" onClick={() => setSettingsOpen(false)} aria-label="Close">✕</button>
            <h1>Settings</h1>
            <h3>Player style</h3>
            <div className="styles" role="radiogroup" aria-label="Player style">
              <button role="radio" aria-checked={style === "normal"} className={`style-card ${style === "normal" ? "on" : ""}`} onClick={() => chooseStyle("normal")}>
                <div className="pv pv-normal"><i /><b /><u /></div>
                <strong>Normal</strong>
                <small>Full-screen player with cover, controls and lyrics.</small>
              </button>
              <button role="radio" aria-checked={style === "vinyl"} className={`style-card ${style === "vinyl" ? "on" : ""}`} onClick={() => chooseStyle("vinyl")}>
                <div className="pv pv-vinyl"><i /><b /></div>
                <strong>Vinyl</strong>
                <small>Spinning record. Tap to play, turn to change volume.</small>
              </button>
            </div>
            <h3>Shortcuts</h3>
            <div className="keys list">
              <span><kbd>Click</kbd> record: play / pause</span>
              <span><kbd>Turn</kbd> record: volume</span>
              <span><kbd>Space</kbd> play / pause</span>
              <span><kbd>M</kbd> mute</span>
            </div>
          </section>
          </div>
      )}

      <section className="now">
        {current ? (
          <>
            <div className="cover"><Art cover={np?.cover} logo={current.logo} ini={current.name[0]} /></div>
            <div className="info">
              <small>
                {current.name} {current.frequency}
                {np?.source && np.source !== "none" ? ` · via ${np.source === "icy" ? "stream" : "fingerprint"}` : ""}
              </small>
              <h2>{np?.title ? nice(np.title) : np ? "Live on air" : "Tuning in…"}</h2>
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

      <audio preload="none" ref={audioRef} onPlay={() => setPlaying(true)} onPause={() => { setPlaying(false); drop(); }} onError={() => {
          if (!current || dropped.current) return;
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
