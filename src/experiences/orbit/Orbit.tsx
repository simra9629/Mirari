import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import styles from "./Orbit.module.css";

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hue: number;
  trail: { x: number; y: number }[];
}

const GM = 1_800_000; // tuned gravitational parameter for a satisfying pixel-scale orbit
const PLANET_RADIUS = 26;
const TRAIL_LENGTH = 160;
const VELOCITY_SCALE = 2.4;

export function Orbit() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hudFaded, setHudFaded] = useState(false);
  const [count, setCount] = useState(0);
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
    let bodies: Body[] = [];
    let seeded = false;
    let planet = { x: 0, y: 0 };
    let drag: { startX: number; startY: number; curX: number; curY: number } | null = null;

    const rand = (a: number, b: number) => a + Math.random() * (b - a);

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      planet = { x: width / 2, y: height / 2 };
      if (!seeded && width > 0) {
        seeded = true;
        for (const [rad, ang, hue] of [[Math.min(width, height) * 0.3, 0.6, 205], [Math.min(width, height) * 0.2, 3.4, 255]] as [number, number, number][]) {
          const v = Math.sqrt(GM / rad);
          bodies.push({ x: planet.x + Math.cos(ang) * rad, y: planet.y + Math.sin(ang) * rad, vx: -Math.sin(ang) * v, vy: Math.cos(ang) * v, r: 4, hue, trail: [] });
        }
      }
    }

    let lastT = performance.now();

    function draw(t: number) {
      const dt = Math.min((t - lastT) / 1000, 0.032);
      lastT = t;

      // deep-space backdrop with twinkling stars and a faint nebula wash
      const bgG = ctx.createRadialGradient(width * 0.3, height * 0.25, 0, width * 0.5, height * 0.5, Math.max(width, height) * 0.8);
      bgG.addColorStop(0, "#101a3a");
      bgG.addColorStop(0.55, "#070b1c");
      bgG.addColorStop(1, "#03050d");
      ctx.fillStyle = bgG;
      ctx.fillRect(0, 0, width, height);
      const neb = ctx.createRadialGradient(width * 0.78, height * 0.7, 0, width * 0.78, height * 0.7, Math.max(width, height) * 0.4);
      neb.addColorStop(0, "rgba(120, 70, 190, 0.14)");
      neb.addColorStop(1, "rgba(120, 70, 190, 0)");
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < 120; i++) {
        const sx = ((Math.sin(i * 91.7) * 43758.5) % 1 + 1) % 1, sy = ((Math.sin(i * 12.3 + 5) * 24634.6) % 1 + 1) % 1;
        const a = 0.25 + 0.6 * Math.abs(Math.sin(t / 1300 + i));
        ctx.fillStyle = `rgba(215, 225, 255, ${a})`;
        ctx.fillRect(sx * width, sy * height, i % 9 === 0 ? 2 : 1.2, i % 9 === 0 ? 2 : 1.2);
      }

      // Planet: atmosphere halo, lit sphere with a terminator, drifting cloud bands
      const R = PLANET_RADIUS;
      const halo = ctx.createRadialGradient(planet.x, planet.y, R * 0.9, planet.x, planet.y, R * 2.6);
      halo.addColorStop(0, "rgba(110, 170, 255, 0.42)");
      halo.addColorStop(1, "rgba(110, 170, 255, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(planet.x, planet.y, R * 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(planet.x, planet.y, R, 0, Math.PI * 2);
      ctx.clip();
      const body = ctx.createRadialGradient(planet.x - R * 0.45, planet.y - R * 0.45, R * 0.1, planet.x, planet.y, R * 1.1);
      body.addColorStop(0, "#8fc2ff");
      body.addColorStop(0.5, "#3f78d8");
      body.addColorStop(1, "#13285e");
      ctx.fillStyle = body;
      ctx.fillRect(planet.x - R, planet.y - R, R * 2, R * 2);
      const spin = t / 9000;
      for (let k = 0; k < 7; k++) {
        const bandY = planet.y - R + (k + 0.5) * (R * 2 / 7) + Math.sin(spin * 2 + k) * 2;
        ctx.fillStyle = k % 2 ? "rgba(255,255,255,0.1)" : "rgba(20,50,120,0.16)";
        ctx.fillRect(planet.x - R, bandY - 3, R * 2, 6);
      }
      for (let k = 0; k < 5; k++) {
        const ang = spin + k * 1.7;
        const cx = planet.x + Math.cos(ang) * R * 0.7, cy = planet.y + Math.sin(k * 2.3) * R * 0.55;
        if (Math.cos(ang) > -0.2) {
          ctx.fillStyle = "rgba(120, 190, 120, 0.35)";
          ctx.beginPath();
          ctx.ellipse(cx, cy, R * 0.28, R * 0.16, k, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const night = ctx.createLinearGradient(planet.x - R * 0.2, planet.y - R * 0.3, planet.x + R, planet.y + R);
      night.addColorStop(0, "rgba(0, 4, 20, 0)");
      night.addColorStop(1, "rgba(0, 4, 20, 0.72)");
      ctx.fillStyle = night;
      ctx.fillRect(planet.x - R, planet.y - R, R * 2, R * 2);
      ctx.restore();
      ctx.strokeStyle = "rgba(170, 215, 255, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(planet.x, planet.y, R, Math.PI * 1.05, Math.PI * 1.7);
      ctx.stroke();

      const escapeRadius = Math.max(width, height) * 0.85;

      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i];

        if (!reducedMotion.current) {
          const dx = planet.x - b.x;
          const dy = planet.y - b.y;
          const distSq = Math.max(dx * dx + dy * dy, 900);
          const dist = Math.sqrt(distSq);
          const accel = GM / distSq;
          b.vx += (accel * dx) / dist * dt;
          b.vy += (accel * dy) / dist * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;

          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > TRAIL_LENGTH) b.trail.shift();

          if (dist < PLANET_RADIUS + b.r) {
            bodies.splice(i, 1);
            continue;
          }
          if (dist > escapeRadius) {
            bodies.splice(i, 1);
            continue;
          }
        }

        // Trail: fades and thins towards its tail
        for (let p = 1; p < b.trail.length; p++) {
          const k = p / b.trail.length;
          ctx.beginPath();
          ctx.moveTo(b.trail[p - 1].x, b.trail[p - 1].y);
          ctx.lineTo(b.trail[p].x, b.trail[p].y);
          ctx.strokeStyle = `hsla(${b.hue}, 90%, 70%, ${0.5 * k})`;
          ctx.lineWidth = 0.6 + k * 2;
          ctx.lineCap = "round";
          ctx.stroke();
        }
        const bg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 4.5);
        bg.addColorStop(0, `hsla(${b.hue}, 95%, 75%, 0.5)`);
        bg.addColorStop(1, `hsla(${b.hue}, 95%, 75%, 0)`);
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `hsla(${b.hue}, 90%, 86%, 1)`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      setCount(bodies.length);

      // Drag preview: the sling, and where gravity would carry the launch
      if (drag) {
        let px = drag.startX, py = drag.startY;
        let pvx = (drag.startX - drag.curX) * VELOCITY_SCALE, pvy = (drag.startY - drag.curY) * VELOCITY_SCALE;
        ctx.fillStyle = "rgba(200, 220, 255, 0.55)";
        for (let i = 0; i < 260; i++) {
          const dx = planet.x - px, dy = planet.y - py;
          const d2 = Math.max(dx * dx + dy * dy, 900), d = Math.sqrt(d2);
          pvx += (GM / d2) * (dx / d) * 0.02;
          pvy += (GM / d2) * (dy / d) * 0.02;
          px += pvx * 0.02;
          py += pvy * 0.02;
          if (d < PLANET_RADIUS) break;
          if (i % 5 === 0) {
            ctx.globalAlpha = 0.65 * (1 - i / 260);
            ctx.beginPath();
            ctx.arc(px, py, 1.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.moveTo(drag.startX, drag.startY);
        ctx.lineTo(drag.curX, drag.curY);
        ctx.strokeStyle = "rgba(219, 228, 251, 0.6)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(240, 246, 255, 0.9)";
        ctx.beginPath();
        ctx.arc(drag.startX, drag.startY, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    }

    function toLocal(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    }

    function onDown(e: PointerEvent) {
      const p = toLocal(e.clientX, e.clientY);
      drag = { startX: p.x, startY: p.y, curX: p.x, curY: p.y };
    }

    function onMove(e: PointerEvent) {
      if (!drag) return;
      const p = toLocal(e.clientX, e.clientY);
      drag.curX = p.x;
      drag.curY = p.y;
    }

    function onUp() {
      if (!drag) return;
      const vx = (drag.startX - drag.curX) * VELOCITY_SCALE;
      const vy = (drag.startY - drag.curY) * VELOCITY_SCALE;
      bodies.push({
        x: drag.startX,
        y: drag.startY,
        vx,
        vy,
        r: rand(3, 5.5),
        hue: rand(190, 260),
        trail: [],
      });
      if (bodies.length > 25) bodies.shift();
      drag = null;
      setHudFaded(true);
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
      title="Orbit"
      category="Game"
      accent="#5E8CFF"
      background="#04050f"
    >
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} />
        <div className={`${styles.hud} ${hudFaded ? styles.faded : ""}`}>
          <div className={styles.hudEyebrow}>A planet, and empty space</div>
          <p className={styles.hudPrompt}>
            Drag and release to launch something. Aim for orbit, not impact —
            too fast and it escapes, too slow and it falls in.
          </p>
        </div>
        <div className={styles.counter}>{count} in orbit</div>
      </div>
    </ExperienceLayout>
  );
}
