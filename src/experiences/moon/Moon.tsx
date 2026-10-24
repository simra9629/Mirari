import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import styles from "./Moon.module.css";

const PHASE_NAMES = [
  "New Moon",
  "Waxing Crescent",
  "First Quarter",
  "Waxing Gibbous",
  "Full Moon",
  "Waning Gibbous",
  "Last Quarter",
  "Waning Crescent",
];

function phaseName(deg: number) {
  const idx = Math.round(deg / 45) % 8;
  return PHASE_NAMES[idx];
}

function drawMoonDisk(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, thetaRad: number) {
  // Illuminated fraction: 0 at new moon (theta=0), 1 at full (theta=pi), back to 0 at 2pi.
  const twoPi = Math.PI * 2;
  const theta = ((thetaRad % twoPi) + twoPi) % twoPi;
  const f = (1 - Math.cos(theta)) / 2;
  const waxingRight = theta <= Math.PI; // waxing lit on the right, waning lit on the left

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  // Dark base (new-moon disk).
  ctx.fillStyle = "#1c2238";
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Bright region: an outer limb (fixed half-circle) plus a terminator that is
  // the arc of an ellipse whose horizontal radius shrinks to 0 at quarter phase
  // and grows back out the other side for gibbous — this is the real geometry
  // of a lit sphere's silhouette, not just two overlapping same-size circles.
  const limbSign = waxingRight ? 1 : -1;
  const signedRx = r * (1 - 2 * f);
  const bulgeSign = signedRx >= 0 ? 1 : -1;
  const rx = Math.abs(signedRx);

  const steps = 48;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const y = -r + (2 * r * i) / steps;
    const x = limbSign * Math.sqrt(Math.max(0, r * r - y * y));
    if (i === 0) ctx.moveTo(cx + x, cy + y);
    else ctx.lineTo(cx + x, cy + y);
  }
  for (let i = 0; i <= steps; i++) {
    const y = r - (2 * r * i) / steps;
    const x = limbSign * bulgeSign * rx * Math.sqrt(Math.max(0, 1 - (y * y) / (r * r)));
    ctx.lineTo(cx + x, cy + y);
  }
  ctx.closePath();
  const lit = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r * 1.1);
  lit.addColorStop(0, "#f7efd8");
  lit.addColorStop(1, "#cbbf9f");
  ctx.fillStyle = lit;
  ctx.fill();

  // maria and craters, fixed to the moon so they stay put as the phase changes
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const maria: [number, number, number, number][] = [[-0.3, -0.25, 0.34, 0.24], [0.2, -0.1, 0.28, 0.2], [-0.1, 0.3, 0.3, 0.2], [0.35, 0.35, 0.18, 0.14], [-0.5, 0.1, 0.16, 0.2]];
  for (const [mx, my, mw, mh] of maria) {
    ctx.fillStyle = "rgba(90, 80, 70, 0.28)";
    ctx.beginPath(); ctx.ellipse(cx + mx * r, cy + my * r, mw * r, mh * r, 0.4, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, d = ((i * 37) % 80) / 100;
    const px = cx + Math.cos(a) * d * r, py = cy + Math.sin(a) * d * r, pr = r * (0.04 + ((i * 13) % 6) / 100);
    ctx.strokeStyle = "rgba(70, 60, 50, 0.3)";
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.stroke();
  }
  // a soft shade toward the terminator side keeps the sphere round
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const round = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, r * 0.5, cx, cy, r);
  round.addColorStop(0, "rgba(0,0,0,0)");
  round.addColorStop(1, "rgba(0,0,0,0.25)");
  ctx.fillStyle = round;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = "rgba(232, 220, 192, 0.3)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
}

