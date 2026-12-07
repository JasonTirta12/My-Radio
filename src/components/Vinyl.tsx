"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  label?: React.ReactNode; // centre label (album art / logo / initial)
  playing: boolean;
  volume: number; // 0..1
  muted: boolean;
  disabled?: boolean;
  onToggle: () => void;
  onVolume: (v: number) => void;
};

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const DEG_FOR_FULL = 270; // rotating the record this far goes 0 -> 100%
const R = 138; // ring radius (viewBox 300)
const C = 2 * Math.PI * R;

export default function Vinyl({ label, playing, volume, muted, disabled, onToggle, onVolume }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ last: number; moved: number; x: number; y: number } | null>(null);
  const turnRef = useRef<HTMLDivElement>(null);
  const spin = useRef(0); // record angle in degrees (spin + drag)
  const apply = () => { if (turnRef.current) turnRef.current.style.transform = `rotate(${spin.current}deg)`; };
  const [dragging, setDragging] = useState(false);
  const volRef = useRef(volume);
  volRef.current = volume;

  const angle = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
  };

  function down(e: React.PointerEvent) {
    if (disabled) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { last: angle(e), moved: 0, x: e.clientX, y: e.clientY };
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const a = angle(e);
    let delta = a - d.last;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    d.last = a;
    d.moved += Math.abs(delta) + Math.hypot(e.clientX - d.x, e.clientY - d.y) * 0;
    if (d.moved > 6) {
      setDragging(true);
      spin.current += delta;
      apply();
      onVolume(clamp(volRef.current + delta / DEG_FOR_FULL));
    }
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (d && d.moved <= 6) onToggle(); // a tap, not a turn
  }

  // Spin with requestAnimationFrame (not a CSS animation) so scrolling can never freeze it.
  useEffect(() => {
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      spin.current = (spin.current + ((now - last) / 3600) * 360) % 360;
      last = now;
      apply();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // Wheel over the record changes volume.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      onVolume(clamp(volRef.current - Math.sign(e.deltaY) * 0.05));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [onVolume]);

  function key(e: React.KeyboardEvent) {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault(); onVolume(clamp(volume + 0.05)); }
    if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault(); onVolume(clamp(volume - 0.05)); }
  }

  const shown = muted ? 0 : volume;
  return (
    <div className={`vinyl ${playing ? "playing" : ""} ${dragging ? "dragging" : ""} ${disabled ? "disabled" : ""}`}>
      <div
        ref={box}
        className="disc-wrap"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Record: tap to play or pause, turn to change volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(shown * 100)}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
      >
        <svg className="ring" viewBox="0 0 300 300" aria-hidden>
          <circle cx="150" cy="150" r={R} className="ring-bg" strokeDasharray={`${C * 0.75} ${C}`} transform="rotate(135 150 150)" />
          <circle cx="150" cy="150" r={R} className={`ring-fg ${muted ? "muted" : ""}`} strokeDasharray={`${C * 0.75 * shown} ${C}`} transform="rotate(135 150 150)" />
        </svg>

        <div className="turn" ref={turnRef}>
          <div className="disc">
            <div className="grooves" />
            <div className="shine" />
            <div className="label">{label}</div>
            <div className="hole" />
          </div>
        </div>

        <div className="hint">
          {muted ? "Muted" : `${Math.round(shown * 100)}%`}
        </div>
      </div>

      <svg className="arm" viewBox="0 0 120 240" aria-hidden>
        {/* base */}
        <circle cx="90" cy="30" r="22" fill="#f1f1ec" stroke="#cfcfc6" strokeWidth="2" />
        {/* arm: dark outline under a silver body so it reads on the black record and the white page */}
        <path d="M90 30 L90 160 L58 214" fill="none" stroke="#141414" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M90 30 L90 160 L58 214" fill="none" stroke="#e4e4dd" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        {/* headshell: yellow with a dark outline, plus the stylus */}
        <g transform="rotate(30 57 214)">
          <rect x="41" y="203" width="32" height="22" rx="5" fill="#ffd60a" stroke="#141414" strokeWidth="3" />
          <rect x="53" y="224" width="8" height="8" rx="2" fill="#141414" />
        </g>
        <circle cx="90" cy="30" r="9" fill="#141414" />
        <circle cx="90" cy="30" r="3.5" fill="#ffd60a" />
        {/* counterweight */}
        <rect x="103" y="10" width="10" height="38" rx="5" fill="#141414" />
        <circle className="tip" cx="57" cy="219" r="1.5" fill="none" />
      </svg>
    </div>
  );
}
