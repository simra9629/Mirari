import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import styles from "./Tidepool.module.css";
import { makeRng } from "../../lib/rng";

interface Fish {
  x: number;
  y: number;
  vx: number;
  hue: number;
  size: number;
  startled: number;
}

interface Crab {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  size: number;
  wiggle: number;
  startled: number;
}

// Deterministic rock silhouette so the shoreline is stable across renders.
// Scrambles the seed before it enters the LCG below. A plain LCG's very
// first output is a smooth function of the seed, so sequential seeds
// (level * k + c) would otherwise produce long runs of near-identical
// early results — this hash breaks that up.

export function Tidepool() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hudFaded, setHudFaded] = useState(false);
  const [tideState, setTideState] = useState("Tide: rising");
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
    let fish: Fish[] = [];
    let crabs: Crab[] = [];
    let lastTideDir = 0;

    const rand = (a: number, b: number) => a + Math.random() * (b - a);

    function seed() {
      const rng = makeRng(77);
      fish = Array.from({ length: 7 }, () => ({
        x: rand(0, width),
        y: height * (0.72 + rng() * 0.22),
        vx: rand(-14, 14) || 10,
        hue: rand(175, 200),
        size: rand(3, 5.5),
        startled: 0,
      }));
      crabs = Array.from({ length: 6 }, (_, i) => {
        const homeX = ((i + 0.5) / 6) * width + rand(-20, 20);
        const homeY = height * (0.5 + rng() * 0.14);
        return { homeX, homeY, x: homeX, y: homeY, size: rand(4, 6), wiggle: Math.random() * Math.PI * 2, startled: 0 };
      });
    }

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    }

    let lastT = performance.now();

    function draw(t: number) {
      const dt = Math.min((t - lastT) / 1000, 0.05);
      lastT = t;

      const tidePhase = reducedMotion.current ? 0 : Math.sin(t * 0.00013);
      const tideDir = Math.cos(t * 0.00013);
      if (Math.sign(tideDir) !== Math.sign(lastTideDir) && Math.abs(tideDir) > 0.02) {
        lastTideDir = tideDir;
        setTideState(tideDir > 0 ? "Tide: rising" : "Tide: falling");
      }
      const waterY = height * 0.62 + tidePhase * height * 0.16;

      // dusk sky, a low sun, then wet rock shelves that the tide covers and uncovers
      const sky = ctx.createLinearGradient(0, 0, 0, height * 0.45);
      sky.addColorStop(0, "#14243a");
      sky.addColorStop(0.7, "#35506a");
      sky.addColorStop(1, "#c98f72");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height * 0.5);
      const sunX = width * 0.74, sunY = height * 0.36;
      const sunG = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, height * 0.3);
      sunG.addColorStop(0, "rgba(255, 214, 160, 0.85)");
      sunG.addColorStop(0.25, "rgba(255, 170, 120, 0.35)");
      sunG.addColorStop(1, "rgba(255, 150, 110, 0)");
      ctx.fillStyle = sunG;
      ctx.fillRect(0, 0, width, height * 0.5);
      ctx.fillStyle = "#ffe6c2";
      ctx.beginPath(); ctx.arc(sunX, sunY, 14, 0, Math.PI * 2); ctx.fill();
      const shelf = ctx.createLinearGradient(0, height * 0.4, 0, height);
      shelf.addColorStop(0, "#26393a");
      shelf.addColorStop(0.5, "#1a2a2c");
      shelf.addColorStop(1, "#0c1618");
      ctx.fillStyle = shelf;
      ctx.fillRect(0, height * 0.42, width, height * 0.58);
      const rockRng = makeRng(13);
      ctx.fillStyle = "#1a2b2c";
      ctx.beginPath();
      ctx.moveTo(0, height * 0.46);
      for (let rx = 0; rx <= width + 1; rx += width / 18) {
        ctx.lineTo(rx, height * (0.4 + rockRng() * 0.07));
        ctx.lineTo(rx + width / 36, height * (0.42 + rockRng() * 0.06));
      }
      ctx.lineTo(width, height * 0.5);
      ctx.closePath();
      ctx.fill();
      // rock slabs with highlight edges, barnacle dots, and weed
      const slabRng = makeRng(77);
      for (let i = 0; i < 16; i++) {
        const sx = slabRng() * width, sy = height * (0.46 + slabRng() * 0.4), sw = 50 + slabRng() * 110, sh = 16 + slabRng() * 26;
        const sg = ctx.createLinearGradient(0, sy - sh, 0, sy + sh);
        sg.addColorStop(0, "#3d5352");
        sg.addColorStop(1, "#1d2d2d");
        ctx.fillStyle = sg;
        ctx.beginPath(); ctx.ellipse(sx, sy, sw, sh, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(210, 235, 225, 0.12)";
        ctx.beginPath(); ctx.ellipse(sx - sw * 0.1, sy - sh * 0.35, sw * 0.7, sh * 0.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(225, 225, 210, 0.55)";
        for (let k = 0; k < 7; k++) { ctx.beginPath(); ctx.arc(sx + (slabRng() - 0.5) * sw * 1.3, sy + (slabRng() - 0.2) * sh, 1.4, 0, Math.PI * 2); ctx.fill(); }
        if (slabRng() > 0.5) {
          ctx.strokeStyle = "rgba(90, 140, 70, 0.8)"; ctx.lineWidth = 1.6; ctx.lineCap = "round";
          for (let k = 0; k < 4; k++) { const wx = sx + (k - 1.5) * 4; ctx.beginPath(); ctx.moveTo(wx, sy + sh * 0.5); ctx.quadraticCurveTo(wx + Math.sin(t / 700 + k + i) * 4, sy - sh * 0.4, wx + Math.sin(t / 600 + k) * 6, sy - sh * 1.1); ctx.stroke(); }
        }
      }
      // sea stars and anemones in the tidal band
      const lifeRng = makeRng(31);
      for (let i = 0; i < 9; i++) {
        const lx = lifeRng() * width, ly = height * (0.58 + lifeRng() * 0.3);
        if (i % 3 === 0) {
          ctx.fillStyle = "#e08a5a";
          ctx.beginPath();
          for (let p = 0; p < 10; p++) { const ang = (p / 10) * Math.PI * 2 - Math.PI / 2, rr = p % 2 ? 3.5 : 9; ctx.lineTo(lx + Math.cos(ang) * rr, ly + Math.sin(ang) * rr); }
          ctx.closePath(); ctx.fill();
        } else {
          ctx.fillStyle = i % 3 === 1 ? "#6fd4a6" : "#d56fb0";
          ctx.beginPath(); ctx.arc(lx, ly, 6, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.2;
          for (let p = 0; p < 9; p++) { const ang = (p / 9) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(lx + Math.cos(ang) * 5, ly + Math.sin(ang) * 5); ctx.lineTo(lx + Math.cos(ang) * (9 + Math.sin(t / 500 + p) * 1.5), ly + Math.sin(ang) * (9 + Math.sin(t / 500 + p) * 1.5)); ctx.stroke(); }
        }
      }

      // Crabs / tidepool life — visible only when the water has pulled back past them.
      for (const crab of crabs) {
        const exposed = waterY < crab.homeY - 4;
        crab.wiggle += dt * (exposed ? 3 : 0.5);

        if (!reducedMotion.current && exposed && crab.startled <= 0) {
          crab.x += Math.sin(crab.wiggle * 0.4) * 3 * dt;
        }
        if (crab.startled > 0) {
          crab.startled -= dt;
          crab.x += (crab.x > crab.homeX ? 1 : -1) * 30 * dt;
        } else if (Math.abs(crab.x - crab.homeX) > 0.5) {
          crab.x += (crab.homeX - crab.x) * dt * 1.5;
        }

        const alpha = exposed ? Math.min(1, (crab.homeY - waterY) / 20) : 0;
        if (alpha <= 0.02) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.fillStyle = "#d97a4d";
        for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(crab.x + side * (crab.size + 3), crab.y - crab.size * 0.55, crab.size * 0.34, 0, Math.PI * 2); ctx.fill(); }
        const legLift = Math.sin(crab.wiggle) * 1.2;
        ctx.beginPath();
        ctx.ellipse(crab.x, crab.y, crab.size, crab.size * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#d97a4d";
        ctx.lineWidth = 1;
        for (const side of [-1, 1]) {
          for (let l = 0; l < 2; l++) {
            ctx.beginPath();
            ctx.moveTo(crab.x + side * crab.size * 0.6, crab.y);
            ctx.lineTo(crab.x + side * (crab.size + 4), crab.y + (l === 0 ? -3 : 3) + legLift * side);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Water: translucent body, light shafts, a rolling foam edge
      const waterGrad = ctx.createLinearGradient(0, waterY, 0, height);
      waterGrad.addColorStop(0, "rgba(90, 190, 190, 0.5)");
      waterGrad.addColorStop(1, "rgba(8, 42, 54, 0.82)");
      ctx.fillStyle = waterGrad;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 10) ctx.lineTo(x, waterY + Math.sin(x * 0.02 + t / 600) * 2.5 + Math.sin(x * 0.05 - t / 420) * 1.2);
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 5; i++) {
        const gx = width * (0.1 + i * 0.2) + Math.sin(t / 2400 + i) * 30;
        const gg = ctx.createLinearGradient(gx, waterY, gx + 60, height);
        gg.addColorStop(0, "rgba(170, 240, 230, 0.12)");
        gg.addColorStop(1, "rgba(170, 240, 230, 0)");
        ctx.fillStyle = gg;
        ctx.beginPath(); ctx.moveTo(gx, waterY); ctx.lineTo(gx + 34, waterY); ctx.lineTo(gx + 100, height); ctx.lineTo(gx + 40, height); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      ctx.strokeStyle = "rgba(235, 252, 248, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= width; x += 10) { const y = waterY + Math.sin(x * 0.02 + t / 600) * 2.5 + Math.sin(x * 0.05 - t / 420) * 1.2; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();

      // Fish — stay submerged, dart when startled.
      for (const f of fish) {
        if (!reducedMotion.current) {
          if (f.startled > 0) {
            f.startled -= dt;
          }
          f.x += f.vx * (f.startled > 0 ? 3 : 1) * dt;
          if (f.x < -10) f.x = width + 10;
          if (f.x > width + 10) f.x = -10;
          const desiredY = Math.max(f.y, waterY + 14);
          f.y += (desiredY - f.y) * dt * 1.2 + Math.sin(t * 0.001 + f.x) * 0.15;
        }
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.scale(f.vx < 0 ? -1 : 1, 1);
        const fg = ctx.createLinearGradient(0, -f.size * 0.5, 0, f.size * 0.5);
        fg.addColorStop(0, `hsla(${f.hue}, 75%, 62%, 0.95)`);
        fg.addColorStop(1, `hsla(${f.hue}, 60%, 82%, 0.95)`);
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(0, 0, f.size, f.size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0b1a1e";
        ctx.beginPath(); ctx.arc(f.size * 0.55, -f.size * 0.08, Math.max(1, f.size * 0.1), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `hsla(${f.hue}, 70%, 65%, 0.9)`;
        ctx.beginPath();
        ctx.moveTo(-f.size, 0);
        ctx.lineTo(-f.size - 4, -3);
        ctx.lineTo(-f.size - 4, 3);
        ctx.closePath();
        ctx.fill();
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
      for (const crab of crabs) {
        if (Math.hypot(crab.x - p.x, crab.y - p.y) < 24) crab.startled = 0.8;
      }
      for (const f of fish) {
        if (Math.hypot(f.x - p.x, f.y - p.y) < 40) {
          f.startled = 0.6;
          f.vx = f.x < p.x ? -rand(30, 50) : rand(30, 50);
        }
      }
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
      title="Tidepool"
      category="Tiny World"
      accent="#70C5C1"
      background="#071417"
    >
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} />
        <div className={`${styles.hud} ${hudFaded ? styles.faded : ""}`}>
          <div className={styles.hudEyebrow}>A whole ecosystem, in one pool</div>
          <p className={styles.hudPrompt}>
            The tide moves on its own. Crabs come out when it pulls back —
            click near one to see it scuttle.
          </p>
        </div>
        <div className={styles.tideLabel}>{tideState}</div>
      </div>
    </ExperienceLayout>
  );
}