export function Moon() {
  const orbitRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<HTMLCanvasElement>(null);
  const [deg, setDeg] = useState(90);

  useEffect(() => {
    const thetaRad = (deg * Math.PI) / 180;

    // Orbit diagram.
    const orbitCanvasRaw = orbitRef.current;
    if (orbitCanvasRaw) {
      const canvas = orbitCanvasRaw as HTMLCanvasElement;
      const ctxRaw = canvas.getContext("2d");
      if (ctxRaw) {
        const ctx = ctxRaw as CanvasRenderingContext2D;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        for (let i = 0; i < 60; i++) {
          ctx.fillStyle = `rgba(220, 228, 255, ${0.15 + ((i * 53) % 50) / 120})`;
          ctx.fillRect((((i * 7919) % 1000) / 1000) * width, (((i * 104729) % 1000) / 1000) * height, 1.2, 1.2);
        }

        const earthX = width * 0.5;
        const earthY = height * 0.5;
        const earthR = 26;
        const orbitRx = width * 0.38;
        const orbitRy = height * 0.32;

        // Sun rays from the left.
        ctx.strokeStyle = "rgba(255, 211, 107, 0.25)";
        ctx.lineWidth = 1.5;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(0, height * 0.5 + i * 18);
          ctx.lineTo(earthX - earthR - 10, earthY + i * 6);
          ctx.stroke();
        }
        const sg = ctx.createRadialGradient(6, height * 0.5, 0, 6, height * 0.5, 60);
        sg.addColorStop(0, "rgba(255, 220, 120, 0.8)");
        sg.addColorStop(0.3, "rgba(255, 190, 90, 0.25)");
        sg.addColorStop(1, "rgba(255, 190, 90, 0)");
        ctx.fillStyle = sg;
        ctx.fillRect(0, height * 0.5 - 60, 70, 120);
        ctx.fillStyle = "#ffe08a";
        ctx.beginPath();
        ctx.arc(6, height * 0.5, 11, 0, Math.PI * 2);
        ctx.fill();

        // Orbit path.
        ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(earthX, earthY, orbitRx, orbitRy, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Earth — half lit toward the sun (left).
        ctx.save();
        ctx.beginPath();
        ctx.arc(earthX, earthY, earthR, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = "#0b1020";
        ctx.fillRect(earthX - earthR, earthY - earthR, earthR * 2, earthR * 2);
        const eg = ctx.createRadialGradient(earthX - earthR * 0.6, earthY - earthR * 0.2, 2, earthX - earthR * 0.3, earthY, earthR * 1.1);
        eg.addColorStop(0, "#8fc4ff");
        eg.addColorStop(0.6, "#3f78d8");
        eg.addColorStop(1, "#16306a");
        ctx.fillStyle = eg;
        ctx.fillRect(earthX - earthR, earthY - earthR, earthR, earthR * 2);
        ctx.fillStyle = "rgba(110, 180, 110, 0.7)";
        ctx.beginPath(); ctx.ellipse(earthX - earthR * 0.55, earthY - earthR * 0.3, 7, 5, 0.5, 0, Math.PI * 2); ctx.ellipse(earthX - earthR * 0.4, earthY + earthR * 0.35, 5, 7, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.25)";
        ctx.beginPath(); ctx.ellipse(earthX - earthR * 0.7, earthY + earthR * 0.05, 8, 2.5, 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.strokeStyle = "rgba(140, 190, 255, 0.4)";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(earthX, earthY, earthR + 1, Math.PI * 0.55, Math.PI * 1.45); ctx.stroke();

        // Moon position on orbit.
        const mx = earthX - orbitRx * Math.cos(thetaRad);
        const my = earthY - orbitRy * Math.sin(thetaRad);
        drawMoonDisk(ctx, mx, my, 13, thetaRad);
      }
    }

    // Phase view.
    const phaseCanvasRaw = phaseRef.current;
    if (phaseCanvasRaw) {
      const canvas = phaseCanvasRaw as HTMLCanvasElement;
      const ctxRaw = canvas.getContext("2d");
      if (ctxRaw) {
        const ctx = ctxRaw as CanvasRenderingContext2D;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        drawMoonDisk(ctx, width / 2, height / 2, Math.min(width, height) / 2 - 4, thetaRad);
      }
    }
  }, [deg]);

  return (
    <ExperienceLayout title="Moon" category="Science · Simulation" accent="#FFD36B" background="#08090f">
      <div className={styles.stage}>
        <div className={styles.panels}>
          <div>
            <div className={styles.panelLabel}>Earth, Moon, and Sun — from above</div>
            <canvas ref={orbitRef} className={styles.orbitCanvas} />
          </div>
          <div>
            <div className={styles.panelLabel}>What you'd see from Earth</div>
            <canvas ref={phaseRef} className={styles.phaseCanvas} />
          </div>
        </div>

        <div className={styles.sliderRow}>
          <input
            type="range"
            className={styles.slider}
            min={0}
            max={359}
            step={1}
            value={deg}
            onChange={(e) => setDeg(parseInt(e.target.value, 10))}
            aria-label="Moon's position in orbit"
          />
          <span className={styles.sliderValue}>{phaseName(deg)}</span>
        </div>
        <p className={styles.hint}>
          Drag to move the Moon around its orbit. The Moon isn't changing
          shape — you're just seeing more or less of the half that's always
          lit, depending on where it sits between Earth and the Sun.
        </p>
      </div>
    </ExperienceLayout>
  );
}
