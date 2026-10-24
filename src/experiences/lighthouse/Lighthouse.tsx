import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import styles from "./Lighthouse.module.css";

interface Ship {
  x: number;
  y: number;
  speed: number;
  dir: 1 | -1;
  size: number;
  illumTime: number;
  seen: boolean;
}

const BEAM_HALF_WIDTH = 0.13; // radians
const BEAM_LENGTH_FACTOR = 1.3;
const SEEN_THRESHOLD = 0.5; // seconds of illumination to count as "guided"
const SPAWN_INTERVAL = 2200;

export function Lighthouse() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hudFaded, setHudFaded] = useState(false);
  const [guided, setGuided] = useState(0);
  const reducedMotion = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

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
    let lamp = { x: 0, y: 0 };
    let ships: Ship[] = [];
    let dragging = false;
    let manualAngle: number | null = null;
    let lastSpawn = 0;
    let guidedCount = 0;

    const rand = (a: number, b: number) => a + Math.random() * (b - a);

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lamp = { x: width * 0.13, y: height * 0.5 };
    }

    function spawnShip() {
      const fromLeft = Math.random() > 0.5;
      ships.push({
        x: fromLeft ? -20 : width + 20,
        y: rand(height * 0.55, height * 0.86),
        speed: rand(18, 34),
        dir: fromLeft ? 1 : -1,
        size: rand(5, 9),
        illumTime: 0,
        seen: false,
      });
    }

    let lastT = performance.now();

    function draw(t: number) {
      const dt = Math.min((t - lastT) / 1000, 0.05);
      lastT = t;

      // night sky, moon, stars, then a sea with moving swell lines
      const horizon = height * 0.5;
      const sky = ctx.createLinearGradient(0, 0, 0, horizon);
      sky.addColorStop(0, "#050914");
      sky.addColorStop(1, "#1a2a44");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, horizon);
      for (let i = 0; i < 90; i++) {
        const sx = ((Math.sin(i * 77.7) * 43758.5) % 1 + 1) % 1, sy = ((Math.sin(i * 31.3 + 2) * 24634.6) % 1 + 1) % 1;
        ctx.fillStyle = `rgba(225, 232, 255, ${0.25 + 0.6 * Math.abs(Math.sin(t / 1700 + i))})`;
        ctx.fillRect(sx * width, sy * horizon * 0.92, 1.3, 1.3);
      }
      const mx = width * 0.78, my = horizon * 0.34;
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, 90);
      mg.addColorStop(0, "rgba(220, 230, 255, 0.35)");
      mg.addColorStop(1, "rgba(220, 230, 255, 0)");
      ctx.fillStyle = mg;
      ctx.fillRect(mx - 90, my - 90, 180, 180);
      ctx.fillStyle = "#e9eefc";
      ctx.beginPath(); ctx.arc(mx, my, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(150, 165, 200, 0.35)";
      ctx.beginPath(); ctx.arc(mx - 6, my + 3, 5, 0, Math.PI * 2); ctx.arc(mx + 7, my - 6, 3, 0, Math.PI * 2); ctx.fill();
      const sea = ctx.createLinearGradient(0, horizon, 0, height);
      sea.addColorStop(0, "#14233a");
      sea.addColorStop(1, "#060c18");
      ctx.fillStyle = sea;
      ctx.fillRect(0, horizon, width, height - horizon);
      // moon path on the water
      for (let i = 0; i < 18; i++) {
        const yy = horizon + 4 + i * ((height - horizon) / 20);
        const ww = 16 + i * 4 + Math.sin(t / 600 + i) * 8;
        ctx.fillStyle = `rgba(210, 225, 255, ${0.16 - i * 0.007})`;
        ctx.fillRect(mx - ww / 2 + Math.sin(t / 900 + i * 1.7) * 6, yy, ww, 1.6);
      }
      for (let i = 0; i < 14; i++) {
        const y0 = horizon + 10 + i * ((height - horizon) / 14);
        ctx.strokeStyle = `rgba(150, 185, 230, ${0.05 + i * 0.006})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= width; x += 12) {
          const y = y0 + Math.sin(x * 0.018 + t / (900 + i * 80) + i) * (1 + i * 0.25);
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      const haze = ctx.createLinearGradient(0, horizon - 30, 0, horizon + 24);
      haze.addColorStop(0, "rgba(90, 120, 170, 0)");
      haze.addColorStop(0.55, "rgba(90, 120, 170, 0.2)");
      haze.addColorStop(1, "rgba(90, 120, 170, 0)");
      ctx.fillStyle = haze;
      ctx.fillRect(0, horizon - 30, width, 54);

      const beamAngle =
        manualAngle !== null
          ? manualAngle
          : Math.PI * 0.15 + Math.sin(t * 0.00025) * (Math.PI * 0.32);

      // Spawn ships.
      if (t - lastSpawn > SPAWN_INTERVAL) {
        lastSpawn = t;
        if (ships.length < 8) spawnShip();
      }

      // Beam cone: layered, additive, with a few soft rays
      const beamLen = Math.max(width, height) * BEAM_LENGTH_FACTOR;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const [mult, alpha] of [[1.0, 0.16], [0.62, 0.17], [0.3, 0.2]] as [number, number][]) {
        const grad = ctx.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, beamLen * 0.85);
        grad.addColorStop(0, `rgba(255, 232, 170, ${alpha * 1.8})`);
        grad.addColorStop(0.5, `rgba(255, 226, 160, ${alpha * 0.8})`);
        grad.addColorStop(1, "rgba(255, 226, 160, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(lamp.x, lamp.y);
        ctx.arc(lamp.x, lamp.y, beamLen, beamAngle - BEAM_HALF_WIDTH * mult, beamAngle + BEAM_HALF_WIDTH * mult);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Ships.
      for (let i = ships.length - 1; i >= 0; i--) {
        const s = ships[i];
        if (!reducedMotion.current) {
          s.x += s.speed * s.dir * dt;
        }

        const dx = s.x - lamp.x;
        const dy = s.y - lamp.y;
        const dist = Math.hypot(dx, dy);
        const angleToShip = Math.atan2(dy, dx);
        let diff = angleToShip - beamAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const lit = Math.abs(diff) < BEAM_HALF_WIDTH && dist < beamLen;

        if (lit && !reducedMotion.current) {
          s.illumTime += dt;
          if (s.illumTime > SEEN_THRESHOLD && !s.seen) {
            s.seen = true;
            guidedCount += 1;
            setGuided(guidedCount);
          }
        }

        const bob = Math.sin(t / 700 + s.x * 0.02) * 1.6;
        const on = lit || s.seen;
        ctx.save();
        ctx.translate(s.x, s.y + bob);
        ctx.scale(s.dir, 1);
        const k = s.size / 10;
        ctx.scale(k, k);
        // reflection
        ctx.fillStyle = on ? "rgba(240, 217, 160, 0.18)" : "rgba(20, 30, 45, 0.35)";
        ctx.beginPath(); ctx.ellipse(0, 12, 16, 3, 0, 0, Math.PI * 2); ctx.fill();
        // hull
        ctx.fillStyle = on ? "#f2dca5" : "#26364b";
        ctx.beginPath();
        ctx.moveTo(-14, -2); ctx.lineTo(15, -2); ctx.lineTo(10, 8); ctx.lineTo(-10, 8); ctx.closePath(); ctx.fill();
        // cabin and mast
        ctx.fillStyle = on ? "#e6c98a" : "#2f4259";
        ctx.fillRect(-4, -9, 9, 7);
        ctx.fillRect(-0.6, -20, 1.4, 11);
        ctx.fillStyle = on ? "#fff0c4" : "#34495f";
        ctx.beginPath(); ctx.moveTo(1, -20); ctx.lineTo(11, -4); ctx.lineTo(1, -4); ctx.closePath(); ctx.fill();
        // lamp on the mast, and a lit window
        ctx.fillStyle = "rgba(255, 190, 90, 0.95)";
        ctx.beginPath(); ctx.arc(0, -20.5, 1.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(-2, -7, 2.5, 2.5);
        if (lit) {
          ctx.strokeStyle = "rgba(240, 217, 160, 0.55)";
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(0, -4, 22, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();

        if (s.x < -60 || s.x > width + 60) ships.splice(i, 1);
      }

      // Lighthouse on its rock: striped tower, gallery, lantern room
      const bx = lamp.x, top = lamp.y, baseY = lamp.y + 150;
      ctx.fillStyle = "#0d141d";
      ctx.beginPath();
      ctx.moveTo(bx - 70, baseY + 36); ctx.quadraticCurveTo(bx - 40, baseY - 6, bx - 14, baseY - 4);
      ctx.lineTo(bx + 16, baseY - 6); ctx.quadraticCurveTo(bx + 46, baseY + 2, bx + 78, baseY + 36);
      ctx.closePath(); ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(bx - 14, baseY); ctx.lineTo(bx - 7, top + 8); ctx.lineTo(bx + 7, top + 8); ctx.lineTo(bx + 14, baseY); ctx.closePath();
      ctx.clip();
      const tw = ctx.createLinearGradient(bx - 14, 0, bx + 14, 0);
      tw.addColorStop(0, "#3a4658"); tw.addColorStop(0.55, "#8e9bb0"); tw.addColorStop(1, "#2a3446");
      ctx.fillStyle = tw;
      ctx.fillRect(bx - 16, top, 32, 160);
      ctx.fillStyle = "rgba(190, 60, 60, 0.75)";
      for (let i = 0; i < 4; i++) ctx.fillRect(bx - 16, top + 22 + i * 36, 32, 16);
      ctx.restore();
      ctx.fillStyle = "#222c3a";
      ctx.fillRect(bx - 13, top + 3, 26, 5);
      ctx.fillStyle = "rgba(255, 238, 190, 0.95)";
      ctx.fillRect(bx - 6, top - 12, 12, 15);
      ctx.fillStyle = "#222c3a";
      ctx.beginPath(); ctx.moveTo(bx - 9, top - 12); ctx.lineTo(bx, top - 24); ctx.lineTo(bx + 9, top - 12); ctx.closePath(); ctx.fill();
      const pulse = 0.85 + 0.15 * Math.sin(t / 300);
      const lampGlow = ctx.createRadialGradient(bx, top - 5, 0, bx, top - 5, 46);
      lampGlow.addColorStop(0, `rgba(255, 236, 190, ${0.9 * pulse})`);
      lampGlow.addColorStop(1, "rgba(255, 236, 190, 0)");
      ctx.fillStyle = lampGlow;
      ctx.beginPath(); ctx.arc(bx, top - 5, 46, 0, Math.PI * 2); ctx.fill();

      raf = requestAnimationFrame(draw);
    }

    function toLocal(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    }

    function aimAt(clientX: number, clientY: number) {
      const p = toLocal(clientX, clientY);
      manualAngle = Math.atan2(p.y - lamp.y, p.x - lamp.x);
    }

    function onDown(e: PointerEvent) {
      dragging = true;
      aimAt(e.clientX, e.clientY);
      setHudFaded(true);
    }
    function onMove(e: PointerEvent) {
      if (!dragging) return;
      aimAt(e.clientX, e.clientY);
    }
    function onUp() {
      dragging = false;
    }

    resize();
    raf = requestAnimationFrame(draw);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  return (
    <ExperienceLayout
      title="The Lighthouse"
      category="History · Coastal Watch"
      accent="#F0C76A"
      background="#050a12"
    >
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} />
        <div className={`${styles.hud} ${hudFaded ? styles.faded : ""}`}>
          <div className={styles.hudEyebrow}>Keep the light</div>
          <p className={styles.hudPrompt}>
            Drag anywhere to aim the beam. Real lighthouses each flash in a
            unique timed pattern, so sailors could tell exactly which one
            they were looking at.
          </p>
        </div>
        <div className={styles.counter}>{guided} ships guided</div>
      </div>
    </ExperienceLayout>
  );
}
