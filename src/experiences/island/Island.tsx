import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import styles from "./Island.module.css";
import { makeRng } from "../../lib/rng";

const GRID_W = 26;
const GRID_H = 18;

/** 0 sand, 1 sprout, 2 scrub, 3 grown, 4 lush, 5 ancient grove (interior only). */
interface LandCell {
  isLand: boolean;
  elevation: number; // 0 (coast) .. 1 (interior high ground)
  stage: number;
  age: number;
}

interface Bird {
  x: number; y: number; vx: number; vy: number; wing: number; landedAt: number | null;
}
interface Crab {
  x: number; y: number; tx: number; ty: number; pause: number;
}
interface Fish {
  x: number; y: number; t: number; dur: number; dir: number;
}
interface Toast {
  id: number; text: string; born: number;
}

const FLAVOR_EVENTS = [
  "A bottle washes ashore. Empty.",
  "Driftwood settles on the beach, salt-bleached and silent.",
  "A gull circles twice, decides against landing, and leaves.",
  "The tide pulls back further than usual, then returns as if nothing happened.",
  "Something glints in the shallows. Just a shell.",
  "A single seed pod drifts in from somewhere else entirely.",
];

function shapeParams(seed: number) {
  const rand = makeRng(seed);
  return {
    base: 0.52 + rand() * 0.14,
    a1: 0.1 + rand() * 0.14, f1: 2 + Math.floor(rand() * 3), p1: rand() * Math.PI * 2,
    a2: 0.04 + rand() * 0.08, f2: 5 + Math.floor(rand() * 4), p2: rand() * Math.PI * 2,
    squash: 1.1 + rand() * 0.4,
  };
}

function buildGrid(seed: number): LandCell[][] {
  const sp = shapeParams(seed);
  const grid: LandCell[][] = [];
  for (let r = 0; r < GRID_H; r++) {
    const row: LandCell[] = [];
    for (let c = 0; c < GRID_W; c++) {
      const nx = (c / (GRID_W - 1)) * 2 - 1;
      const ny = ((r / (GRID_H - 1)) * 2 - 1) * sp.squash;
      const radius = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);
      const threshold = sp.base + Math.sin(angle * sp.f1 + sp.p1) * sp.a1 + Math.sin(angle * sp.f2 + sp.p2) * sp.a2;
      const isLand = radius < threshold;
      const elevation = isLand ? Math.max(0, 1 - radius / Math.max(0.001, threshold)) : 0;
      row.push({ isLand, elevation, stage: 0, age: 0 });
    }
    grid.push(row);
  }
  return grid;
}

const STAGE_COLORS = ["#d9c48a", "#b8c98a", "#8fb26a", "#5f8f4e", "#3f7a45", "#2c5a37"];

