"use client";

import { useEffect, useRef, useState } from "react";
import type { Station } from "@/lib/stations";

type NowPlaying = {
  artist: string | null;
  title: string | null;
  album?: string;
  cover?: string;
  source: "icy" | "fingerprint" | "none";
};

export default function Player({ stations }: { stations: Station[] }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState<Station | null>(null);
  const [playing, setPlaying] = useState(false);
  const [np, setNp] = useState<NowPlaying | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  function play(s: Station) {
    setError(null);
    setNp(null);
    setHistory([]);
    setCurrent(s);
    const a = audioRef.current!;
    a.src = `/api/stream/${s.id}`;
    a.play().catch(() => setError("Could not start the stream. Is the stream URL set?"));
  }

  function toggle() {
    const a = audioRef.current;
    if (!a || !current) return;
    if (a.paused) a.play();
    else a.pause();
  }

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
          setHistory((h) => (h[0] === line ? h : [line, ...h].slice(0, 8)));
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
      artwork: np?.cover ? [{ src: np.cover, sizes: "400x400" }] : [],
    });
  }, [current, np]);

  return (
    <main className="wrap">
      <header>
        <h1>Radio Jakarta</h1>
        <p>Live stations with song detection</p>
      </header>

      <section className="grid">
        {stations.map((s) => (
          <button key={s.id} className={`card ${current?.id === s.id ? "active" : ""}`} onClick={() => play(s)}>
            <strong>{s.name}</strong>
            <span>{s.frequency}</span>
            <small>{s.genre}</small>
          </button>
        ))}
      </section>

      <section className="now">
        {current ? (
          <>
            <div className="cover">{np?.cover ? <img src={np.cover} alt="" /> : <span>♪</span>}</div>
            <div className="info">
              <small>
                {current.name} {current.frequency}
                {np?.source && np.source !== "none" ? ` · via ${np.source === "icy" ? "stream" : "fingerprint"}` : ""}
              </small>
              <h2>{np?.title ?? (np ? "Song not detected" : "Detecting…")}</h2>
              <p>{np?.artist ?? ""}</p>
              {error && <p className="err">{error}</p>}
            </div>
            <button className="toggle" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
              {playing ? "❚❚" : "▶"}
            </button>
          </>
        ) : (
          <p>Pick a station to start listening.</p>
        )}
      </section>

      {history.length > 0 && (
        <section className="history">
          <h3>Recently played</h3>
          <ul>{history.map((h, i) => <li key={i}>{h}</li>)}</ul>
        </section>
      )}

      <audio ref={audioRef} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setError("Stream error.")} />
    </main>
  );
}
