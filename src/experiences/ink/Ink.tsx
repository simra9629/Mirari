import { useEffect, useMemo, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import { generateInkPuzzle, inkFacts } from "./data";
import styles from "./Ink.module.css";

const WIN_THRESHOLD = 0.82;

export function Ink() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [level, setLevel] = useState(1);
  const puzzle = useMemo(() => generateInkPuzzle(level), [level]);
  const [revealed, setRevealed] = useState<boolean[][]>(() =>
    Array.from({ length: puzzle.rows }, () => Array(puzzle.cols).fill(false)),
  );
  const [drops, setDrops] = useState(puzzle.dropBudget);

  useEffect(() => {
    setRevealed(Array.from({ length: puzzle.rows }, () => Array(puzzle.cols).fill(false)));
    setDrops(puzzle.dropBudget);
  }, [puzzle]);

  const totalTarget = useMemo(
    () => puzzle.mask.reduce((sum, row) => sum + row.filter(Boolean).length, 0),
    [puzzle],
  );
  const coveredTarget = useMemo(() => {
    let count = 0;
    for (let r = 0; r < puzzle.rows; r++) {
      for (let c = 0; c < puzzle.cols; c++) {
        if (puzzle.mask[r][c] && revealed[r][c]) count++;
      }
    }
    return count;
  }, [puzzle, revealed]);

  const coverage = totalTarget > 0 ? coveredTarget / totalTarget : 0;
  const complete = coverage >= WIN_THRESHOLD;

  function reset() {
    setRevealed(Array.from({ length: puzzle.rows }, () => Array(puzzle.cols).fill(false)));
    setDrops(puzzle.dropBudget);
  }

  const lastDrop = useRef<{ r: number; c: number; t: number } | null>(null);

  function drop(r0: number, c0: number) {
    if (complete || drops <= 0) return;
    lastDrop.current = { r: r0, c: c0, t: performance.now() };
    setRevealed((prev) => {
      const next = prev.map((row) => [...row]);
      for (let r = 0; r < puzzle.rows; r++) {
        for (let c = 0; c < puzzle.cols; c++) {
          if (Math.hypot(c - c0, r - r0) <= puzzle.revealRadius) next[r][c] = true;
        }
      }
      return next;
    });
    setDrops((d) => d - 1);
  }

  useEffect(() => {
    const canvasRaw = canvasRef.current;
    if (!canvasRaw) return;
    const canvas = canvasRaw as HTMLCanvasElement;
    const ctxRaw = canvas.getContext("2d");
    if (!ctxRaw) return;
    const ctx = ctxRaw as CanvasRenderingContext2D;

    let cellSize = 20;
    let width = 0;
    let height = 0;

    function resize() {
      const wrap = canvas.parentElement!;
      const availW = wrap.clientWidth;
      const availH = wrap.clientHeight;
      cellSize = Math.floor(Math.min(availW / puzzle.cols, availH / puzzle.rows));
      width = cellSize * puzzle.cols;
      height = cellSize * puzzle.rows;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildPaper();
      draw();
    }

    // paper: warm sheet with fibres, made once
    const paper = document.createElement("canvas");
    const times: number[][] = revealed.map((row) => row.map(() => -1));
    const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    function buildPaper() {
      paper.width = Math.max(1, width);
      paper.height = Math.max(1, height);
      const g = paper.getContext("2d")!;
      const bg = g.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.75);
      bg.addColorStop(0, "#f3ead6");
      bg.addColorStop(1, "#e0d3b6");
      g.fillStyle = bg;
      g.fillRect(0, 0, width, height);
      for (let i = 0; i < width * height / 90; i++) {
        const x = hash(i, 1) * width, y = hash(i, 2) * height;
        g.fillStyle = `rgba(${hash(i, 3) > 0.5 ? "120,95,60" : "255,255,245"},${0.03 + hash(i, 4) * 0.05})`;
        g.fillRect(x, y, 1 + hash(i, 5) * 1.5, 1);
      }
      for (let i = 0; i < 120; i++) {
        g.strokeStyle = `rgba(110,90,60,${0.04 + hash(i, 6) * 0.05})`;
        g.lineWidth = 0.6;
        const x = hash(i, 7) * width, y = hash(i, 8) * height, a = hash(i, 9) * 6.28, l = 6 + hash(i, 10) * 14;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 3, y + Math.sin(a) * l * 0.5 - 3, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }

    let raf = 0;
    function draw() {
      const now = performance.now();
      const ld = lastDrop.current;
      // stamp the reveal time of newly inked cells, delayed by distance from the drop so the ink spreads outward
      for (let r = 0; r < puzzle.rows; r++) {
        for (let c = 0; c < puzzle.cols; c++) {
          if (revealed[r][c] && times[r][c] < 0) {
            const d = ld ? Math.hypot(c - ld.c, r - ld.r) : 0;
            times[r][c] = (ld ? ld.t : now) + d * 70;
          }
          if (!revealed[r][c]) times[r][c] = -1;
        }
      }
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(paper, 0, 0);
      let animating = false;
      for (let r = 0; r < puzzle.rows; r++) {
        for (let c = 0; c < puzzle.cols; c++) {
          if (!revealed[r][c]) continue;
          const k = Math.min(1, Math.max(0, (now - times[r][c]) / 420));
          if (k < 1) animating = true;
          if (k <= 0) continue;
          const e = 1 - (1 - k) * (1 - k);
          const cx = (c + 0.5 + (hash(r, c) - 0.5) * 0.35) * cellSize;
          const cy = (r + 0.5 + (hash(c, r) - 0.5) * 0.35) * cellSize;
          const rad = cellSize * (0.75 + 0.25 * hash(r + 3, c + 5)) * (0.6 + 0.4 * e);
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
          if (puzzle.mask[r][c]) {
            g.addColorStop(0, `rgba(28,36,104,${0.9 * e})`);
            g.addColorStop(0.55, `rgba(28,36,104,${0.9 * e})`);
            g.addColorStop(1, "rgba(28,36,104,0)");
          } else {
            g.addColorStop(0, `rgba(110,130,185,${0.32 * e})`);
            g.addColorStop(1, "rgba(110,130,185,0)");
          }
          ctx.fillStyle = g;
          ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
        }
      }
      // a ring where the drop landed
      if (ld) {
        const k = (now - ld.t) / 700;
        if (k >= 0 && k < 1) {
          animating = true;
          ctx.strokeStyle = `rgba(30,40,110,${0.5 * (1 - k)})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc((ld.c + 0.5) * cellSize, (ld.r + 0.5) * cellSize, cellSize * (0.3 + k * puzzle.revealRadius * 0.9), 0, 6.28);
          ctx.stroke();
        }
      }
      // paper edge shading
      const v = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.45, width / 2, height / 2, Math.max(width, height) * 0.8);
      v.addColorStop(0, "rgba(90,60,20,0)");
      v.addColorStop(1, "rgba(90,60,20,0.22)");
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, width, height);
      if (animating) raf = requestAnimationFrame(draw);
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
      if (r < 0 || r >= puzzle.rows || c < 0 || c >= puzzle.cols) return;
      drop(r, c);
    }
    canvas.addEventListener("pointerdown", onClick);
    draw();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle, revealed]);

  const fact = inkFacts[(level - 1) % inkFacts.length];

  return (
    <ExperienceLayout title="Ink" category="Puzzle" accent="#354D9B" background="#0a0b18">
      <div className={styles.stage}>
        <div className={styles.canvasWrap}>
          <canvas ref={canvasRef} className={styles.canvas} />
        </div>
        <div className={styles.statusRow}>
          <span className={styles.badge}>{drops} drops left</span>
          <span className={styles.badge}>{Math.round(coverage * 100)}% revealed</span>
        </div>
        <div className={styles.hud}>
          <div className={styles.hudEyebrow}>A page, mostly blank</div>
          <p className={styles.hudPrompt}>
            Click to place a drop of ink — it spreads on its own. You have a
            limited supply; spend it where the hidden shape is likely to be.
          </p>
        </div>
        <div className={styles.resetRow}>
          <button type="button" className={styles.resetButton} onClick={reset}>
            Blot the page clean
          </button>
        </div>

        {complete && (
          <div className={styles.completePanel} role="status">
            <div className={styles.completeCard}>
              <div className={styles.completeTitle}>The shape comes through.</div>
              <p className={styles.completeFact}>{fact}</p>
              <button type="button" className={styles.nextButton} onClick={() => setLevel((l) => l + 1)}>
                Turn the page →
              </button>
            </div>
          </div>
        )}
      </div>
    </ExperienceLayout>
  );
}