export function Island() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [islandSeed, setIslandSeed] = useState(555);
  const gridRef = useRef<LandCell[][]>(buildGrid(islandSeed));
  const [raining, setRaining] = useState(false);
  const rainingRef = useRef(false);
  const [sunny, setSunny] = useState(false);
  const sunnyRef = useRef(false);
  const [windy, setWindy] = useState(false);
  const windyRef = useRef(false);
  const [lushPercent, setLushPercent] = useState(0);
  const [ancientCount, setAncientCount] = useState(0);
  const [seeded, setSeeded] = useState(0);
  const [stormsWeathered, setStormsWeathered] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const reducedMotion = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  // Recomputed per render (cheap: a few hundred cells) rather than memoized,
  // since it depends on the mutable grid ref rather than a tracked value.
  let landCount = 0;
  for (const row of gridRef.current) for (const cell of row) if (cell.isLand) landCount++;

  useEffect(() => { rainingRef.current = raining; }, [raining]);
  useEffect(() => { sunnyRef.current = sunny; }, [sunny]);
  useEffect(() => { windyRef.current = windy; }, [windy]);

  function pushToast(text: string) {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, born: performance.now() }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6200);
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
    let cellSize = 12;
    let offsetX = 0;
    let offsetY = 0;
    let raf = 0;
    const rand = makeRng(islandSeed * 7 + 3);
    let birds: Bird[] = [];
    let crabs: Crab[] = Array.from({ length: 3 }, () => ({ x: 0, y: 0, tx: 0, ty: 0, pause: rand() * 4 }));
    let fish: Fish[] = [];
    let stormTimer = 20 + rand() * 30;
    let stormActive = 0;
    let flavorTimer = 40 + rand() * 40;
    let dayClock = rand() * 500;

    // ---- terrain cache: field (smoothed land mask), distance-to-land, per-cell land colour ----
    const TS = 4;
    const tcanvas = document.createElement("canvas");
    tcanvas.width = GRID_W * TS;
    tcanvas.height = GRID_H * TS;
    const tctx = tcanvas.getContext("2d")!;
    const terrain = {
      grid: null as LandCell[][] | null,
      canvas: tcanvas,
      ctx: tctx,
      img: tctx.createImageData(GRID_W * TS, GRID_H * TS),
      field: new Float32Array(GRID_W * GRID_H),
      dist: new Float32Array(GRID_W * GRID_H),
      land: new Float32Array(GRID_W * GRID_H * 3),
      noise: Float32Array.from({ length: GRID_W * GRID_H * TS * TS }, (_, i) => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); }),
    };
    const hexRgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    function buildTerrain(grid: LandCell[][]) {
      terrain.grid = grid;
      // smoothed field
      for (let r = 0; r < GRID_H; r++) for (let c = 0; c < GRID_W; c++) {
        let sum = 0, n = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= GRID_H || cc >= GRID_W) { n++; continue; }
          sum += grid[rr][cc].isLand ? 1 : 0; n++;
        }
        const own = grid[r][c].isLand ? 1 : 0;
        terrain.field[r * GRID_W + c] = own * 0.5 + (sum / n) * 0.5;
      }
      // distance to land (chamfer-ish BFS)
      const q: number[] = [];
      terrain.dist.fill(99);
      for (let r = 0; r < GRID_H; r++) for (let c = 0; c < GRID_W; c++) if (grid[r][c].isLand) { terrain.dist[r * GRID_W + c] = 0; q.push(r * GRID_W + c); }
      for (let qi = 0; qi < q.length; qi++) {
        const i = q[qi], r = Math.floor(i / GRID_W), c = i % GRID_W;
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= GRID_H || cc >= GRID_W) continue;
          const j = rr * GRID_W + cc;
          if (terrain.dist[j] > terrain.dist[i] + 1) { terrain.dist[j] = terrain.dist[i] + 1; q.push(j); }
        }
      }
    }
    function refreshLandColours(grid: LandCell[][]) {
      for (let r = 0; r < GRID_H; r++) for (let c = 0; c < GRID_W; c++) {
        const cell = grid[r][c];
        let col: number[];
        if (cell.isLand) {
          col = hexRgb(STAGE_COLORS[cell.stage]);
          const e = 0.9 + cell.elevation * 0.14;
          col = col.map((v) => Math.min(255, v * e));
        } else {
          // water cells borrow their land neighbours' colour so the shoreline blends instead of fringing
          let sr = 0, sg = 0, sb = 0, n = 0;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            const nb = grid[r + dr]?.[c + dc];
            if (nb?.isLand) { const h = hexRgb(STAGE_COLORS[Math.min(nb.stage, 1)]); sr += h[0]; sg += h[1]; sb += h[2]; n++; }
          }
          col = n ? [sr / n, sg / n, sb / n] : [217, 196, 138];
        }
        const i = (r * GRID_W + c) * 3;
        terrain.land[i] = col[0]; terrain.land[i + 1] = col[1]; terrain.land[i + 2] = col[2];
      }
    }

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const pad = 12;
      cellSize = Math.min((width - pad * 2) / GRID_W, (height - pad * 2) / GRID_H);
      offsetX = (width - cellSize * GRID_W) / 2;
      offsetY = (height - cellSize * GRID_H) / 2;
    }

    function cellAt(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      const x = (clientX - rect.left) * (width / rect.width);
      const y = (clientY - rect.top) * (height / rect.height);
      const c = Math.floor((x - offsetX) / cellSize);
      const r = Math.floor((y - offsetY) / cellSize);
      if (r < 0 || r >= GRID_H || c < 0 || c >= GRID_W) return null;
      return { r, c };
    }

    function onClick(e: MouseEvent) {
      const cell = cellAt(e.clientX, e.clientY);
      if (!cell) return;
      const gc = gridRef.current[cell.r][cell.c];
      if (gc.isLand && gc.stage === 0) {
        gc.stage = 1;
        gc.age = 0;
        setSeeded((n) => n + 1);
      }
    }

    let tickAccum = 0;

    function tick(dt: number) {
      const grid = gridRef.current;
      const wet = rainingRef.current || stormActive > 0;
      const rainBoost = wet ? 2.4 : 1;
      const dryPenalty = sunnyRef.current && !wet ? 0.6 : 1;
      const windBoost = windyRef.current ? 1.7 : 1;
      // Interior (high elevation) cells reach the top tier; a thin coastal
      // ring never grows past scrub, so a lush island still shows a beach.
      const stageThresholds = [0, 8, 14, 20, 60];

      for (let r = 0; r < GRID_H; r++) {
        for (let c = 0; c < GRID_W; c++) {
          const cell = grid[r][c];
          if (!cell.isLand || cell.stage === 0) continue;
          const maxStage = cell.elevation > 0.45 ? 5 : cell.elevation > 0.15 ? 4 : 2;
          cell.age++;
          if (cell.stage < maxStage) {
            const needed = (stageThresholds[Math.min(cell.stage, stageThresholds.length - 1)] / rainBoost) * dryPenalty;
            if (cell.age > needed) {
              cell.stage++;
              cell.age = 0;
            }
          }
          if (cell.stage >= 2 && cell.stage < 5) {
            const spreadChance = (cell.stage >= 3 ? 0.03 : 0.015) * rainBoost;
            if (rand() < spreadChance) {
              const reach = windyRef.current ? 2 : 1;
              const dr = Math.floor(rand() * (2 * reach + 1)) - reach;
              const dc = Math.floor(rand() * (2 * reach + 1)) - reach;
              const nr = r + dr;
              const nc = c + dc;
              if (nr >= 0 && nr < GRID_H && nc >= 0 && nc < GRID_W && (dr !== 0 || dc !== 0)) {
                const neighbor = grid[nr][nc];
                if (neighbor.isLand && neighbor.stage === 0 && rand() < windBoost / (Math.abs(dr) + Math.abs(dc))) {
                  neighbor.stage = 1;
                  neighbor.age = 0;
                }
              }
            }
          }
        }
      }

      let lush = 0, vegetated = 0, ancient = 0;
      for (const row of grid) {
        for (const cell of row) {
          if (!cell.isLand) continue;
          if (cell.stage >= 4) lush++;
          if (cell.stage === 5) ancient++;
          if (cell.stage >= 2) vegetated++;
        }
      }
      setLushPercent(landCount > 0 ? Math.round((lush / landCount) * 100) : 0);
      setAncientCount(ancient);

      if (birds.length < 5 && vegetated / Math.max(1, landCount) > 0.2 && rand() < 0.3) {
        birds.push({ x: width / 2, y: height / 2, vx: (rand() - 0.5) * 30, vy: (rand() - 0.5) * 30, wing: rand() * Math.PI, landedAt: null });
      }
      if (fish.length < 3 && rand() < 0.5) {
        fish.push({ x: rand() * width, y: 0, t: 0, dur: 0.9 + rand() * 0.6, dir: rand() < 0.5 ? -1 : 1 });
      }

      stormTimer -= dt * 20;
      if (stormTimer <= 0 && stormActive <= 0) {
        stormActive = 6 + rand() * 6;
        stormTimer = 45 + rand() * 60;
      }
      if (stormActive > 0) {
        stormActive -= dt * 20;
        if (stormActive <= 0) setStormsWeathered((n) => n + 1);
      }

      flavorTimer -= dt * 20;
      if (flavorTimer <= 0) {
        flavorTimer = 45 + rand() * 55;
        pushToast(FLAVOR_EVENTS[Math.floor(rand() * FLAVOR_EVENTS.length)]);
      }
    }

    let last = performance.now();

    function draw(t: number) {
      const dt = Math.min((t - last) / 1000, 0.05);
      last = t;

      if (!reducedMotion.current) {
        tickAccum += dt;
        if (tickAccum > 0.5) {
          tickAccum = 0;
          tick(0.5);
        }
        dayClock += dt;

        for (const b of birds) {
          b.wing += dt * 14;
          if (b.landedAt !== null) {
            if (rand() < dt * 0.15) b.landedAt = null;
          } else {
            b.vx += (rand() - 0.5) * 6 * dt;
            b.vy += (rand() - 0.5) * 6 * dt;
            const speed = Math.hypot(b.vx, b.vy);
            if (speed > 40) { b.vx = (b.vx / speed) * 40; b.vy = (b.vy / speed) * 40; }
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            if (b.x < 0 || b.x > width) b.vx *= -1;
            if (b.y < 0 || b.y > height) b.vy *= -1;
            b.x = Math.max(0, Math.min(width, b.x));
            b.y = Math.max(0, Math.min(height, b.y));
            if (rand() < dt * 0.02) b.landedAt = performance.now();
          }
        }

        for (const cr of crabs) {
          cr.pause -= dt;
          if (cr.pause <= 0 && Math.hypot(cr.tx - cr.x, cr.ty - cr.y) < 2) {
            // pick a new spot on the beach ring
            let placed = false;
            for (let tries = 0; tries < 10 && !placed; tries++) {
              const r = Math.floor(rand() * GRID_H);
              const c = Math.floor(rand() * GRID_W);
              const cell = gridRef.current[r]?.[c];
              if (cell?.isLand && cell.elevation < 0.35) {
                cr.tx = offsetX + (c + 0.5) * cellSize;
                cr.ty = offsetY + (r + 0.5) * cellSize;
                placed = true;
              }
            }
            cr.pause = 3 + rand() * 6;
          }
          const dx = cr.tx - cr.x, dy = cr.ty - cr.y;
          const d = Math.hypot(dx, dy);
          if (d > 1) {
            cr.x += (dx / d) * 14 * dt;
            cr.y += (dy / d) * 14 * dt;
          }
        }

        fish = fish.filter((f) => f.t < f.dur);
        for (const f of fish) f.t += dt;
      }

      const dayT = (Math.sin(dayClock / 45) + 1) / 2; // 0 night .. 1 day
      const stormT = Math.min(1, Math.max(0, stormActive) / 4);
      const skyDark = stormT * 0.6;
      const wet = rainingRef.current || stormActive > 0;
      const waterBase = { r: 13 + dayT * 8, g: 31 + dayT * 30, b: 46 + dayT * 40 };
      const wR = Math.max(6, waterBase.r * (1 - skyDark));
      const wG = Math.max(10, waterBase.g * (1 - skyDark));
      const wB = Math.max(16, waterBase.b * (1 - skyDark));

      ctx.fillStyle = `rgb(${wR | 0},${wG | 0},${wB | 0})`;
      ctx.fillRect(0, 0, width, height);

      const grid = gridRef.current;
      if (terrain.grid !== grid) buildTerrain(grid);
      refreshLandColours(grid);

      // terrain is painted into a small offscreen image (4px per cell) and scaled up with smoothing,
      // so the coast becomes an organic edge instead of a stair-step of squares
      const S = TS;
      const img = terrain.img;
      const px = img.data;
      const lit = 0.8 + dayT * 0.28 - skyDark * 0.2;
      for (let y = 0; y < GRID_H * S; y++) {
        for (let x = 0; x < GRID_W * S; x++) {
          const gx = (x + 0.5) / S - 0.5, gy = (y + 0.5) / S - 0.5;
          const x0 = Math.max(0, Math.min(GRID_W - 2, Math.floor(gx))), y0 = Math.max(0, Math.min(GRID_H - 2, Math.floor(gy)));
          const fx = Math.max(0, Math.min(1, gx - x0)), fy = Math.max(0, Math.min(1, gy - y0));
          const i00 = y0 * GRID_W + x0, i10 = i00 + 1, i01 = i00 + GRID_W, i11 = i01 + 1;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          let f = terrain.field[i00] * w00 + terrain.field[i10] * w10 + terrain.field[i01] * w01 + terrain.field[i11] * w11;
          f += (terrain.noise[(y * GRID_W * S + x) % terrain.noise.length] - 0.5) * 0.12;
          const dist = terrain.dist[i00] * w00 + terrain.dist[i10] * w10 + terrain.dist[i01] * w01 + terrain.dist[i11] * w11;
          const o = (y * GRID_W * S + x) * 4;
          let rr: number, gg: number, bb: number;
          if (f > 0.5) {
            const k = Math.min(1, (f - 0.5) * 4);
            const lc = terrain.land;
            rr = lc[i00 * 3] * w00 + lc[i10 * 3] * w10 + lc[i01 * 3] * w01 + lc[i11 * 3] * w11;
            gg = lc[i00 * 3 + 1] * w00 + lc[i10 * 3 + 1] * w10 + lc[i01 * 3 + 1] * w01 + lc[i11 * 3 + 1] * w11;
            bb = lc[i00 * 3 + 2] * w00 + lc[i10 * 3 + 2] * w10 + lc[i01 * 3 + 2] * w01 + lc[i11 * 3 + 2] * w11;
            // wet sand where land meets water, darker/greener inland
            const shore = 1 - k;
            rr = rr * (1 - shore * 0.25) + 232 * shore * 0.25;
            gg = gg * (1 - shore * 0.25) + 214 * shore * 0.25;
            bb = bb * (1 - shore * 0.25) + 160 * shore * 0.25;
            rr *= lit; gg *= lit; bb *= lit;
          } else {
            const d = Math.min(1, Math.max(0, (dist - 0.4) / 3.2));
            // shallows glow turquoise over pale sand; the open sea falls away to the deep colour
            rr = (wR + 8) * d + (wR + 40 + 40 * dayT) * (1 - d) * 0.6 + 38 * (1 - d) * (0.4 + dayT * 0.6) * (1 - skyDark);
            gg = (wG + 12) * d + (wG + 78 + 60 * dayT) * (1 - d) * 0.9;
            bb = (wB + 14) * d + (wB + 74 + 50 * dayT) * (1 - d) * 0.9;
            // foam line at the coast
            const foam = Math.max(0, 1 - Math.abs(f - 0.42) / 0.1) * (0.55 + 0.45 * Math.sin(t / 700 + x * 0.35 + y * 0.2));
            rr += foam * 140; gg += foam * 150; bb += foam * 150;
          }
          px[o] = rr; px[o + 1] = gg; px[o + 2] = bb; px[o + 3] = 255;
        }
      }
      terrain.ctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(terrain.canvas, offsetX, offsetY, GRID_W * cellSize, GRID_H * cellSize);

      // slow caustic ripples over open water
      if (!reducedMotion.current) {
        ctx.lineWidth = 1;
        for (let i = 0; i < 46; i++) {
          const wx = offsetX + ((i * 137.5) % (GRID_W * cellSize));
          const wy = offsetY + ((i * 71.3) % (GRID_H * cellSize));
          const gc = Math.floor((wx - offsetX) / cellSize), gr = Math.floor((wy - offsetY) / cellSize);
          const cell = grid[gr]?.[gc];
          if (!cell || cell.isLand || terrain.dist[gr * GRID_W + gc] < 1.2) continue;
          const ph = (t / 2600 + i * 0.37) % 1;
          ctx.strokeStyle = `rgba(190,225,240,${0.22 * Math.sin(ph * Math.PI)})`;
          ctx.beginPath();
          ctx.ellipse(wx, wy, 5 + ph * 8, (5 + ph * 8) * 0.38, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // trees and growth, with soft shadows
      for (let r = 0; r < GRID_H; r++) {
        for (let c = 0; c < GRID_W; c++) {
          const cell = grid[r][c];
          if (!cell.isLand || cell.stage < 1) continue;
          const cx = offsetX + (c + 0.5) * cellSize, cy = offsetY + (r + 0.5) * cellSize;
          const hsh = (n: number) => { const v = Math.sin((r * 31 + c * 17 + n) * 12.9898) * 43758.5453; return v - Math.floor(v); };
          const sway = reducedMotion.current ? 0 : Math.sin(t / 1100 + c * 0.7 + r * 0.4) * 0.6;
          if (cell.stage === 1 || cell.stage === 2) {
            ctx.strokeStyle = cell.stage === 1 ? "rgba(120,160,70,0.9)" : "rgba(80,130,60,0.95)";
            ctx.lineWidth = 1.2;
            const n = cell.stage === 1 ? 2 : 4;
            for (let k = 0; k < n; k++) {
              const bx = cx + (hsh(k) - 0.5) * cellSize * 0.7, by = cy + (hsh(k + 9) - 0.3) * cellSize * 0.5;
              ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + sway, by - cellSize * (0.22 + hsh(k + 3) * 0.14)); ctx.stroke();
            }
            continue;
          }
          const count = cell.stage === 3 ? 2 : cell.stage === 4 ? 3 : 4;
          for (let k = 0; k < count; k++) {
            const tx = cx + (hsh(k) - 0.5) * cellSize * 0.55, ty = cy + (hsh(k + 5) - 0.4) * cellSize * 0.5;
            const tr = cellSize * (cell.stage === 5 ? 0.3 : 0.22 + hsh(k + 2) * 0.06);
            ctx.fillStyle = "rgba(0,0,0,0.22)";
            ctx.beginPath(); ctx.ellipse(tx + tr * 0.35, ty + tr * 0.55, tr * 0.95, tr * 0.45, 0, 0, Math.PI * 2); ctx.fill();
            const tg = ctx.createRadialGradient(tx + sway - tr * 0.3, ty - tr * 0.3, 0, tx + sway, ty, tr);
            const base = cell.stage === 5 ? [48, 100, 60] : cell.stage === 4 ? [66, 128, 66] : [92, 150, 72];
            tg.addColorStop(0, `rgb(${base[0] + 45},${base[1] + 45},${base[2] + 30})`);
            tg.addColorStop(1, `rgb(${base[0] * lit | 0},${base[1] * lit | 0},${base[2] * lit | 0})`);
            ctx.fillStyle = tg;
            ctx.beginPath(); ctx.arc(tx + sway, ty, tr, 0, Math.PI * 2); ctx.fill();
          }
          if (cell.stage === 4 && hsh(40) > 0.55) {
            ctx.fillStyle = hsh(41) > 0.5 ? "#f4a8c4" : "#f6e07a";
            ctx.beginPath(); ctx.arc(cx + (hsh(42) - 0.5) * cellSize * 0.5, cy + (hsh(43) - 0.5) * cellSize * 0.4, 1.6, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      if (wet) {
        ctx.fillStyle = "rgba(110,150,200,0.10)";
        ctx.fillRect(0, 0, width, height);
      }

      // Rain streaks
      if ((rainingRef.current || stormActive > 0) && !reducedMotion.current) {
        ctx.strokeStyle = "rgba(200,220,240,0.35)";
        ctx.lineWidth = 1;
        const n = stormActive > 0 ? 70 : 40;
        for (let i = 0; i < n; i++) {
          const rx = (i * 53 + (t / 12) % 400) % width;
          const ry = (i * 91 + (t / 6)) % height;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 3, ry + 9);
          ctx.stroke();
        }
      }

      // Sun glow
      if (sunnyRef.current && stormActive <= 0) {
        const g = ctx.createRadialGradient(width * 0.82, height * 0.14, 2, width * 0.82, height * 0.14, 60);
        g.addColorStop(0, "rgba(255,224,150,0.55)");
        g.addColorStop(1, "rgba(255,224,150,0)");
        ctx.fillStyle = g;
        ctx.fillRect(width * 0.6, 0, width * 0.4, height * 0.4);
      }

      // Crabs
      ctx.fillStyle = "#c9694f";
      for (const cr of crabs) {
        ctx.beginPath();
        ctx.ellipse(cr.x, cr.y, 3, 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fish arcs
      ctx.strokeStyle = "rgba(180,210,230,0.7)";
      ctx.lineWidth = 1.4;
      for (const f of fish) {
        const p = f.t / f.dur;
        const fx = f.x + f.dir * p * 26;
        const fy = height * 0.12 + Math.sin(p * Math.PI) * -16 + height * 0.05;
        ctx.beginPath();
        ctx.moveTo(fx - 3, fy + 1);
        ctx.quadraticCurveTo(fx, fy - 3, fx + 3, fy + 1);
        ctx.stroke();
      }

      // Birds
      ctx.strokeStyle = "#e8e3d4";
      ctx.lineWidth = 1.4;
      for (const b of birds) {
        const flap = b.landedAt === null ? Math.sin(b.wing) * 2.5 : 0;
        ctx.beginPath();
        ctx.moveTo(b.x - 4, b.y - flap);
        ctx.lineTo(b.x, b.y - 2.5);
        ctx.lineTo(b.x + 4, b.y - flap);
        ctx.stroke();
      }

      raf = requestAnimationFrame(draw);
    }

    resize();
    raf = requestAnimationFrame(draw);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    canvas.addEventListener("click", onClick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("click", onClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [islandSeed]);

  function newIsland() {
    const next = Math.floor(Math.random() * 100000);
    gridRef.current = buildGrid(next);
    setIslandSeed(next);
    setSeeded(0);
    setStormsWeathered(0);
    setToasts([]);
  }

  return (
    <ExperienceLayout title="Island" category="Tiny World" accent="#7fa85f" background="#0d1f2e">
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} />

        <div className={styles.toasts}>
          {toasts.map((tst) => (
            <div key={tst.id} className={styles.toast}>{tst.text}</div>
          ))}
        </div>

        <div className={styles.hud}>
          <p className={styles.hint}>Click bare land to plant a seed. Everything after that spreads on its own.</p>
          <div className={styles.readout}>
            {lushPercent}% grown &middot; {ancientCount} ancient groves &middot; {seeded} seeds planted &middot; {stormsWeathered} storms weathered
          </div>
          <div className={styles.tools}>
            <button type="button" className={`${styles.toolButton} ${raining ? styles.toolOn : ""}`} onClick={() => setRaining((r) => !r)}>
              {raining ? "Let it clear up" : "Bring the rain"}
            </button>
            <button type="button" className={`${styles.toolButton} ${sunny ? styles.toolOn : ""}`} onClick={() => setSunny((s) => !s)}>
              {sunny ? "Let clouds back in" : "Bring out the sun"}
            </button>
            <button type="button" className={`${styles.toolButton} ${windy ? styles.toolOn : ""}`} onClick={() => setWindy((w) => !w)}>
              {windy ? "Let the wind settle" : "Stir up the wind"}
            </button>
            <button type="button" className={styles.toolButton} onClick={newIsland}>
              A new island
            </button>
          </div>
        </div>
      </div>
    </ExperienceLayout>
  );
}
