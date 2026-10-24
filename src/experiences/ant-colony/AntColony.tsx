import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import styles from "./AntColony.module.css";

interface Ant {
  x: number;
  y: number;
  angle: number;
  state: "foraging" | "carrying";
  lastDrop: number;
}

interface Pheromone {
  x: number;
  y: number;
  bornAt: number;
}

interface FoodPile {
  x: number;
  y: number;
  amount: number;
  total: number;
}

const ANT_COUNT = 46;
const ANT_SPEED = 32;
const SENSE_RADIUS = 70;
const PICKUP_RADIUS = 10;
const NEST_RADIUS = 16;
const PHEROMONE_LIFETIME = 14000;
const PHEROMONE_INTERVAL = 220;

export function AntColony() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hudFaded, setHudFaded] = useState(false);
  const [collected, setCollected] = useState(0);
  const collectedRef = useRef(0);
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
    let ants: Ant[] = [];
    let nest = { x: 0, y: 0 };
    const pheromones: Pheromone[] = [];
    const food: FoodPile[] = [];

    const rand = (a: number, b: number) => a + Math.random() * (b - a);

    function seed() {
      nest = { x: width / 2, y: height / 2 };
      ants = Array.from({ length: ANT_COUNT }, () => ({
        x: nest.x,
        y: nest.y,
        angle: Math.random() * Math.PI * 2,
        state: "foraging",
        lastDrop: 0,
      }));
    }

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (ants.length === 0) seed();
    }

    let lastT = performance.now();
    let soil: HTMLCanvasElement | null = null;

    function draw(t: number) {
      const dt = Math.min((t - lastT) / 1000, 0.05);
      lastT = t;

      // soil: loam gradient, fine grit, pebbles and a few root tendrils (generated once per size)
      if (!soil || soil.width !== canvas.width) {
        soil = document.createElement("canvas");
        soil.width = canvas.width;
        soil.height = canvas.height;
        const g = soil.getContext("2d")!;
        const k = canvas.width / Math.max(1, width);
        g.scale(k, k);
        const bg = g.createRadialGradient(width / 2, height * 0.55, 0, width / 2, height * 0.55, Math.max(width, height) * 0.8);
        bg.addColorStop(0, "#3a2916");
        bg.addColorStop(1, "#150e07");
        g.fillStyle = bg;
        g.fillRect(0, 0, width, height);
        const hh = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
        for (let i = 0; i < width * height / 55; i++) {
          g.fillStyle = hh(i * 3) > 0.5 ? `rgba(20,12,6,${0.15 + hh(i) * 0.25})` : `rgba(120,90,55,${0.05 + hh(i + 1) * 0.12})`;
          g.fillRect(hh(i * 7 + 1) * width, hh(i * 11 + 2) * height, 1 + hh(i + 5) * 1.6, 1 + hh(i + 9) * 1.2);
        }
        for (let i = 0; i < 38; i++) {
          const px = hh(i * 5 + 100) * width, py = hh(i * 9 + 200) * height, pr = 3 + hh(i + 300) * 9;
          g.fillStyle = "rgba(0,0,0,0.25)"; g.beginPath(); g.ellipse(px + 2, py + 3, pr, pr * 0.7, 0.3, 0, Math.PI * 2); g.fill();
          const pg = g.createRadialGradient(px - pr * 0.3, py - pr * 0.3, 0, px, py, pr);
          pg.addColorStop(0, "#7a6a58"); pg.addColorStop(1, "#3a3027");
          g.fillStyle = pg; g.beginPath(); g.ellipse(px, py, pr, pr * 0.7, 0.3, 0, Math.PI * 2); g.fill();
        }
        g.strokeStyle = "rgba(110, 80, 45, 0.35)";
        g.lineCap = "round";
        for (let i = 0; i < 9; i++) {
          let x = hh(i + 400) * width, y = hh(i + 500) * height, a = hh(i + 600) * 6.28;
          g.lineWidth = 2.2;
          g.beginPath(); g.moveTo(x, y);
          for (let k2 = 0; k2 < 14; k2++) { a += (hh(i * 31 + k2) - 0.5) * 0.9; x += Math.cos(a) * 22; y += Math.sin(a) * 22; g.lineWidth = Math.max(0.5, 2.2 - k2 * 0.12); g.lineTo(x, y); }
          g.stroke();
        }
      }
      ctx.drawImage(soil, 0, 0, width, height);

      // Nest: a mound with an entrance, tunnels fanning below the surface, a warm glow from inside
      const nestGlow = ctx.createRadialGradient(nest.x, nest.y, 0, nest.x, nest.y, NEST_RADIUS * 3.4);
      nestGlow.addColorStop(0, "rgba(220, 150, 70, 0.4)");
      nestGlow.addColorStop(1, "rgba(220, 150, 70, 0)");
      ctx.fillStyle = nestGlow;
      ctx.beginPath();
      ctx.arc(nest.x, nest.y, NEST_RADIUS * 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(10, 6, 3, 0.55)";
      ctx.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + 0.3;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(nest.x, nest.y);
        ctx.quadraticCurveTo(nest.x + Math.cos(a + 0.5) * NEST_RADIUS * 1.6, nest.y + Math.sin(a + 0.5) * NEST_RADIUS * 1.6, nest.x + Math.cos(a) * NEST_RADIUS * 2.6, nest.y + Math.sin(a) * NEST_RADIUS * 2.6);
        ctx.stroke();
      }
      const mound = ctx.createRadialGradient(nest.x - NEST_RADIUS * 0.3, nest.y - NEST_RADIUS * 0.3, 0, nest.x, nest.y, NEST_RADIUS * 1.5);
      mound.addColorStop(0, "#7a5a36");
      mound.addColorStop(1, "#3a2915");
      ctx.fillStyle = mound;
      ctx.beginPath();
      ctx.arc(nest.x, nest.y, NEST_RADIUS * 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0b0603";
      ctx.beginPath();
      ctx.ellipse(nest.x, nest.y, NEST_RADIUS * 0.7, NEST_RADIUS * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 190, 110, 0.25)";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Pheromones — fade and prune.
      for (let i = pheromones.length - 1; i >= 0; i--) {
        const age = t - pheromones[i].bornAt;
        if (age > PHEROMONE_LIFETIME) {
          pheromones.splice(i, 1);
          continue;
        }
        const alpha = (1 - age / PHEROMONE_LIFETIME) * 0.3;
        const pg = ctx.createRadialGradient(pheromones[i].x, pheromones[i].y, 0, pheromones[i].x, pheromones[i].y, 7);
        pg.addColorStop(0, `rgba(255, 196, 110, ${alpha * 1.4})`);
        pg.addColorStop(1, "rgba(255, 196, 110, 0)");
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(pheromones[i].x, pheromones[i].y, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Food piles.
      for (let i = food.length - 1; i >= 0; i--) {
        const pile = food[i];
        if (pile.amount <= 0) {
          food.splice(i, 1);
          continue;
        }
        const scale = 0.4 + (pile.amount / pile.total) * 0.6;
        const fg = ctx.createRadialGradient(pile.x, pile.y, 0, pile.x, pile.y, 22 * scale);
        fg.addColorStop(0, "rgba(160, 220, 110, 0.28)");
        fg.addColorStop(1, "rgba(160, 220, 110, 0)");
        ctx.fillStyle = fg;
        ctx.beginPath(); ctx.arc(pile.x, pile.y, 22 * scale, 0, Math.PI * 2); ctx.fill();
        for (let g = 0; g < Math.ceil(pile.amount / 2); g++) {
          const ga = g * 2.4 + pile.total;
          const gr = (3 + (g % 3) * 3) * scale;
          const cx = pile.x + Math.cos(ga) * gr, cy = pile.y + Math.sin(ga) * gr;
          ctx.fillStyle = "rgba(0,0,0,0.3)";
          ctx.beginPath(); ctx.ellipse(cx + 1.2, cy + 1.6, 3.4 * scale, 2.4 * scale, ga, 0, Math.PI * 2); ctx.fill();
          const cg = ctx.createRadialGradient(cx - 1, cy - 1, 0, cx, cy, 3.6 * scale);
          cg.addColorStop(0, "#d6f0a0");
          cg.addColorStop(1, "#6a9a3c");
          ctx.fillStyle = cg;
          ctx.beginPath(); ctx.ellipse(cx, cy, 3.4 * scale, 2.4 * scale, ga, 0, Math.PI * 2); ctx.fill();
        }
      }

      // Ants.
      for (const ant of ants) {
        if (!reducedMotion.current) {
          if (ant.state === "foraging") {
            // Sense nearby pheromone trail and gently steer toward it.
            let nearestP: Pheromone | null = null;
            let nearestD = SENSE_RADIUS;
            for (const p of pheromones) {
              const d = Math.hypot(p.x - ant.x, p.y - ant.y);
              if (d < nearestD) {
                nearestD = d;
                nearestP = p;
              }
            }
            const wander = rand(-0.5, 0.5);
            if (nearestP) {
              const toP = Math.atan2(nearestP.y - ant.y, nearestP.x - ant.x);
              let diff = toP - ant.angle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              ant.angle += diff * 0.06 + wander * dt * 2;
            } else {
              ant.angle += wander * dt * 3;
            }

            // Sense food.
            for (const pile of food) {
              const d = Math.hypot(pile.x - ant.x, pile.y - ant.y);
              if (d < PICKUP_RADIUS && pile.amount > 0) {
                pile.amount -= 1;
                ant.state = "carrying";
                ant.angle = Math.atan2(nest.y - ant.y, nest.x - ant.x);
                break;
              } else if (d < SENSE_RADIUS) {
                const toFood = Math.atan2(pile.y - ant.y, pile.x - ant.x);
                let diff = toFood - ant.angle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                ant.angle += diff * 0.15;
              }
            }
          } else {
            // Carrying — head back to the nest, dropping pheromone.
            const toNest = Math.atan2(nest.y - ant.y, nest.x - ant.x);
            let diff = toNest - ant.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            ant.angle += diff * 0.12;

            if (t - ant.lastDrop > PHEROMONE_INTERVAL) {
              pheromones.push({ x: ant.x, y: ant.y, bornAt: t });
              ant.lastDrop = t;
            }

            if (Math.hypot(nest.x - ant.x, nest.y - ant.y) < NEST_RADIUS) {
              ant.state = "foraging";
              ant.angle = Math.random() * Math.PI * 2;
              collectedRef.current += 1;
              setCollected(collectedRef.current);
            }
          }

          ant.x += Math.cos(ant.angle) * ANT_SPEED * dt;
          ant.y += Math.sin(ant.angle) * ANT_SPEED * dt;
          if (ant.x < 0) ant.x = 0;
          if (ant.x > width) ant.x = width;
          if (ant.y < 0) ant.y = 0;
          if (ant.y > height) ant.y = height;
        }

        ctx.save();
        ctx.translate(ant.x, ant.y);
        ctx.rotate(ant.angle);
        const carrying = ant.state === "carrying";
        const gait = t / 55 + ant.x * 0.3;
        ctx.strokeStyle = "rgba(120, 84, 48, 0.9)";
        ctx.lineWidth = 0.7;
        for (let l = 0; l < 3; l++) {
          const lx = -0.6 + l * 1.5, sw = Math.sin(gait + l * 2.1) * 1.3;
          ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx + sw, 3.2); ctx.moveTo(lx, 0); ctx.lineTo(lx - sw, -3.2); ctx.stroke();
        }
        ctx.beginPath(); ctx.moveTo(4.4, 0); ctx.lineTo(6.4, 1.6); ctx.moveTo(4.4, 0); ctx.lineTo(6.4, -1.6); ctx.stroke();
        ctx.fillStyle = carrying ? "#8a5a2c" : "#6b4423";
        ctx.beginPath(); ctx.ellipse(-3, 0, 2.6, 1.8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0.6, 0, 1.4, 1.1, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(3.4, 0, 1.6, 1.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255, 220, 170, 0.35)";
        ctx.beginPath(); ctx.ellipse(-3.4, -0.6, 1.4, 0.7, 0, 0, Math.PI * 2); ctx.fill();
        if (carrying) {
          ctx.fillStyle = "#b8e078";
          ctx.beginPath(); ctx.ellipse(6.2, 0, 2.3, 1.7, 0, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      raf = requestAnimationFrame(draw);
    }

    function toLocal(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    }

    function onClick(e: PointerEvent) {
      const p = toLocal(e.clientX, e.clientY);
      const amount = Math.round(rand(8, 14));
      food.push({ x: p.x, y: p.y, amount, total: amount });
      setHudFaded(true);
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

  return (
    <ExperienceLayout
      title="Ant Colony"
      category="Tiny World"
      accent="#C98B3C"
      background="#100b06"
    >
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} />
        <div className={`${styles.hud} ${hudFaded ? styles.faded : ""}`}>
          <div className={styles.hudEyebrow}>A city, hidden underground</div>
          <p className={styles.hudPrompt}>
            Click to place food. The colony has no plan — just ants, and a
            trail that gets stronger every time one is used.
          </p>
        </div>
        <div className={styles.counter}>{collected} carried home</div>
      </div>
    </ExperienceLayout>
  );
}
