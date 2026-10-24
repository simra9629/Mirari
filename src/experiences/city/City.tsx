import { useEffect, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import styles from "./City.module.css";
import { hashSeed, makeRng } from "../../lib/rng";

type BuiltType = "road" | "bridge" | "building" | "park" | "plaza" | "school" | "hospital" | "factory";
type CellType = BuiltType | "empty" | "water";
type Use = "residential" | "commercial";

interface Cell {
  type: CellType;
  level: number; // building level 1-3
  age: number;
  factoryCapped: boolean; // buildings grown next to a factory never reach level 3
  use: Use;
}

type Tool = "road" | "park" | "plaza" | "school" | "hospital" | "factory" | "bulldoze";

// Soft practical ceiling so an endless session can't grow the sparse map
// without bound — comfortably beyond anything a normal session reaches.
const MAX_DIM = 64;
const EXPAND_MARGIN = 3;
const EXPAND_STEP = 4;
// Fraction of the current grid that must already hold a road, building, or
// other placed cell before the grid is allowed to expand further.
const MIN_OCCUPANCY_TO_EXPAND = 0.22;


/** A per-cell hash in [0,1), independent of iteration order — used for
 * terrain and stable color variants so any cell anywhere can be computed
 * on demand as the city expands, with no need to remember it. */
function cellHash(r: number, c: number, salt: number): number {
  return hashSeed(hashSeed(r * 92821 + c * 1000003) ^ salt) / 4294967295;
}

interface WorldShape {
  base: number;
  amp1: number;
  freq1: number;
  phase1: number;
  amp2: number;
  freq2: number;
  phase2: number;
}

function makeWorldShape(seed: number): WorldShape {
  const rand = makeRng(seed);
  return {
    base: rand() * 4 - 2,
    amp1: 2 + rand() * 2,
    freq1: 0.12 + rand() * 0.08,
    phase1: rand() * Math.PI * 2,
    amp2: 1 + rand() * 1.5,
    freq2: 0.3 + rand() * 0.15,
    phase2: rand() * Math.PI * 2,
  };
}

/** The river's row at any column — a smooth deterministic function, not a
 * random walk, so it can be evaluated for new columns in either direction
 * as the city's bounds expand. */
function riverRowAt(col: number, shape: WorldShape): number {
  return shape.base + Math.sin(col * shape.freq1 + shape.phase1) * shape.amp1 + Math.sin(col * shape.freq2 + shape.phase2) * shape.amp2;
}

function newBuilding(use: Use, factoryCapped: boolean): Cell {
  return { type: "building", level: 1, age: 0, factoryCapped, use };
}

function builtCell(type: BuiltType): Cell {
  return { type, level: 0, age: 0, factoryCapped: false, use: "residential" };
}

function terrainCell(type: "empty" | "water"): Cell {
  return { type, level: 0, age: 0, factoryCapped: false, use: "residential" };
}

interface Bounds {
  minR: number;
  maxR: number;
  minC: number;
  maxC: number;
}

const RESIDENTIAL_COLORS = [
  ["#c9a15a", "#d9b26e", "#b88f4a"],
  ["#e0b877", "#eec78d", "#cca464"],
  ["#f0c88a", "#f7d79e", "#dcb570"],
];
const COMMERCIAL_COLORS = [
  ["#6f8fae", "#7fa0bc", "#5f7c96"],
  ["#7fa8c9", "#8fb8d6", "#6f92ae"],
  ["#8fd6e0", "#a6e2ea", "#78bfc9"],
];

export function City() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldSeedRef = useRef(9001);
  const shapeRef = useRef(makeWorldShape(9001));
  const cellsRef = useRef(new Map<string, Cell>());
  const boundsRef = useRef<Bounds>({ minR: -5, maxR: 5, minC: -7, maxC: 7 });
  const placedRef = useRef<Bounds>({ minR: Infinity, maxR: -Infinity, minC: Infinity, maxC: -Infinity });
  const [tool, setTool] = useState<Tool>("road");
  const [population, setPopulation] = useState(0);
  const [jobs, setJobs] = useState(0);
  const [ticks, setTicks] = useState(0);
  const [gridLabel, setGridLabel] = useState("11 × 15 blocks");
  const toolRef = useRef(tool);
  const rngRef = useRef(makeRng(4242));
  const reducedMotion = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);

  useEffect(() => {
    const canvasRaw = canvasRef.current;
    if (!canvasRaw) return;
    const canvas = canvasRaw as HTMLCanvasElement;
    const ctxRaw = canvas.getContext("2d");
    if (!ctxRaw) return;
    const ctx = ctxRaw as CanvasRenderingContext2D;

    let width = 0;
    let height = 0;
    let cellSize = 20;
    let offsetX = 0;
    let offsetY = 0;
    let raf = 0;

    function key(r: number, c: number) {
      return `${r},${c}`;
    }

    function isWater(r: number, c: number) {
      const row = riverRowAt(c, shapeRef.current);
      return r >= Math.floor(row) && r <= Math.floor(row) + 1;
    }

    function getCell(r: number, c: number): Cell {
      const found = cellsRef.current.get(key(r, c));
      if (found) return found;
      return terrainCell(isWater(r, c) ? "water" : "empty");
    }

    function setCell(r: number, c: number, cell: Cell) {
      cellsRef.current.set(key(r, c), cell);
      const p = placedRef.current;
      p.minR = Math.min(p.minR, r);
      p.maxR = Math.max(p.maxR, r);
      p.minC = Math.min(p.minC, c);
      p.maxC = Math.max(p.maxC, c);
    }

    function clearCell(r: number, c: number) {
      cellsRef.current.delete(key(r, c));
    }

    function recomputeLayout() {
      const b = boundsRef.current;
      const gridW = b.maxC - b.minC + 1;
      const gridH = b.maxR - b.minR + 1;
      const pad = 16;
      cellSize = Math.min((width - pad * 2) / gridW, (height - pad * 2) / gridH);
      offsetX = (width - cellSize * gridW) / 2;
      offsetY = (height - cellSize * gridH) / 2;
    }

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      recomputeLayout();
    }

    function maybeExpand() {
      const b = boundsRef.current;
      const p = placedRef.current;
      // Placed cells are a sparse, branching shape (roads and the buildings
      // that grow along them) inside a rectangular grid. A single road tile
      // near one edge used to expand that whole edge, ballooning the grid
      // into mostly-empty space far from anywhere the city had reached.
      // Require the current grid to already be reasonably built out before
      // it's allowed to grow again, so the grid tracks the city rather than
      // outrunning it.
      const gridW = b.maxC - b.minC + 1;
      const gridH = b.maxR - b.minR + 1;
      const occupancy = cellsRef.current.size / (gridW * gridH);
      if (occupancy < MIN_OCCUPANCY_TO_EXPAND) return;
      let changed = false;
      if (p.minR - b.minR <= EXPAND_MARGIN && b.maxR - b.minR < MAX_DIM) { b.minR -= EXPAND_STEP; changed = true; }
      if (b.maxR - p.maxR <= EXPAND_MARGIN && b.maxR - b.minR < MAX_DIM) { b.maxR += EXPAND_STEP; changed = true; }
      if (p.minC - b.minC <= EXPAND_MARGIN && b.maxC - b.minC < MAX_DIM) { b.minC -= EXPAND_STEP; changed = true; }
      if (b.maxC - p.maxC <= EXPAND_MARGIN && b.maxC - b.minC < MAX_DIM) { b.maxC += EXPAND_STEP; changed = true; }
      if (changed) {
        recomputeLayout();
        setGridLabel(`${b.maxR - b.minR + 1} × ${b.maxC - b.minC + 1} blocks`);
      }
    }

    function isRoadLike(cell: Cell) {
      return cell.type === "road" || cell.type === "bridge";
    }

    function neighborCount(r: number, c: number, radius: number, predicate: (cell: Cell) => boolean) {
      let count = 0;
      for (let dr = -radius; dr <= radius; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          if (dr === 0 && dc === 0) continue;
          if (radius === 1 && Math.abs(dr) + Math.abs(dc) > 1) continue; // 4-directional at radius 1
          if (predicate(getCell(r + dr, c + dc))) count++;
        }
      }
      return count;
    }

    function tick() {
      const rand = rngRef.current;
      const b = boundsRef.current;

      // Age existing buildings and consider upgrades, over the current view.
      for (const [k, cell] of cellsRef.current) {
        if (cell.type !== "building") continue;
        cell.age++;
        const [r, c] = k.split(",").map(Number);
        if (cell.level === 1 && cell.age > 3) {
          const density = neighborCount(r, c, 1, (n) => n.type === "building" || isRoadLike(n));
          const schoolBoost = neighborCount(r, c, 1, (n) => n.type === "school") > 0 ? 0.12 : 0;
          if (density >= 2 && rand() < 0.14 + schoolBoost) {
            cell.level = 2;
            cell.age = 0;
          }
        } else if (cell.level === 2 && cell.age > 4 && !cell.factoryCapped) {
          const density = neighborCount(r, c, 1, (n) => n.type === "building" || isRoadLike(n));
          const hospitalBoost = neighborCount(r, c, 1, (n) => n.type === "hospital") > 0 ? 0.12 : 0;
          if (density >= 3 && rand() < 0.1 + hospitalBoost) {
            cell.level = 3;
            cell.age = 0;
          }
        }
      }

      // New growth, scanning the current view for empty, road-adjacent land.
      for (let r = b.minR; r <= b.maxR; r++) {
        for (let c = b.minC; c <= b.maxC; c++) {
          if (cellsRef.current.has(key(r, c))) continue;
          if (isWater(r, c)) continue;
          const roadAdjacent = neighborCount(r, c, 1, isRoadLike) > 0;
          if (!roadAdjacent) continue;
          const parkAdjacent = neighborCount(r, c, 1, (n) => n.type === "park") > 0;
          const plazaNearby = neighborCount(r, c, 2, (n) => n.type === "plaza") > 0;
          const factoryAdjacent = neighborCount(r, c, 1, (n) => n.type === "factory") > 0;
          const chance = 0.05 + (parkAdjacent ? 0.06 : 0) + (plazaNearby ? 0.08 : 0) + (factoryAdjacent ? 0.15 : 0);
          if (rand() < chance) {
            const commercialChance = 0.25 + (plazaNearby ? 0.25 : 0);
            const use: Use = rand() < commercialChance ? "commercial" : "residential";
            setCell(r, c, newBuilding(use, factoryAdjacent));
          }
        }
      }

      let pop = 0;
      let jobCount = 0;
      for (const cell of cellsRef.current.values()) {
        if (cell.type === "building") {
          if (cell.use === "residential") pop += cell.level * 40;
          else jobCount += cell.level * 35;
        }
        if (cell.type === "factory") jobCount += 55;
      }
      setPopulation(pop);
      setJobs(jobCount);
      setTicks((n) => n + 1);

      maybeExpand();
    }

    function cellAt(clientX: number, clientY: number) {
      const b = boundsRef.current;
      const rect = canvas.getBoundingClientRect();
      const x = (clientX - rect.left) * (width / rect.width);
      const y = (clientY - rect.top) * (height / rect.height);
      const c = Math.floor((x - offsetX) / cellSize) + b.minC;
      const r = Math.floor((y - offsetY) / cellSize) + b.minR;
      if (r < b.minR || r > b.maxR || c < b.minC || c > b.maxC) return null;
      return { r, c };
    }

    function applyTool(r: number, c: number) {
      const cell = getCell(r, c);
      const t = toolRef.current;

      if (t === "bulldoze") {
        if (cell.type !== "water" && cell.type !== "empty") clearCell(r, c);
        return;
      }

      if (t === "road") {
        if (cell.type === "water") setCell(r, c, builtCell("bridge"));
        else if (cell.type === "road") clearCell(r, c);
        else if (cell.type === "empty") setCell(r, c, builtCell("road"));
        return;
      }

      const targetType: BuiltType = t;
      if (cell.type === targetType) clearCell(r, c);
      else if (cell.type === "empty") setCell(r, c, builtCell(targetType));
    }

    let dragging = false;
    function onDown(e: PointerEvent) {
      dragging = true;
      const cell = cellAt(e.clientX, e.clientY);
      if (cell) applyTool(cell.r, cell.c);
    }
    function onMove(e: PointerEvent) {
      if (!dragging) return;
      const cell = cellAt(e.clientX, e.clientY);
      if (cell) applyTool(cell.r, cell.c);
    }
    function onUp() {
      dragging = false;
    }

    const shade = (hex: string, k: number) => {
      const n = parseInt(hex.slice(1), 16);
      const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
      return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
    };

    function drawRoad(r: number, c: number, x: number, y: number, isBridge: boolean) {
      const up = isRoadLike(getCell(r - 1, c));
      const down = isRoadLike(getCell(r + 1, c));
      const left = isRoadLike(getCell(r, c - 1));
      const right = isRoadLike(getCell(r, c + 1));
      const w = cellSize;
      ctx.fillStyle = isBridge ? "#7a5c3b" : "#3a3d46";
      ctx.fillRect(x, y, w, w);
      if (isBridge) {
        // planks and rails
        ctx.strokeStyle = "rgba(20,10,0,0.28)";
        ctx.lineWidth = 1;
        const horiz = left || right;
        for (let i = 1; i < 5; i++) {
          ctx.beginPath();
          if (horiz) { ctx.moveTo(x + (w * i) / 5, y); ctx.lineTo(x + (w * i) / 5, y + w); }
          else { ctx.moveTo(x, y + (w * i) / 5); ctx.lineTo(x + w, y + (w * i) / 5); }
          ctx.stroke();
        }
        ctx.fillStyle = "#c9b48a";
        if (horiz) { ctx.fillRect(x, y, w, 2); ctx.fillRect(x, y + w - 2, w, 2); }
        else { ctx.fillRect(x, y, 2, w); ctx.fillRect(x + w - 2, y, 2, w); }
        return;
      }
      // pavement on the sides with no road, so streets read as streets
      ctx.fillStyle = "#6a6d76";
      const k = Math.max(2, w * 0.1);
      if (!up) ctx.fillRect(x, y, w, k);
      if (!down) ctx.fillRect(x, y + w - k, w, k);
      if (!left) ctx.fillRect(x, y, k, w);
      if (!right) ctx.fillRect(x + w - k, y, k, w);
      const cx = x + w / 2, cy = y + w / 2;
      ctx.strokeStyle = "rgba(240,205,110,0.75)";
      ctx.lineWidth = Math.max(1, w * 0.045);
      ctx.setLineDash([w * 0.16, w * 0.12]);
      ctx.beginPath();
      if (up) { ctx.moveTo(cx, y); ctx.lineTo(cx, cy); }
      if (down) { ctx.moveTo(cx, cy); ctx.lineTo(cx, y + w); }
      if (left) { ctx.moveTo(x, cy); ctx.lineTo(cx, cy); }
      if (right) { ctx.moveTo(cx, cy); ctx.lineTo(x + w, cy); }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    function drawGround(cell: Cell, r: number, c: number, x: number, y: number, t: number) {
      const w = cellSize;
      if (cell.type === "empty") {
        const v = cellHash(r, c, 12);
        ctx.fillStyle = shade("#28341f", 0.92 + v * 0.2);
        ctx.fillRect(x, y, w + 0.5, w + 0.5);
        if (v > 0.55) {
          ctx.strokeStyle = "rgba(110,150,80,0.35)";
          ctx.lineWidth = 1;
          for (let i = 0; i < 3; i++) {
            const gx = x + cellHash(r, c, 20 + i) * w, gy = y + cellHash(r, c, 30 + i) * w;
            ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + 1, gy - 3); ctx.stroke();
          }
        }
        if (v > 0.93) {
          ctx.fillStyle = cellHash(r, c, 99) > 0.5 ? "#e8c9d6" : "#f2e6a0";
          ctx.beginPath(); ctx.arc(x + cellHash(r, c, 50) * w, y + cellHash(r, c, 51) * w, 1.3, 0, Math.PI * 2); ctx.fill();
        }
      } else if (cell.type === "water") {
        const g = ctx.createLinearGradient(x, y, x, y + w);
        g.addColorStop(0, "#4a7a9a");
        g.addColorStop(1, "#365d7c");
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w + 0.5, w + 0.5);
        if (!reducedMotion.current) {
          const ph = Math.sin(t / 800 + x * 0.06 + y * 0.03);
          ctx.strokeStyle = `rgba(200,230,245,${0.18 + 0.12 * ph})`;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x + w * 0.15, y + w * 0.35 + ph * 1.5); ctx.quadraticCurveTo(x + w * 0.4, y + w * 0.25 + ph * 1.5, x + w * 0.65, y + w * 0.35 + ph * 1.5); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x + w * 0.3, y + w * 0.7 - ph * 1.5); ctx.quadraticCurveTo(x + w * 0.55, y + w * 0.6 - ph * 1.5, x + w * 0.85, y + w * 0.7 - ph * 1.5); ctx.stroke();
        }
      } else if (cell.type === "road" || cell.type === "bridge") {
        drawRoad(r, c, x, y, cell.type === "bridge");
      } else if (cell.type === "park") {
        ctx.fillStyle = "#3d6b43";
        ctx.fillRect(x, y, w + 0.5, w + 0.5);
        ctx.fillStyle = "rgba(255,255,255,0.05)";
        ctx.fillRect(x, y, w, w * 0.5);
      } else if (cell.type === "plaza") {
        ctx.fillStyle = "#cfc4b2";
        ctx.fillRect(x, y, w + 0.5, w + 0.5);
        ctx.strokeStyle = "rgba(90,75,55,0.25)";
        ctx.lineWidth = 1;
        for (let i = 1; i < 4; i++) {
          ctx.beginPath(); ctx.moveTo(x + (w * i) / 4, y); ctx.lineTo(x + (w * i) / 4, y + w); ctx.moveTo(x, y + (w * i) / 4); ctx.lineTo(x + w, y + (w * i) / 4); ctx.stroke();
        }
        const cx = x + w / 2, cy = y + w / 2;
        const pulse = reducedMotion.current ? 0.5 : (Math.sin(t / 420) + 1) / 2;
        ctx.fillStyle = "#6f98bd";
        ctx.beginPath(); ctx.arc(cx, cy, w * 0.26, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(230,245,255,${0.4 + 0.4 * pulse})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(cx, cy, w * (0.1 + pulse * 0.12), 0, Math.PI * 2); ctx.stroke();
      } else {
        // school / hospital / factory sit on a paved lot
        ctx.fillStyle = "#4d5059";
        ctx.fillRect(x, y, w + 0.5, w + 0.5);
      }
    }

    function drawBlock(bx: number, by: number, bw: number, bh: number, hh: number, roof: string, wall: string) {
      // shadow thrown down and to the right
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.moveTo(bx + bw, by + bh);
      ctx.lineTo(bx + bw + hh * 0.7, by + bh - hh * 0.1);
      ctx.lineTo(bx + bw + hh * 0.7 + 1, by + bh + hh * 0.45);
      ctx.lineTo(bx + 1, by + bh + hh * 0.45);
      ctx.lineTo(bx, by + bh);
      ctx.closePath();
      ctx.fill();
      // front wall, then the roof above it
      ctx.fillStyle = wall;
      ctx.fillRect(bx, by + bh - hh, bw, hh);
      ctx.fillStyle = roof;
      ctx.fillRect(bx, by - hh, bw, bh);
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(bx, by - hh, bw, Math.max(1, bh * 0.06));
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.fillRect(bx, by + bh - hh, bw, 1.2);
    }

    function drawBuilding(cell: Cell, r: number, c: number, x: number, y: number, t: number) {
      const pad = cellSize * (cell.level === 1 ? 0.24 : cell.level === 2 ? 0.14 : 0.07);
      const w = cellSize - pad * 2;
      const h = cellSize - pad * 2;
      const bx = x + pad;
      const by = y + pad + cellSize * 0.18;
      const hh = cellSize * (cell.level === 1 ? 0.3 : cell.level === 2 ? 0.58 : 0.95);
      const palette = cell.use === "commercial" ? COMMERCIAL_COLORS : RESIDENTIAL_COLORS;
      const colors = palette[cell.level - 1];
      const color = colors[Math.floor(cellHash(r, c, 771) * colors.length) % colors.length];
      drawBlock(bx, by, w, h, hh, shade(color, 1.08), shade(color, 0.72));
      const top = by - hh;
      if (cell.use === "residential" && cell.level < 3) {
        // pitched roof: two tones and a ridge
        ctx.fillStyle = "rgba(120,50,30,0.55)";
        ctx.fillRect(bx, top, w, h * 0.5);
        ctx.fillStyle = "rgba(255,230,200,0.18)";
        ctx.fillRect(bx, top + h * 0.5, w, h * 0.5);
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.fillRect(bx, top + h * 0.5 - 0.5, w, 1);
      } else {
        // flat roof: little rooftop units
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.fillRect(bx + w * 0.15, top + h * 0.2, w * 0.28, h * 0.22);
        ctx.fillStyle = "rgba(255,255,255,0.2)";
        ctx.fillRect(bx + w * 0.55, top + h * 0.5, w * 0.25, h * 0.2);
      }
      // windows on the wall, a few lit and gently flickering
      const rows = cell.level === 3 ? 4 : cell.level === 2 ? 2 : 1;
      const cols = Math.max(2, Math.round(w / (cellSize * 0.22)));
      const wallTop = by + h - hh;
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          const lit = cellHash(r * 7 + i, c * 5 + j, 313) > 0.55;
          const flick = lit && !reducedMotion.current ? 0.8 + 0.2 * Math.sin(t / 500 + i * 3 + j * 5 + r) : 1;
          ctx.fillStyle = lit ? `rgba(255,224,140,${0.9 * flick})` : "rgba(20,24,40,0.55)";
          const ww = Math.max(1.5, w / (cols * 2.1)), wh = Math.max(1.5, hh / (rows * 2.2));
          ctx.fillRect(bx + (w / cols) * (j + 0.5) - ww / 2, wallTop + (hh / rows) * (i + 0.5) - wh / 2, ww, wh);
        }
      }
    }

    function drawTree(tx: number, ty: number, tr: number, t: number, seed: number) {
      const sway = reducedMotion.current ? 0 : Math.sin(t / 900 + seed * 3) * 0.7;
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath(); ctx.ellipse(tx + tr * 0.4, ty + tr * 0.7, tr * 0.95, tr * 0.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#4a3320";
      ctx.fillRect(tx - 1, ty - tr * 0.1, 2, tr * 0.8);
      const g = ctx.createRadialGradient(tx - tr * 0.3 + sway, ty - tr * 0.9, 0, tx + sway, ty - tr * 0.7, tr * 1.1);
      g.addColorStop(0, "#7fbf6a");
      g.addColorStop(1, "#2f6a3a");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(tx + sway, ty - tr * 0.7, tr, 0, Math.PI * 2); ctx.fill();
    }

    function drawStructure(cell: Cell, r: number, c: number, x: number, y: number, t: number) {
      const w = cellSize;
      if (cell.type === "building") {
        drawBuilding(cell, r, c, x, y, t);
      } else if (cell.type === "park") {
        const variant = Math.floor(cellHash(r, c, 331) * 3);
        const spots: [number, number][] = variant === 0 ? [[0.5, 0.65]] : variant === 1 ? [[0.32, 0.55], [0.68, 0.78]] : [[0.28, 0.75], [0.6, 0.5], [0.72, 0.82]];
        spots.forEach(([fx, fy], i) => drawTree(x + w * fx, y + w * fy, w * (0.17 + 0.04 * cellHash(r, c, 60 + i)), t, r + c + i));
      } else if (cell.type === "school") {
        const pad = w * 0.14;
        drawBlock(x + pad, y + w * 0.34, w - pad * 2, w * 0.5, w * 0.34, "#e0cfae", "#a89570");
        ctx.fillStyle = "#8f6fd0";
        ctx.beginPath(); ctx.moveTo(x + w / 2, y - w * 0.12); ctx.lineTo(x + w - pad, y + w * 0.34 - w * 0.34 + 1); ctx.lineTo(x + pad, y + w * 0.34 - w * 0.34 + 1); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#f4efe2";
        ctx.fillRect(x + w / 2 - 1, y - w * 0.28, 1.2, w * 0.18);
        ctx.fillStyle = "#e86a6a";
        ctx.fillRect(x + w / 2 + 0.2, y - w * 0.28, w * 0.12, w * 0.07);
      } else if (cell.type === "hospital") {
        const pad = w * 0.12;
        drawBlock(x + pad, y + w * 0.3, w - pad * 2, w * 0.54, w * 0.5, "#f0f0ea", "#bdbdb4");
        const cx = x + w / 2, cy = y + w * 0.3 - w * 0.5 + w * 0.27, s = w * 0.11;
        ctx.fillStyle = "#d85a5a";
        ctx.fillRect(cx - s * 0.32, cy - s, s * 0.64, s * 2);
        ctx.fillRect(cx - s, cy - s * 0.32, s * 2, s * 0.64);
      } else if (cell.type === "factory") {
        const pad = w * 0.1;
        drawBlock(x + pad, y + w * 0.38, w - pad * 2, w * 0.5, w * 0.34, "#8a8272", "#5d584d");
        const sx = x + w * 0.68, top = y + w * 0.38 - w * 0.34;
        drawBlock(sx, top + w * 0.12, w * 0.14, w * 0.14, w * 0.5, "#6a645a", "#3f3b33");
        if (!reducedMotion.current) {
          for (let i = 0; i < 3; i++) {
            const ph = ((t / 1500) + i / 3) % 1;
            ctx.fillStyle = `rgba(190,190,195,${0.42 * (1 - ph)})`;
            ctx.beginPath();
            ctx.arc(sx + w * 0.07 + ph * w * 0.2, top - w * 0.4 - ph * w * 0.7, w * (0.05 + ph * 0.12), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    function draw(t: number) {
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, "#1a2216");
      bg.addColorStop(1, "#121810");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const b = boundsRef.current;
      // ground first, then structures row by row so taller things overlap the ones behind them
      for (let r = b.minR; r <= b.maxR; r++) {
        for (let c = b.minC; c <= b.maxC; c++) {
          drawGround(getCell(r, c), r, c, offsetX + (c - b.minC) * cellSize, offsetY + (r - b.minR) * cellSize, t);
        }
      }
      for (let r = b.minR; r <= b.maxR; r++) {
        for (let c = b.minC; c <= b.maxC; c++) {
          const cell = getCell(r, c);
          if (cell.type === "empty" || cell.type === "water" || cell.type === "road" || cell.type === "bridge" || cell.type === "plaza") continue;
          drawStructure(cell, r, c, offsetX + (c - b.minC) * cellSize, offsetY + (r - b.minR) * cellSize, t);
        }
      }

      raf = requestAnimationFrame(draw);
    }

    resize();
    raf = requestAnimationFrame(draw);
    const interval = window.setInterval(tick, 550);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(interval);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  function resetCity() {
    worldSeedRef.current += 1;
    shapeRef.current = makeWorldShape(worldSeedRef.current);
    cellsRef.current = new Map();
    boundsRef.current = { minR: -5, maxR: 5, minC: -7, maxC: 7 };
    placedRef.current = { minR: Infinity, maxR: -Infinity, minC: Infinity, maxC: -Infinity };
    rngRef.current = makeRng(4242 + worldSeedRef.current);
    setPopulation(0);
    setJobs(0);
    setTicks(0);
    setGridLabel("11 × 15 blocks");
  }

  const commute =
    jobs === 0 || population === 0
      ? null
      : jobs > population * 1.3
        ? "More jobs than residents — people commute in."
        : population > jobs * 1.3
          ? "More residents than jobs — people commute out."
          : "Jobs and residents are roughly balanced.";

  return (
    <ExperienceLayout title="City" category="Tiny World" accent="#c9a15a" background="#1c2418">
      <div className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} />

        <div className={styles.hud}>
          <p className={styles.hint}>
            Draw roads — bridge the river if you need to. Parks, a plaza,
            a school, a hospital, and factories each shape growth
            differently nearby. The city has no edge — it just keeps
            expanding as it fills in.
          </p>
          <div className={styles.tools}>
            <button type="button" className={`${styles.toolButton} ${tool === "road" ? styles.toolActive : ""}`} onClick={() => setTool("road")}>
              Road
            </button>
            <button type="button" className={`${styles.toolButton} ${tool === "park" ? styles.toolActive : ""}`} onClick={() => setTool("park")}>
              Park
            </button>
            <button type="button" className={`${styles.toolButton} ${tool === "plaza" ? styles.toolActive : ""}`} onClick={() => setTool("plaza")}>
              Plaza
            </button>
            <button type="button" className={`${styles.toolButton} ${tool === "school" ? styles.toolActive : ""}`} onClick={() => setTool("school")}>
              School
            </button>
            <button type="button" className={`${styles.toolButton} ${tool === "hospital" ? styles.toolActive : ""}`} onClick={() => setTool("hospital")}>
              Hospital
            </button>
            <button type="button" className={`${styles.toolButton} ${tool === "factory" ? styles.toolActive : ""}`} onClick={() => setTool("factory")}>
              Factory
            </button>
            <button type="button" className={`${styles.toolButton} ${tool === "bulldoze" ? styles.toolActive : ""}`} onClick={() => setTool("bulldoze")}>
              Clear
            </button>
          </div>
          <div className={styles.readout}>
            Population ~{population.toLocaleString()} · Jobs ~{jobs.toLocaleString()} · {ticks} ticks
          </div>
          <div className={styles.readout}>{gridLabel}</div>
          {commute && <div className={styles.commute}>{commute}</div>}
          <button type="button" className={styles.resetButton} onClick={resetCity}>
            Start over
          </button>
        </div>
      </div>
    </ExperienceLayout>
  );
}
