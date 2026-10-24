import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import styles from "./Gravity.module.css";

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hue: number;
  squash: number;
  trail: { x: number; y: number }[];
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  hue: number;
}

const STARS = Array.from({ length: 90 }, (_, i) => {
  const h = (n: number) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
  return { x: h(1), y: h(2) * 0.82, r: 0.4 + h(3) * 1.3, ph: h(4) * 6.28, sp: 0.4 + h(5) * 1.2 };
});

const BODIES: { name: string; g: number }[] = [
  { name: "the Moon", g: 1.62 },
  { name: "Mars", g: 3.71 },
  { name: "Earth", g: 9.8 },
  { name: "Saturn", g: 10.44 },
  { name: "Neptune", g: 11.15 },
  { name: "Jupiter", g: 24.79 },
];

function nearestBody(g: number) {
  let best = BODIES[0];
  let bestDiff = Infinity;
  for (const b of BODIES) {
    const diff = Math.abs(b.g - g);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = b;
    }
  }
  return best;
}

export function Gravity() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gravity, setGravity] = useState(9.8);
  const gravityRef = useRef(9.8);
  const reducedMotion = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const clearSignal = useRef(0);

  useEffect(() => {
    gravityRef.current = gravity;
  }, [gravity]);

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
    let balls: Ball[] = [];
    let lastClearSignal = clearSignal.current;

    const rand = (a: number, b: number) => a + Math.random() * (b - a);

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    let lastT = performance.now();
    const PIXELS_PER_METER = 60;
    const RESTITUTION = 0.62;
    const GROUND = 46; // thickness of the floor slab, px
    let puffs: Puff[] = [];
    let seeded = false;

    function seed() {
      balls = Array.from({ length: 7 }, (_, i) => ({
        x: width * (0.22 + 0.09 * i) + rand(-14, 14),
        y: height * rand(0.12, 0.4),
        vx: rand(-30, 30),
        vy: 0,
        r: rand(11, 19),
        hue: rand(225, 290),
        squash: 0,
        trail: [],
      }));
    }

    function draw(t: number) {
      if (!seeded && width > 0) { seeded = true; seed(); }
      if (clearSignal.current !== lastClearSignal) {
        balls = [];
        puffs = [];
        lastClearSignal = clearSignal.current;
      }
      const dt = Math.min((t - lastT) / 1000, 0.032);
      lastT = t;
      const floorY = height - GROUND;
      const g = gravityRef.current;

      // sky: deep gradient, a low haze on the horizon, twinkling stars
      const sky = ctx.createLinearGradient(0, 0, 0, floorY);
      sky.addColorStop(0, "#0a0716");
      sky.addColorStop(0.6, "#181233");
      sky.addColorStop(1, "#2b1f52");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);
      for (const st of STARS) {
        const a = 0.35 + 0.55 * Math.abs(Math.sin(t * 0.001 * st.sp + st.ph));
        ctx.fillStyle = `rgba(220, 224, 255, ${a})`;
        ctx.beginPath();
        ctx.arc(st.x * width, st.y * floorY, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      const hazeTop = floorY - height * 0.55;
      const haze = ctx.createLinearGradient(0, hazeTop, 0, floorY);
      haze.addColorStop(0, "rgba(124, 130, 255, 0)");
      haze.addColorStop(1, "rgba(124, 130, 255, 0.2)");
      ctx.fillStyle = haze;
      ctx.fillRect(0, hazeTop, width, floorY - hazeTop);

      // metre ruler on the left: every metre is 60px, so the pull is something you can read off the wall
      ctx.font = "10px 'IBM Plex Mono', monospace";
      ctx.textAlign = "left";
      for (let m = 1; floorY - m * PIXELS_PER_METER > 90; m++) {
        const y = floorY - m * PIXELS_PER_METER;
        const major = m % 5 === 0;
        ctx.strokeStyle = `rgba(150, 156, 255, ${major ? 0.2 : 0.08})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(major ? width : 14, y);
        ctx.stroke();
        if (major) {
          ctx.fillStyle = "rgba(180, 186, 255, 0.4)";
          ctx.fillText(`${m} m`, 20, y - 5);
        }
      }

      // floor: a slab with a lit rim
      const fl = ctx.createLinearGradient(0, floorY, 0, height);
      fl.addColorStop(0, "#2d2457");
      fl.addColorStop(1, "#100c22");
      ctx.fillStyle = fl;
      ctx.fillRect(0, floorY, width, GROUND);
      ctx.fillStyle = "rgba(170, 176, 255, 0.55)";
      ctx.fillRect(0, floorY, width, 1.5);
      const rim = ctx.createLinearGradient(0, floorY - 18, 0, floorY);
      rim.addColorStop(0, "rgba(124, 130, 255, 0)");
      rim.addColorStop(1, "rgba(124, 130, 255, 0.16)");
      ctx.fillStyle = rim;
      ctx.fillRect(0, floorY - 18, width, 18);

      // shadows first, so every ball sits on top of every shadow
      for (const ball of balls) {
        const h = Math.max(0, floorY - (ball.y + ball.r));
        const k = 1 / (1 + h / 220);
        ctx.fillStyle = `rgba(0, 0, 0, ${0.38 * k})`;
        ctx.beginPath();
        ctx.ellipse(ball.x, floorY + 5, ball.r * (0.7 + 0.5 * k), ball.r * 0.2 * k + 1, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const ball of balls) {
        if (!reducedMotion.current) {
          ball.vy += g * PIXELS_PER_METER * dt;
          ball.x += ball.vx * dt;
          ball.y += ball.vy * dt;

          if (ball.y + ball.r > floorY) {
            const impact = Math.abs(ball.vy);
            ball.y = floorY - ball.r;
            ball.vy = -ball.vy * RESTITUTION;
            ball.vx *= 0.985;
            if (Math.abs(ball.vy) < 12) ball.vy = 0;
            if (impact > 140) {
              ball.squash = Math.min(0.38, impact / 2400);
              for (let k = 0; k < Math.min(9, 2 + impact / 260); k++) {
                puffs.push({ x: ball.x + rand(-ball.r, ball.r), y: floorY - 2, vx: rand(-60, 60), vy: -rand(20, 90), life: 1, hue: ball.hue });
              }
            }
          }
          if (ball.x - ball.r < 0) {
            ball.x = ball.r;
            ball.vx = -ball.vx * RESTITUTION;
          }
          if (ball.x + ball.r > width) {
            ball.x = width - ball.r;
            ball.vx = -ball.vx * RESTITUTION;
          }
          ball.squash *= 0.86;
          ball.trail.push({ x: ball.x, y: ball.y });
          if (ball.trail.length > 14) ball.trail.shift();
        }

        // motion trail
        for (let i = 0; i < ball.trail.length; i++) {
          const tp = ball.trail[i];
          const a = (i / ball.trail.length) * 0.16;
          ctx.fillStyle = `hsla(${ball.hue}, 85%, 70%, ${a})`;
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, ball.r * (0.45 + 0.5 * (i / ball.trail.length)), 0, Math.PI * 2);
          ctx.fill();
        }

        // glow, then the body with a squash on impact and a stretch in flight
        const glow = ctx.createRadialGradient(ball.x, ball.y, ball.r * 0.6, ball.x, ball.y, ball.r * 2.6);
        glow.addColorStop(0, `hsla(${ball.hue}, 90%, 65%, 0.28)`);
        glow.addColorStop(1, `hsla(${ball.hue}, 90%, 65%, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ball.r * 2.6, 0, Math.PI * 2);
        ctx.fill();

        const stretch = Math.min(0.18, Math.abs(ball.vy) / 5200);
        const sy = 1 - ball.squash + stretch;
        const sx = 1 + ball.squash - stretch * 0.6;
        ctx.save();
        ctx.translate(ball.x, ball.y + ball.r * (1 - sy));
        ctx.scale(sx, sy);
        const gradient = ctx.createRadialGradient(-ball.r * 0.35, -ball.r * 0.4, 0, 0, 0, ball.r);
        gradient.addColorStop(0, `hsla(${ball.hue}, 90%, 88%, 1)`);
        gradient.addColorStop(0.45, `hsla(${ball.hue}, 80%, 64%, 1)`);
        gradient.addColorStop(1, `hsla(${ball.hue}, 70%, 38%, 1)`);
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.65)";
        ctx.beginPath();
        ctx.ellipse(-ball.r * 0.36, -ball.r * 0.42, ball.r * 0.22, ball.r * 0.12, -0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // dust kicked up on impact
      puffs = puffs.filter((p) => p.life > 0);
      for (const p of puffs) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 40 * dt;
        p.life -= dt * 1.6;
        ctx.fillStyle = `hsla(${p.hue}, 70%, 78%, ${Math.max(0, p.life) * 0.5})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.5 + (1 - p.life) * 3, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    }

    function toLocal(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    }

    function onClick(e: PointerEvent) {
      const p = toLocal(e.clientX, e.clientY);
      balls.push({
        x: p.x,
        y: p.y,
        vx: rand(-40, 40),
        vy: 0,
        r: rand(10, 20),
        hue: rand(225, 290),
        squash: 0,
        trail: [],
      });
      if (balls.length > 80) balls.shift();
    }

    resize();
    raf = requestAnimationFrame(draw);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    canvas.addEventListener("pointerdown", onClick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onClick);
    };
  }, []);

  const nearest = nearestBody(gravity);
  const isCloseMatch = Math.abs(nearest.g - gravity) < 0.3;

  return (
    <ExperienceLayout
      title="What If Gravity Were Weaker?"
      category="Experiment"
      accent="#7C82FF"
      background="#0a0812"
    >
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} />

        <div className={styles.hud}>
          <div className={styles.hudEyebrow}>Click to drop something</div>
          <div className={styles.sliderRow}>
            <input
              type="range"
              className={styles.slider}
              min={0.5}
              max={30}
              step={0.1}
              value={gravity}
              onChange={(e) => setGravity(parseFloat(e.target.value))}
              aria-label="Gravity strength"
            />
            <span className={styles.gravityValue}>{gravity.toFixed(1)} m/s²</span>
          </div>
          <p className={styles.comparison}>
            {isCloseMatch
              ? `That's about the pull of ${nearest.name}.`
              : `Closest real match: ${nearest.name} (${nearest.g} m/s²).`}
          </p>
        </div>

        <div className={styles.resetRow}>
          <button
            type="button"
            className={styles.resetButton}
            onClick={() => {
              clearSignal.current += 1;
            }}
          >
            Clear the field
          </button>
        </div>
      </div>
    </ExperienceLayout>
  );
}
