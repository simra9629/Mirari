import { useEffect, useMemo, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import { generateDeliveryGrid, parcelFacts } from "./data";
import styles from "./Parcel.module.css";

interface Pos {
  row: number;
  col: number;
}

function sameCell(a: Pos, b: Pos) {
  return a.row === b.row && a.col === b.col;
}

export function Parcel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [level, setLevel] = useState(1);
  const grid = useMemo(() => generateDeliveryGrid(level), [level]);
  const [path, setPath] = useState<Pos[]>([grid.start]);
  const [carrying, setCarrying] = useState(false);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    setPath([grid.start]);
    setCarrying(false);
    setComplete(false);
  }, [grid]);

  function reset() {
    setPath([grid.start]);
    setCarrying(false);
    setComplete(false);
  }

  function tryMoveTo(cell: Pos) {
    if (complete) return;
    if (grid.blocked[cell.row][cell.col]) return;

    const last = path[path.length - 1];
    const second = path.length > 1 ? path[path.length - 2] : null;

    if (second && sameCell(cell, second)) {
      const removed = path[path.length - 1];
      setPath((p) => p.slice(0, -1));
      if (sameCell(removed, grid.pickup)) setCarrying(false);
      return;
    }

    const adjacent = Math.abs(cell.row - last.row) + Math.abs(cell.col - last.col) === 1;
    if (!adjacent) return;
    if (path.some((p) => sameCell(p, cell))) return;

    const nextPath = [...path, cell];
    setPath(nextPath);
    if (sameCell(cell, grid.pickup)) setCarrying(true);
    if (sameCell(cell, grid.dropoff) && (carrying || sameCell(cell, grid.pickup))) {
      setComplete(true);
    }
  }

  useEffect(() => {
    const canvasRaw = canvasRef.current;
    if (!canvasRaw) return;
    const canvas = canvasRaw as HTMLCanvasElement;
    const ctxRaw = canvas.getContext("2d");
    if (!ctxRaw) return;
    const ctx = ctxRaw as CanvasRenderingContext2D;

    let cellSize = 50;
    let width = 0;
    let height = 0;

    function resize() {
      const wrap = canvas.parentElement!;
      const available = Math.min(wrap.clientWidth, wrap.clientHeight);
      cellSize = Math.floor(available / Math.max(grid.cols, grid.rows));
      width = cellSize * grid.cols;
      height = cellSize * grid.rows;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    const hash = (r: number, c: number, n: number) => { const v = Math.sin(r * 127.1 + c * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };

    function draw() {
      ctx.clearRect(0, 0, width, height);
      // street base
      const base = ctx.createLinearGradient(0, 0, width, height);
      base.addColorStop(0, "#2a1c18");
      base.addColorStop(1, "#1b1210");
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, width, height);
      for (let r = 0; r < grid.rows; r++) {
        for (let c = 0; c < grid.cols; c++) {
          const x0 = c * cellSize;
          const y0 = r * cellSize;
          if (grid.blocked[r][c]) {
            // a building seen from above: shadowed roof, ridge line, a chimney or rooftop unit
            const hue = hash(r, c, 1);
            const roof = `rgb(${86 + hue * 40},${52 + hue * 22},${44 + hue * 16})`;
            ctx.fillStyle = "rgba(0,0,0,0.35)";
            ctx.fillRect(x0 + 5, y0 + 6, cellSize - 4, cellSize - 4);
            ctx.fillStyle = roof;
            ctx.fillRect(x0 + 2, y0 + 2, cellSize - 4, cellSize - 4);
            ctx.fillStyle = "rgba(255,255,255,0.1)";
            ctx.fillRect(x0 + 2, y0 + 2, cellSize - 4, (cellSize - 4) * 0.5);
            ctx.fillStyle = "rgba(0,0,0,0.3)";
            ctx.fillRect(x0 + 2, y0 + cellSize / 2 - 0.5, cellSize - 4, 1.5);
            ctx.fillStyle = "rgba(20,10,8,0.7)";
            const cx = x0 + cellSize * (0.25 + 0.4 * hash(r, c, 2));
            ctx.fillRect(cx, y0 + cellSize * 0.18, cellSize * 0.16, cellSize * 0.16);
            if (hash(r, c, 3) > 0.6) { ctx.fillStyle = "rgba(255,210,140,0.7)"; ctx.fillRect(x0 + cellSize * 0.6, y0 + cellSize * 0.62, cellSize * 0.14, cellSize * 0.1); }
          } else {
            ctx.fillStyle = (r + c) % 2 ? "rgba(255,255,255,0.045)" : "rgba(255,255,255,0.025)";
            ctx.fillRect(x0 + 1, y0 + 1, cellSize - 2, cellSize - 2);
            ctx.fillStyle = "rgba(255,230,190,0.07)";
            ctx.fillRect(x0 + cellSize / 2 - 1, y0 + cellSize * 0.2, 2, cellSize * 0.18);
          }
        }
      }

      // Path line: a dashed copper route with a soft glow
      if (path.length > 1) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const trace = () => {
          ctx.beginPath();
          path.forEach((p, i) => {
            const x = p.col * cellSize + cellSize / 2;
            const y = p.row * cellSize + cellSize / 2;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
        };
        ctx.strokeStyle = "rgba(230, 160, 110, 0.18)";
        ctx.lineWidth = Math.max(10, cellSize * 0.36);
        trace(); ctx.stroke();
        ctx.strokeStyle = "#e6a06e";
        ctx.lineWidth = Math.max(4, cellSize * 0.14);
        ctx.setLineDash([cellSize * 0.22, cellSize * 0.14]);
        trace(); ctx.stroke();
        ctx.setLineDash([]);
      }

      // Depot: a small garage
      const sx = grid.start.col * cellSize + cellSize / 2;
      const sy = grid.start.row * cellSize + cellSize / 2;
      ctx.fillStyle = "#3a4656";
      ctx.fillRect(sx - cellSize * 0.26, sy - cellSize * 0.22, cellSize * 0.52, cellSize * 0.44);
      ctx.fillStyle = "#8fa6c4";
      ctx.fillRect(sx - cellSize * 0.2, sy - cellSize * 0.1, cellSize * 0.4, cellSize * 0.32);
      ctx.fillStyle = "#1c2430";
      ctx.fillRect(sx - cellSize * 0.14, sy + cellSize * 0.02, cellSize * 0.28, cellSize * 0.2);

      // Pickup: the parcel itself, a taped box with a halo until collected
      const pu = grid.pickup;
      const pux = pu.col * cellSize + cellSize / 2;
      const puy = pu.row * cellSize + cellSize / 2;
      const pickedUp = carrying || path.some((p) => sameCell(p, pu));
      if (!pickedUp) {
        const halo = ctx.createRadialGradient(pux, puy, 0, pux, puy, cellSize * 0.6);
        halo.addColorStop(0, "rgba(230, 150, 100, 0.45)");
        halo.addColorStop(1, "rgba(230, 150, 100, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(pux, puy, cellSize * 0.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = pickedUp ? 0.3 : 1;
      const bs = cellSize * 0.34;
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(pux - bs / 2 + 2, puy - bs / 2 + 3, bs, bs);
      ctx.fillStyle = "#c98a52";
      ctx.fillRect(pux - bs / 2, puy - bs / 2, bs, bs);
      ctx.fillStyle = "#e6b07a";
      ctx.fillRect(pux - bs / 2, puy - bs / 2, bs, bs * 0.4);
      ctx.fillStyle = "#8a5a30";
      ctx.fillRect(pux - 1.5, puy - bs / 2, 3, bs);
      ctx.globalAlpha = 1;

      // Dropoff: a flag on a pole over a pulsing ring
      const dr = grid.dropoff;
      const drx = dr.col * cellSize + cellSize / 2;
      const dry = dr.row * cellSize + cellSize / 2;
      const ring = complete ? "rgba(143, 209, 138, 0.9)" : "#e6a06e";
      ctx.strokeStyle = ring;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(drx, dry + cellSize * 0.1, cellSize * 0.3, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "#e8e0d6";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(drx - cellSize * 0.08, dry + cellSize * 0.2); ctx.lineTo(drx - cellSize * 0.08, dry - cellSize * 0.3); ctx.stroke();
      ctx.fillStyle = ring;
      ctx.beginPath(); ctx.moveTo(drx - cellSize * 0.08, dry - cellSize * 0.3); ctx.lineTo(drx + cellSize * 0.22, dry - cellSize * 0.2); ctx.lineTo(drx - cellSize * 0.08, dry - cellSize * 0.1); ctx.closePath(); ctx.fill();

      // Delivery van at the end of the route, pointing along it
      const end = path[path.length - 1];
      const prevP = path.length > 1 ? path[path.length - 2] : end;
      const ex = end.col * cellSize + cellSize / 2;
      const ey = end.row * cellSize + cellSize / 2;
      const ang = Math.atan2(end.row - prevP.row, end.col - prevP.col);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      const vl = cellSize * 0.3, vw = cellSize * 0.2;
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(-vl + 2, -vw + 3, vl * 2, vw * 2);
      ctx.fillStyle = carrying ? "#e6a06e" : "#dfe4ea";
      ctx.fillRect(-vl, -vw, vl * 2, vw * 2);
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(-vl, -vw, vl * 1.1, vw * 2);
      ctx.fillStyle = "#2c3a4a";
      ctx.fillRect(vl * 0.25, -vw * 0.75, vl * 0.55, vw * 1.5);
      ctx.fillStyle = "#ffe9a8";
      ctx.fillRect(vl - 2, -vw * 0.8, 2.5, 3);
      ctx.fillRect(vl - 2, vw * 0.8 - 3, 2.5, 3);
      ctx.restore();
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement!);

    function onClick(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const c = Math.floor(x / cellSize);
      const r = Math.floor(y / cellSize);
      if (r < 0 || r >= grid.rows || c < 0 || c >= grid.cols) return;
      tryMoveTo({ row: r, col: c });
    }
    canvas.addEventListener("pointerdown", onClick);
    draw();

    return () => {
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, path, carrying, complete]);

  const fact = parcelFacts[(level - 1) % parcelFacts.length];

  return (
    <ExperienceLayout title="Parcel" category="Game" accent="#E64D4D" background="#140a09">
      <div className={styles.stage}>
        <div className={styles.canvasWrap}>
          <canvas ref={canvasRef} className={styles.canvas} />
        </div>
        <div className={styles.levelBadge}>Route {level}</div>
        <div className={styles.hud}>
          <div className={styles.hudEyebrow}>Plan the route</div>
          <p className={styles.hudPrompt}>
            Click adjacent open cells to build a path — click back one step
            to undo. Reach the copper circle first, then the flag.
          </p>
        </div>
        <div className={styles.resetRow}>
          <button type="button" className={styles.resetButton} onClick={reset}>
            Reset route
          </button>
        </div>

        {complete && (
          <div className={styles.completePanel} role="status">
            <div className={styles.completeCard}>
              <div className={styles.completeTitle}>Delivered.</div>
              <p className={styles.completeFact}>{fact}</p>
              <button type="button" className={styles.nextButton} onClick={() => setLevel((l) => l + 1)}>
                Next route →
              </button>
            </div>
          </div>
        )}
      </div>
    </ExperienceLayout>
  );
}
