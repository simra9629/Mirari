import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import styles from "./TheClock.module.css";

type Era = "shadow" | "water" | "mechanical" | "digital";

const ERAS: { id: Era; label: string; caption: string; accent: string }[] = [
  {
    id: "shadow",
    label: "Shadow",
    caption: "A stick, the sun, and nothing else. The oldest clock there is.",
    accent: "#e5a95d",
  },
  {
    id: "water",
    label: "Water Clock",
    caption: "However carefully you keep the flow steady, an hour still takes an hour.",
    accent: "#4f91b6",
  },
  {
    id: "mechanical",
    label: "Mechanical",
    caption: "Gears turning at fixed ratios — the first clock that didn't need the sky.",
    accent: "#b88a45",
  },
  {
    id: "digital",
    label: "Digital",
    caption: "Precise. Characterless. It doesn't teach you anything the others didn't.",
    accent: "#8fa6c9",
  },
];

function formatClock(minutes: number, style: "12h" | "24h"): string {
  const m = ((Math.floor(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  if (style === "24h") {
    return `${String(h24).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${period}`;
}

export function TheClock() {
  const [minutes, setMinutes] = useState(9 * 60);
  const [era, setEra] = useState<Era>("shadow");
  const [playing, setPlaying] = useState(false);
  const minutesRef = useRef(minutes);
  useEffect(() => {
    minutesRef.current = minutes;
  }, [minutes]);
  const reducedMotion = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    function tick(t: number) {
      const dt = (t - last) / 1000;
      last = t;
      const rate = reducedMotion.current ? 8 : 5; // simulated minutes per real second
      minutesRef.current = (minutesRef.current + dt * rate) % 1440;
      setMinutes(minutesRef.current);
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const hourFrac = minutes / 60; // 0..24
  const current = ERAS.find((e) => e.id === era)!;

  // Shared solar model, used only by the shadow view.
  const daylight = hourFrac > 6 && hourFrac < 18;
  const altitude = daylight ? Math.sin(((hourFrac - 6) / 12) * Math.PI) * 78 + 4 : 0;
  const stickHeight = 90;
  const shadowLength = daylight
    ? Math.min(220, stickHeight / Math.tan((Math.max(altitude, 4) * Math.PI) / 180))
    : 0;
  const shadowDir = hourFrac < 12 ? -1 : 1;

  const minuteOfHour = minutes % 60;
  const waterFraction = 1 - minuteOfHour / 60;

  const hourAngle = ((hourFrac % 12) / 12) * 360;
  const minuteAngle = (minuteOfHour / 60) * 360;
  const secondFraction = minutes - Math.floor(minutes);
  const secondAngle = secondFraction * 360;

  return (
    <ExperienceLayout title="The Clock" category="History & Culture" accent={current.accent} background="#0b0f18">
      <div className={styles.stage} style={{ "--clock-accent": current.accent } as React.CSSProperties}>
        <div className={styles.eraTabs}>
          {ERAS.map((e) => (
            <button
              key={e.id}
              type="button"
              className={`${styles.eraTab} ${era === e.id ? styles.eraTabActive : ""}`}
              onClick={() => setEra(e.id)}
            >
              {e.label}
            </button>
          ))}
        </div>

        <div className={styles.display}>
          {era === "shadow" && (
            <svg viewBox="0 0 300 220" className={styles.svg}>
              <defs>
                <linearGradient id="sh-sky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={daylight ? "#2a4a7a" : "#05070e"} />
                  <stop offset="1" stopColor={daylight ? "#e6b27a" : "#10131f"} />
                </linearGradient>
                <linearGradient id="sh-ground" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#8a7050" />
                  <stop offset="1" stopColor="#4a3a28" />
                </linearGradient>
                <linearGradient id="sh-stick" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor="#e8cfa0" />
                  <stop offset="1" stopColor="#8c6c40" />
                </linearGradient>
                <filter id="sh-blur"><feGaussianBlur stdDeviation="1.6" /></filter>
                <radialGradient id="sh-sun" cx="50%" cy="50%" r="50%">
                  <stop offset="0" stopColor="#fff3c8" stopOpacity="1" />
                  <stop offset="0.35" stopColor="#ffc46b" stopOpacity="0.55" />
                  <stop offset="1" stopColor="#ffb24d" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="300" height="170" fill="url(#sh-sky)" />
              {!daylight && Array.from({ length: 28 }).map((_, i) => (
                <circle key={i} cx={(i * 97) % 300} cy={(i * 53) % 150} r={i % 5 === 0 ? 1.3 : 0.8} fill="#dfe6ff" opacity={0.5 + (i % 3) * 0.15} />
              ))}
              <rect x="0" y="170" width="300" height="50" fill="url(#sh-ground)" />
              <rect x="70" y="166" width="160" height="10" rx="3" fill="#a89070" />
              <rect x="70" y="166" width="160" height="2" rx="1" fill="#d2bd9c" opacity="0.6" />
              {daylight && (
                <circle
                  cx={150 - shadowDir * Math.cos((altitude * Math.PI) / 180) * 110}
                  cy={170 - Math.sin((altitude * Math.PI) / 180) * 110 - 20}
                  r={46}
                  fill="url(#sh-sun)"
                />
              )}
              {daylight && (
                <line
                  x1="150"
                  y1="170"
                  x2={150 + shadowDir * shadowLength}
                  y2="170"
                  stroke="rgba(10,6,0,0.55)"
                  strokeWidth={9}
                  strokeLinecap="round"
                  filter="url(#sh-blur)"
                />
              )}
              <line x1="150" y1="170" x2="150" y2={170 - stickHeight} stroke="url(#sh-stick)" strokeWidth={6} strokeLinecap="round" />
              <circle cx="150" cy={170 - stickHeight} r="3.6" fill="#f0dcae" />
              {daylight && (
                <circle
                  cx={150 - shadowDir * Math.cos((altitude * Math.PI) / 180) * 110}
                  cy={170 - Math.sin((altitude * Math.PI) / 180) * 110 - 20}
                  r={11}
                  fill="#ffe3a0"
                />
              )}
            </svg>
          )}

          {era === "water" && (
            <svg viewBox="0 0 200 260" className={styles.svg}>
              <defs>
                <linearGradient id="wt-water" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#7fc4e6" />
                  <stop offset="1" stopColor="#2b6a92" />
                </linearGradient>
                <linearGradient id="wt-glass" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
                  <stop offset="0.2" stopColor="#fff" stopOpacity="0.04" />
                  <stop offset="1" stopColor="#fff" stopOpacity="0.12" />
                </linearGradient>
                <clipPath id="vessel-clip">
                  <path d="M60 20 H140 L150 240 H50 Z" />
                </clipPath>
              </defs>
              <ellipse cx="100" cy="246" rx="62" ry="6" fill="rgba(0,0,0,0.35)" />
              <path d="M60 20 H140 L150 240 H50 Z" fill="rgba(160,200,230,0.06)" />
              <g clipPath="url(#vessel-clip)">
                <rect x="45" y={20 + (240 - 20) * (1 - waterFraction)} width="110" height={(240 - 20) * waterFraction} fill="url(#wt-water)" />
                <path
                  d={`M40 ${20 + 220 * (1 - waterFraction)} q15 -5 30 0 t30 0 t30 0 t30 0 V ${20 + 220 * (1 - waterFraction) + 6} H40 Z`}
                  fill="#b6e4f6"
                  opacity="0.55"
                />
                {waterFraction > 0.04 && (
                  <>
                    <circle cx="82" cy={230 - 220 * waterFraction * 0.2} r="2.4" fill="#fff" opacity="0.35" />
                    <circle cx="118" cy={228 - 220 * waterFraction * 0.5} r="1.8" fill="#fff" opacity="0.3" />
                  </>
                )}
              </g>
              <path d="M60 20 H140 L150 240 H50 Z" fill="url(#wt-glass)" />
              <path d="M60 20 H140 L150 240 H50 Z" fill="none" stroke="#a9c4e2" strokeWidth={2.4} strokeLinejoin="round" />
              <rect x="86" y="6" width="28" height="9" rx="3" fill="#b88a45" />
              <rect x="97" y="15" width="6" height={waterFraction < 1 ? 5 : 0} fill="#7fc4e6" />
              {Array.from({ length: 11 }).map((_, i) => (
                <line
                  key={i}
                  x1="150"
                  y1={20 + ((i + 1) / 12) * 220}
                  x2={(i + 1) % 3 === 0 ? 162 : 157}
                  y2={20 + ((i + 1) / 12) * 220}
                  stroke="#c8a877"
                  strokeWidth={1.5}
                />
              ))}
            </svg>
          )}

          {era === "mechanical" && (
            <svg viewBox="0 0 220 220" className={styles.svg}>
              <defs>
                <radialGradient id="mc-face" cx="40%" cy="35%" r="80%">
                  <stop offset="0" stopColor="#2c2634" />
                  <stop offset="1" stopColor="#0f0c14" />
                </radialGradient>
                <linearGradient id="mc-bezel" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#f0d392" />
                  <stop offset="0.5" stopColor="#a47a35" />
                  <stop offset="1" stopColor="#5e4018" />
                </linearGradient>
                <filter id="mc-sh"><feDropShadow dx="1.5" dy="2.5" stdDeviation="1.6" floodColor="#000" floodOpacity="0.6" /></filter>
              </defs>
              <circle cx="110" cy="112" r="104" fill="rgba(0,0,0,0.35)" />
              <circle cx="110" cy="110" r="104" fill="url(#mc-bezel)" />
              <circle cx="110" cy="110" r="97" fill="url(#mc-face)" stroke="#2a1d0a" strokeWidth={1.5} />
              {Array.from({ length: 60 }).map((_, i) => {
                const a = (i / 60) * Math.PI * 2;
                const major = i % 5 === 0;
                return (
                  <line
                    key={i}
                    x1={110 + Math.sin(a) * (major ? 82 : 88)}
                    y1={110 - Math.cos(a) * (major ? 82 : 88)}
                    x2={110 + Math.sin(a) * 92}
                    y2={110 - Math.cos(a) * 92}
                    stroke={major ? "#f0e6cc" : "rgba(240,230,204,0.4)"}
                    strokeWidth={major ? 2.6 : 1}
                  />
                );
              })}
              {[12, 3, 6, 9].map((n) => {
                const a = ((n % 12) / 12) * Math.PI * 2;
                return (
                  <text key={n} x={110 + Math.sin(a) * 68} y={110 - Math.cos(a) * 68 + 5} textAnchor="middle" fontSize="15" fill="#e8dcc0" fontFamily="Georgia, serif">
                    {n}
                  </text>
                );
              })}
              <g filter="url(#mc-sh)">
                <polygon
                  points="-4,6 -2.2,-46 0,-52 2.2,-46 4,6"
                  transform={`translate(110 110) rotate(${hourAngle})`}
                  fill="#efe6cf"
                />
                <polygon
                  points="-3,8 -1.6,-70 0,-76 1.6,-70 3,8"
                  transform={`translate(110 110) rotate(${minuteAngle})`}
                  fill="#efe6cf"
                />
              </g>
              <line
                x1={110 - Math.sin((secondAngle * Math.PI) / 180) * 16}
                y1={110 + Math.cos((secondAngle * Math.PI) / 180) * 16}
                x2={110 + Math.sin((secondAngle * Math.PI) / 180) * 82}
                y2={110 - Math.cos((secondAngle * Math.PI) / 180) * 82}
                stroke="#d8584c" strokeWidth={1.3}
              />
              <circle cx="110" cy="110" r="5.5" fill="url(#mc-bezel)" />
              <circle cx="110" cy="110" r="2" fill="#d8584c" />
              <path d="M30 70 A 96 96 0 0 1 120 16" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={5} strokeLinecap="round" />
            </svg>
          )}

          {era === "digital" && (
            <div className={styles.digital}>{formatClock(minutes, "24h")}</div>
          )}
        </div>

        <p className={styles.caption}>{current.caption}</p>

        <div className={styles.timeControls}>
          <button
            type="button"
            className={styles.playButton}
            onClick={() => setPlaying((p) => !p)}
            aria-pressed={playing}
          >
            {playing ? "Pause" : "Let time pass"}
          </button>
          <input
            type="range"
            className={styles.slider}
            min={0}
            max={1439}
            step={1}
            value={Math.floor(minutes)}
            onChange={(e) => {
              setPlaying(false);
              setMinutes(parseFloat(e.target.value));
            }}
            aria-label="Time of day"
          />
          <span className={styles.timeReadout}>{formatClock(minutes, "12h")}</span>
        </div>
      </div>
    </ExperienceLayout>
  );
}
