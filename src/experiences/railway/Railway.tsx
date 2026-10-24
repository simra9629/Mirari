import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import { TOWN_NAMES, RAIL_FACTS, cellRandom } from "./data";
import styles from "./Railway.module.css";

interface Piece {
  x: number;
  y: number;
  heading: number;
}

const DIRS = [
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: -1 },
];

type TurnOption = { delta: -1 | 0 | 1; label: string };
const ALL_OPTIONS: TurnOption[] = [
  { delta: -1, label: "Curve left" },
  { delta: 0, label: "Straight" },
  { delta: 1, label: "Curve right" },
];

function pickTwo(): TurnOption[] {
  const shuffled = [...ALL_OPTIONS].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, 2);
}

function shuffledBag<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const MILESTONE_INTERVAL = 6;

export function Railway() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [track, setTrack] = useState<Piece[]>([{ x: 0, y: 0, heading: 0 }]);
  const [choices, setChoices] = useState<TurnOption[]>(pickTwo);
  const [milestone, setMilestone] = useState<{ town: string; fact: string } | null>(null);

  const townBag = useRef<string[]>([]);
  const factBag = useRef<string[]>([]);

  function place(delta: -1 | 0 | 1) {
    if (milestone) return;
    setTrack((prev) => {
      const last = prev[prev.length - 1];
      const heading = ((last.heading + delta) % 4 + 4) % 4;
      const dir = DIRS[heading];
      const next = [...prev, { x: last.x + dir.dx, y: last.y + dir.dy, heading }];
      const placedCount = next.length - 1;
      if (placedCount > 0 && placedCount % MILESTONE_INTERVAL === 0) {
        if (townBag.current.length === 0) townBag.current = shuffledBag(TOWN_NAMES);
        if (factBag.current.length === 0) factBag.current = shuffledBag(RAIL_FACTS);
        setMilestone({ town: townBag.current.pop()!, fact: factBag.current.pop()! });
      }
      return next;
    });
    setChoices(pickTwo());
  }

  function continueBuilding() {
    setMilestone(null);
  }

  useEffect(() => {
    const canvasRaw = canvasRef.current;
    if (!canvasRaw) return;
    const canvas = canvasRaw as HTMLCanvasElement;
    const ctxRaw = canvas.getContext("2d");
    if (!ctxRaw) return;
    const ctx = ctxRaw as CanvasRenderingContext2D;

    let width = 0;
    let height = 0;
    let raf = 0;
    const cellSize = 44;

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw() {
      const last = track[track.length - 1];
      const camX = width * 0.5;
      const camY = height * 0.6;

      const now = performance.now();
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, "#1b2a1c");
      sky.addColorStop(1, "#0f1a11");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      function toScreen(x: number, y: number) {
        return { sx: camX + (x - last.x) * cellSize, sy: camY + (y - last.y) * cellSize };
      }

      // meadow: patchwork tint per cell, then trees, rocks, flowers and the odd pond
      const viewCells = Math.ceil(Math.max(width, height) / cellSize / 2) + 2;
      for (let dx = -viewCells; dx <= viewCells; dx++) {
        for (let dy = -viewCells; dy <= viewCells; dy++) {
          const wx = last.x + dx;
          const wy = last.y + dy;
          const { sx, sy } = toScreen(wx, wy);
          if (sx < -cellSize || sx > width + cellSize || sy < -cellSize || sy > height + cellSize) continue;
          const patch = cellRandom(Math.floor(wx / 3), Math.floor(wy / 3));
          const tint = cellRandom(wx + 91, wy - 17);
          ctx.fillStyle = `rgb(${34 + patch * 16 + tint * 6},${60 + patch * 26 + tint * 8},${36 + patch * 10})`;
          ctx.fillRect(sx - cellSize / 2, sy - cellSize / 2, cellSize + 1, cellSize + 1);
        }
      }
      for (let dx = -viewCells; dx <= viewCells; dx++) {
        for (let dy = -viewCells; dy <= viewCells; dy++) {
          const wx = last.x + dx;
          const wy = last.y + dy;
          const { sx, sy } = toScreen(wx, wy);
          if (sx < -30 || sx > width + 30 || sy < -30 || sy > height + 30) continue;
          const r = cellRandom(wx, wy);
          const pond = cellRandom(Math.floor(wx / 4) + 500, Math.floor(wy / 4) - 500);
          if (pond > 0.9 && r < 0.6) {
            ctx.fillStyle = "rgba(70, 120, 150, 0.55)";
            ctx.beginPath(); ctx.ellipse(sx, sy, cellSize * 0.55, cellSize * 0.4, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = "rgba(190, 225, 240, 0.25)";
            ctx.beginPath(); ctx.ellipse(sx - 3, sy - 2, cellSize * 0.25, cellSize * 0.12, 0, 0, Math.PI * 2); ctx.stroke();
            continue;
          }
          if (r < 0.1) {
            const sway = Math.sin(now / 1200 + wx + wy) * 0.8;
            ctx.fillStyle = "rgba(0,0,0,0.25)";
            ctx.beginPath(); ctx.ellipse(sx + 4, sy + 9, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#4a3320";
            ctx.fillRect(sx - 1.5, sy + 1, 3, 8);
            const tg = ctx.createRadialGradient(sx - 3 + sway, sy - 8, 1, sx + sway, sy - 4, 12);
            tg.addColorStop(0, "#7fbf6a");
            tg.addColorStop(1, "#2c6a3a");
            ctx.fillStyle = tg;
            ctx.beginPath(); ctx.arc(sx + sway, sy - 4, 10 + r * 20, 0, Math.PI * 2); ctx.fill();
          } else if (r > 0.97) {
            ctx.fillStyle = "rgba(0,0,0,0.25)";
            ctx.beginPath(); ctx.ellipse(sx + 2, sy + 4, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#7c8088";
            ctx.beginPath(); ctx.ellipse(sx, sy, 8, 5.5, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "rgba(255,255,255,0.18)";
            ctx.beginPath(); ctx.ellipse(sx - 2, sy - 2, 4, 2, 0, 0, Math.PI * 2); ctx.fill();
          } else if (r > 0.88 && r < 0.9) {
            ctx.fillStyle = r > 0.89 ? "#f4c8d8" : "#f6e58a";
            for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(sx + k * 5 - 5, sy + (k % 2) * 4, 1.8, 0, Math.PI * 2); ctx.fill(); }
          }
        }
      }

      // Track: gravel bed, sleepers, then two steel rails (a wide steel stroke with a narrower bed stroke inside it)
      const path = () => {
        ctx.beginPath();
        track.forEach((p, i) => {
          const { sx, sy } = toScreen(p.x, p.y);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
      };
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(0,0,0,0.3)";
      ctx.lineWidth = 20;
      path(); ctx.stroke();
      ctx.strokeStyle = "#6f655c";
      ctx.lineWidth = 17;
      path(); ctx.stroke();
      ctx.strokeStyle = "#8a7e72";
      ctx.lineWidth = 14;
      path(); ctx.stroke();
      ctx.strokeStyle = "#4a3828";
      ctx.lineWidth = 3;
      ctx.lineCap = "butt";
      for (let i = 1; i < track.length; i++) {
        const a = toScreen(track[i - 1].x, track[i - 1].y);
        const b = toScreen(track[i].x, track[i].y);
        const dx = b.sx - a.sx;
        const dy = b.sy - a.sy;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const ties = 5;
        for (let t = 0; t < ties; t++) {
          const px = a.sx + (dx * (t + 0.5)) / ties;
          const py = a.sy + (dy * (t + 0.5)) / ties;
          ctx.beginPath();
          ctx.moveTo(px - nx * 8.5, py - ny * 8.5);
          ctx.lineTo(px + nx * 8.5, py + ny * 8.5);
          ctx.stroke();
        }
      }
      ctx.lineCap = "round";
      ctx.strokeStyle = "#c9ced6";
      ctx.lineWidth = 8;
      path(); ctx.stroke();
      ctx.strokeStyle = "#7c705f";
      ctx.lineWidth = 5.4;
      path(); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 1;
      path(); ctx.stroke();

      // Start marker: a small station platform and flag
      const startScreen = toScreen(track[0].x, track[0].y);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fillRect(startScreen.sx - 11, startScreen.sy - 21, 24, 14);
      ctx.fillStyle = "#b9a27c";
      ctx.fillRect(startScreen.sx - 12, startScreen.sy - 24, 24, 14);
      ctx.fillStyle = "#a43c3a";
      ctx.beginPath(); ctx.moveTo(startScreen.sx - 14, startScreen.sy - 24); ctx.lineTo(startScreen.sx, startScreen.sy - 33); ctx.lineTo(startScreen.sx + 14, startScreen.sy - 24); ctx.closePath(); ctx.fill();

      // Locomotive at the frontier, pointing along the last stretch of track
      const prev = track.length > 1 ? track[track.length - 2] : { x: last.x - 1, y: last.y };
      const heading = Math.atan2(last.y - prev.y, last.x - prev.x);
      for (let i = 0; i < 5; i++) {
        const ph = ((now / 1600) + i / 5) % 1;
        ctx.fillStyle = `rgba(215, 215, 220, ${0.4 * (1 - ph)})`;
        ctx.beginPath();
        ctx.arc(camX - Math.cos(heading) * 8 + Math.sin(i * 7) * 4, camY - 12 - ph * 34, 4 + ph * 9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(camX, camY);
      ctx.rotate(heading);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fillRect(-14, -5, 28, 12);
      ctx.fillStyle = "#2f3138";
      ctx.fillRect(-15, -6, 30, 12);
      ctx.fillStyle = "#c54c4b";
      ctx.fillRect(-15, -5, 18, 10);
      ctx.fillStyle = "#e0d9cf";
      ctx.fillRect(3, -4, 11, 8);
      ctx.fillStyle = "#f6d98a";
      ctx.fillRect(13, -2, 3, 4);
      ctx.fillStyle = "#1d1f24";
      ctx.fillRect(7, -7, 4, 3);
      ctx.globalCompositeOperation = "lighter";
      const hl = ctx.createRadialGradient(16, 0, 0, 16, 0, 34);
      hl.addColorStop(0, "rgba(255, 235, 170, 0.5)");
      hl.addColorStop(1, "rgba(255, 235, 170, 0)");
      ctx.fillStyle = hl;
      ctx.beginPath(); ctx.moveTo(14, -2); ctx.arc(14, 0, 40, -0.35, 0.35); ctx.closePath(); ctx.fill();
      ctx.restore();

      raf = requestAnimationFrame(draw);
    }

    resize();
    raf = requestAnimationFrame(draw);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [track]);

  const placedCount = track.length - 1;

  return (
    <ExperienceLayout title="The Railway" category="Game" accent="#C64C4B" background="#0c1710">
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} />
        <div className={styles.milestoneBadge}>{placedCount} miles of track laid</div>
        <div className={styles.hud}>
          <div className={styles.hudEyebrow}>Build as you go</div>
          <p className={styles.hudPrompt}>
            Pick the next stretch of track. There's no fixed destination —
            just the next town, and the one after that.
          </p>
        </div>

        {!milestone && (
          <div className={styles.choiceRow}>
            {choices.map((opt) => (
              <button key={opt.label} type="button" className={styles.choiceButton} onClick={() => place(opt.delta)}>
                <span className={styles.choiceLabel}>{opt.label}</span>
              </button>
            ))}
          </div>
        )}

        {milestone && (
          <div className={styles.completePanel} role="status">
            <div className={styles.completeCard}>
              <div className={styles.completeTitle}>You've reached {milestone.town}.</div>
              <p className={styles.completeFact}>{milestone.fact}</p>
              <button type="button" className={styles.nextButton} onClick={continueBuilding}>
                Keep building →
              </button>
            </div>
          </div>
        )}
      </div>
    </ExperienceLayout>
  );
}
