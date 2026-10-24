import { useEffect, useMemo, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import { generateLightCurve, planetHunterFacts } from "./data";
import styles from "./PlanetHunter.module.css";

export function PlanetHunter() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [level, setLevel] = useState(1);
  const curve = useMemo(() => generateLightCurve(level), [level]);
  const [confirmed, setConfirmed] = useState<Set<number>>(new Set());
  const [missId, setMissId] = useState<number | null>(null);

  useEffect(() => {
    setConfirmed(new Set());
    setMissId(null);
  }, [curve]);

  const complete = confirmed.size === curve.transitCenters.length;

  useEffect(() => {
    const canvasRaw = canvasRef.current;
    if (!canvasRaw) return;
    const canvas = canvasRaw as HTMLCanvasElement;
    const ctxRaw = canvas.getContext("2d");
    if (!ctxRaw) return;
    const ctx = ctxRaw as CanvasRenderingContext2D;

    let width = 0;
    let height = 0;
    const minV = 1 - 0.09;
    const maxV = 1 + 0.03;

    function toY(v: number) {
      return height - ((v - minV) / (maxV - minV)) * height;
    }
    function toX(i: number) {
      return (i / (curve.samples.length - 1)) * width;
    }

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    let hoverX: number | null = null;

    function draw() {
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, "#0d1530");
      bg.addColorStop(1, "#070b1a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // graph paper: fine and major grid, and a brightness scale down the side
      ctx.lineWidth = 1;
      for (let i = 0; i <= 40; i++) {
        const x = (i / 40) * width;
        ctx.strokeStyle = i % 5 === 0 ? "rgba(140, 170, 230, 0.12)" : "rgba(140, 170, 230, 0.04)";
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
      }
      for (let i = 0; i <= 12; i++) {
        const y = (i / 12) * height;
        ctx.strokeStyle = i % 3 === 0 ? "rgba(140, 170, 230, 0.12)" : "rgba(140, 170, 230, 0.04)";
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
      }
      ctx.font = "10px 'IBM Plex Mono', monospace";
      ctx.fillStyle = "rgba(160, 185, 230, 0.45)";
      for (const v of [0.94, 0.97, 1.0]) ctx.fillText(v.toFixed(2), 8, toY(v) - 4);
      ctx.fillText("brightness", 8, 14);
      ctx.textAlign = "right";
      ctx.fillText("time →", width - 8, height - 8);
      ctx.textAlign = "left";

      // baseline
      ctx.strokeStyle = "rgba(166, 188, 224, 0.28)";
      ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(0, toY(1)); ctx.lineTo(width, toY(1)); ctx.stroke();
      ctx.setLineDash([]);

      // confirmed transit highlight bands
      for (const c of curve.transitCenters) {
        if (!confirmed.has(c)) continue;
        const x0 = toX(c - curve.tolerance), x1 = toX(c + curve.tolerance);
        const g = ctx.createLinearGradient(0, 0, 0, height);
        g.addColorStop(0, "rgba(143, 209, 138, 0.02)");
        g.addColorStop(1, "rgba(143, 209, 138, 0.2)");
        ctx.fillStyle = g;
        ctx.fillRect(x0, 0, x1 - x0, height);
        ctx.strokeStyle = "rgba(143, 209, 138, 0.5)";
        ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0, height); ctx.moveTo(x1, 0); ctx.lineTo(x1, height); ctx.stroke();
      }
      if (missId !== null) {
        ctx.fillStyle = "rgba(230, 100, 100, 0.16)";
        ctx.fillRect(toX(missId - curve.tolerance), 0, toX(missId + curve.tolerance) - toX(missId - curve.tolerance), height);
      }

      // hover guide, so lining up a dip with the others is easier
      if (hoverX !== null) {
        ctx.strokeStyle = "rgba(200, 220, 255, 0.25)";
        ctx.beginPath(); ctx.moveTo(hoverX, 0); ctx.lineTo(hoverX, height); ctx.stroke();
      }

      // light curve: a soft fill below it, a glow pass, then the crisp line
      ctx.beginPath();
      curve.samples.forEach((v, i) => { const x = toX(i), y = toY(v); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      ctx.lineTo(width, height); ctx.lineTo(0, height); ctx.closePath();
      const fill = ctx.createLinearGradient(0, 0, 0, height);
      fill.addColorStop(0, "rgba(95, 155, 255, 0.16)");
      fill.addColorStop(1, "rgba(95, 155, 255, 0)");
      ctx.fillStyle = fill;
      ctx.fill();
      for (const [lw, col] of [[5, "rgba(95,155,255,0.12)"], [1.6, "#8fb8ff"]] as [number, string][]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.lineJoin = "round";
        ctx.beginPath();
        curve.samples.forEach((v, i) => { const x = toX(i), y = toY(v); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
        ctx.stroke();
      }

      for (const c of curve.transitCenters) {
        if (!confirmed.has(c)) continue;
        const x = toX(c), y = toY(curve.samples[c]);
        const gl = ctx.createRadialGradient(x, y, 0, x, y, 16);
        gl.addColorStop(0, "rgba(143, 209, 138, 0.6)");
        gl.addColorStop(1, "rgba(143, 209, 138, 0)");
        ctx.fillStyle = gl;
        ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#b7efae";
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      }
    }

    function onMove(e: PointerEvent) {
      hoverX = e.clientX - canvas.getBoundingClientRect().left;
      draw();
    }
    function onLeave() {
      hoverX = null;
      draw();
    }
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    function onClick(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const idx = Math.round((x / rect.width) * (curve.samples.length - 1));

      let best: number | null = null;
      let bestDist = Infinity;
      for (const c of curve.transitCenters) {
        if (confirmed.has(c)) continue;
        const d = Math.abs(idx - c);
        if (d <= curve.tolerance && d < bestDist) {
          best = c;
          bestDist = d;
        }
      }
      if (best !== null) {
        setConfirmed((prev) => new Set(prev).add(best!));
        return;
      }

      // Clicked near a decoy dip — give feedback so misses feel informative, not silent.
      for (const c of curve.decoyCenters) {
        if (Math.abs(idx - c) <= curve.tolerance) {
          setMissId(c);
          window.setTimeout(() => setMissId((cur) => (cur === c ? null : cur)), 500);
          break;
        }
      }
    }
    canvas.addEventListener("pointerdown", onClick);

    return () => {
      ro.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("pointerdown", onClick);
    };
  }, [curve, confirmed, missId]);

  const fact = planetHunterFacts[(level - 1) % planetHunterFacts.length];

  return (
    <ExperienceLayout title="Planet Hunter" category="Science · Observation" accent="#5F9BFF" background="#060a16">
      <div className={styles.stage}>
        <div className={styles.levelBadge}>Star {level}</div>
        <div className={styles.canvasWrap}>
          <canvas ref={canvasRef} className={styles.canvas} />
        </div>
        <p className={styles.progress}>
          {confirmed.size} / {curve.transitCenters.length} transits confirmed
        </p>
        <p className={styles.hint}>
          This star's brightness is mostly noise, and more than one dip will
          catch your eye — only the one that repeats at a steady interval is
          real. Click through a few repeats of the same gap to be sure.
        </p>

        {complete && (
          <div className={styles.completePanel} role="status">
            <div className={styles.completeCard}>
              <div className={styles.completeTitle}>Planet confirmed.</div>
              <p className={styles.completeFact}>{fact}</p>
              <button type="button" className={styles.nextButton} onClick={() => setLevel((l) => l + 1)}>
                Point at the next star →
              </button>
            </div>
          </div>
        )}
      </div>
    </ExperienceLayout>
  );
}
