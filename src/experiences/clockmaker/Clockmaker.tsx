import { useMemo, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import { generatePuzzle, clockmakerFact, type Gear } from "./data";
import styles from "./Clockmaker.module.css";

function gearPath(teeth: number, rOuter: number, rInner: number) {
  // a real toothed outline: each tooth is a trapezoid
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    const p = (ang: number, r: number) => `${(50 + Math.cos(ang) * r).toFixed(2)},${(50 + Math.sin(ang) * r).toFixed(2)}`;
    pts.push(p(a - step * 0.5, rInner), p(a - step * 0.26, rOuter), p(a + step * 0.26, rOuter), p(a + step * 0.5, rInner));
  }
  return pts.join(" ");
}

function GearDial({ gear, position }: { gear: Gear; position: number }) {
  const aligned = position === gear.target;
  const angle = (position / gear.teeth) * 360;
  const targetAngle = (gear.target / gear.teeth) * 360;
  const id = `g${gear.teeth}-${gear.target}-${gear.step}`;

  return (
    <div className={styles.gear}>
      <svg viewBox="0 0 100 100" className={styles.gearSvg}>
        <defs>
          <radialGradient id={`${id}-brass`} cx="35%" cy="30%" r="80%">
            <stop offset="0" stopColor="#f0d392" />
            <stop offset="0.45" stopColor="#b98a3c" />
            <stop offset="1" stopColor="#5e4018" />
          </radialGradient>
          <radialGradient id={`${id}-face`} cx="50%" cy="50%" r="60%">
            <stop offset="0" stopColor="#1f180e" />
            <stop offset="1" stopColor="#0d0a05" />
          </radialGradient>
          <filter id={`${id}-sh`} x="-20%" y="-20%" width="140%" height="150%">
            <feDropShadow dx="0" dy="2.5" stdDeviation="2.4" floodColor="#000" floodOpacity="0.6" />
          </filter>
        </defs>
        <g filter={`url(#${id}-sh)`}>
          <polygon points={gearPath(gear.teeth * 2, 48, 42.5)} fill={`url(#${id}-brass)`} stroke="#3a2a10" strokeWidth="0.6" />
        </g>
        <circle cx="50" cy="50" r="38" fill={`url(#${id}-face)`} stroke="#8a6a30" strokeWidth="1.2" />
        <circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,230,170,0.18)" strokeWidth="0.6" strokeDasharray="1 2.2" />
        {Array.from({ length: gear.teeth }).map((_, i) => {
          const a = ((i / gear.teeth) * 360 - 90) * (Math.PI / 180);
          const isTarget = i === gear.target;
          return (
            <g key={i}>
              <line
                x1={50 + Math.cos(a) * (isTarget ? 29 : 32)}
                y1={50 + Math.sin(a) * (isTarget ? 29 : 32)}
                x2={50 + Math.cos(a) * 36}
                y2={50 + Math.sin(a) * 36}
                stroke={isTarget ? "#ffd978" : "#7a6238"}
                strokeWidth={isTarget ? 2.6 : 1.2}
                strokeLinecap="round"
              />
              {isTarget && <circle cx={50 + Math.cos(a) * 26} cy={50 + Math.sin(a) * 26} r="1.6" fill="#ffd978" />}
            </g>
          );
        })}
        <g className={styles.hand} style={{ transform: `rotate(${angle - 90}deg)` }}>
          <polygon points="50,47.6 80,49.3 83,50 80,50.7 50,52.4" fill={aligned ? "#8fd18a" : "#d9a95a"} stroke="rgba(0,0,0,0.5)" strokeWidth="0.4" />
          <polygon points="50,48.6 36,49.4 36,50.6 50,51.4" fill={aligned ? "#6fb06a" : "#a8782f"} />
        </g>
        <circle cx="50" cy="50" r="5" fill={`url(#${id}-brass)`} stroke="#2a1d0a" strokeWidth="0.8" />
        <circle cx="50" cy="50" r="1.8" fill={aligned ? "#b7efae" : "#2a1d0a"} />
        {aligned && <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(143,209,138,0.55)" strokeWidth="1.2" />}
      </svg>
      <span className={styles.gearLabel}>
        {gear.teeth} teeth · target at {Math.round(targetAngle)}°
      </span>
    </div>
  );
}

export function Clockmaker() {
  const [level, setLevel] = useState(1);
  const puzzle = useMemo(() => generatePuzzle(level), [level]);
  const [k, setK] = useState(0);

  const positions = puzzle.gears.map((g) => ((k * g.step) % g.teeth + g.teeth) % g.teeth);
  const solved = puzzle.gears.every((g, i) => positions[i] === g.target);

  function turn(delta: number) {
    if (solved) return;
    setK((v) => Math.max(0, v + delta));
  }

  function nextClock() {
    setLevel((l) => l + 1);
    setK(0);
  }

  return (
    <ExperienceLayout
      title="The Clockmaker"
      category="Game"
      accent="#B88A45"
      background="#100c07"
    >
      <div className={styles.stage}>
        <div className={styles.levelBadge}>Clock {level}</div>
        <p className={styles.hint}>
          One key drives every gear in this train, each at its own fixed
          ratio. You can't set a gear directly — only find the turn count
          where all of them land on their mark at once.
        </p>

        <div className={styles.gearRow}>
          {puzzle.gears.map((g, i) => (
            <GearDial key={g.id} gear={g} position={positions[i]} />
          ))}
        </div>

        <div className={styles.controls}>
          <button type="button" className={styles.turnButton} onClick={() => turn(-1)} disabled={solved || k === 0}>
            ↺ Back
          </button>
          <span className={styles.turnCount}>{k} turns</span>
          <button type="button" className={styles.turnButton} onClick={() => turn(1)} disabled={solved}>
            Turn ↻
          </button>
          <button type="button" className={styles.turnButton} onClick={() => turn(5)} disabled={solved}>
            Turn ×5
          </button>
        </div>

        {solved && (
          <div className={styles.completePanel} role="status">
            <div className={styles.completeCard}>
              <div className={styles.completeTitle}>Every gear finds its mark.</div>
              <p className={styles.completeFact}>{clockmakerFact}</p>
              <button type="button" className={styles.nextButton} onClick={nextClock}>
                Restore the next clock →
              </button>
            </div>
          </div>
        )}
      </div>
    </ExperienceLayout>
  );
}
