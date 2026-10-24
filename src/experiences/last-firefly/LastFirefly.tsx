import { useEffect, useMemo, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import { generateMaze } from "./maze";
import styles from "./LastFirefly.module.css";

type Dir = "top" | "right" | "bottom" | "left";

const FACTS = [
  "Fireflies don't glow to find their way — the light is a signal, usually to attract a mate, with each species flashing its own distinct pattern.",
  "A firefly's light is one of the most efficient light sources known — nearly 100% of the energy becomes light, almost none becomes heat.",
  "Firefly larvae glow too, long before they can fly — some call them 'glowworms' at that stage of their lives.",
];

export function LastFirefly() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [level, setLevel] = useState(1);
  const [complete, setComplete] = useState(false);
  const reducedMotion = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  const maze = useMemo(() => {
    const size = Math.min(7 + level, 16);
    return generateMaze(size, size, level * 7919 + 13);
  }, [level]);

  const playerCell = useRef({ row: maze.start.row, col: maze.start.col });
  const playerPos = useRef({ x: maze.start.col, y: maze.start.row });
  const completeRef = useRef(false);

  useEffect(() => {
    playerCell.current = { row: maze.start.row, col: maze.start.col };
    playerPos.current = { x: maze.start.col, y: maze.start.row };
    completeRef.current = false;
    setComplete(false);
  }, [maze]);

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
    let cellSize = 20;
    let offsetX = 0;
    let offsetY = 0;
    const lightRadius = Math.max(2.6 - level * 0.05, 1.9);

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const pad = 40;
      cellSize = Math.min((width - pad * 2) / maze.cols, (height - pad * 2) / maze.rows);
      offsetX = (width - cellSize * maze.cols) / 2;
      offsetY = (height - cellSize * maze.rows) / 2;
    }

    function canMove(dir: Dir) {
      const cell = maze.cells[playerCell.current.row][playerCell.current.col];
      return !cell[dir];
    }

    function move(dir: Dir) {
      if (completeRef.current) return;
      if (!canMove(dir)) return;
      const { row, col } = playerCell.current;
      const next =
        dir === "top" ? { row: row - 1, col } : dir === "bottom" ? { row: row + 1, col } : dir === "left" ? { row, col: col - 1 } : { row, col: col + 1 };
      playerCell.current = next;
      if (next.row === maze.goal.row && next.col === maze.goal.col) {
        completeRef.current = true;
        setComplete(true);
      }
    }

    const trail: { x: number; y: number; life: number }[] = [];

    function draw() {
      if (!reducedMotion.current) {
        playerPos.current.x += (playerCell.current.col - playerPos.current.x) * 0.25;
        playerPos.current.y += (playerCell.current.row - playerPos.current.y) * 0.25;
      } else {
        playerPos.current.x = playerCell.current.col;
        playerPos.current.y = playerCell.current.row;
      }

      ctx.clearRect(0, 0, width, height);
      const night = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.7);
      night.addColorStop(0, "#07100a");
      night.addColorStop(1, "#010201");
      ctx.fillStyle = night;
      ctx.fillRect(0, 0, width, height);
      const tNow = performance.now();
      // drifting pollen / distant specks, so the dark is never perfectly still
      for (let i = 0; i < 40; i++) {
        const sx = (((Math.sin(i * 91.3) * 43758.5) % 1 + 1) % 1) * width + Math.sin(tNow / 3000 + i) * 8;
        const sy = (((Math.sin(i * 17.7 + 3) * 24634.6) % 1 + 1) % 1) * height + Math.cos(tNow / 3400 + i) * 8;
        ctx.fillStyle = `rgba(190, 230, 160, ${0.05 + 0.06 * Math.abs(Math.sin(tNow / 1500 + i))})`;
        ctx.fillRect(sx, sy, 1.5, 1.5);
      }

      const px = offsetX + (playerPos.current.x + 0.5) * cellSize;
      const py = offsetY + (playerPos.current.y + 0.5) * cellSize;

      // Faint distant hint of the goal, visible even through the dark.
      const goalX = offsetX + (maze.goal.col + 0.5) * cellSize;
      const goalY = offsetY + (maze.goal.row + 0.5) * cellSize;
      const goalDist = Math.hypot(goalX - px, goalY - py) / cellSize;
      const distantAlpha = Math.max(0, 0.16 - goalDist * 0.006);
      if (distantAlpha > 0.01) {
        ctx.fillStyle = `rgba(255, 216, 107, ${distantAlpha})`;
        ctx.beginPath();
        ctx.arc(goalX, goalY, cellSize * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // warm light pooled on the ground around the firefly
      const flick = 0.85 + 0.15 * Math.sin(tNow / 170) * Math.sin(tNow / 410);
      const pool = ctx.createRadialGradient(px, py, 0, px, py, cellSize * (lightRadius + 0.7));
      pool.addColorStop(0, `rgba(255, 226, 150, ${0.2 * flick})`);
      pool.addColorStop(0.6, `rgba(180, 200, 90, ${0.07 * flick})`);
      pool.addColorStop(1, "rgba(120, 160, 60, 0)");
      ctx.fillStyle = pool;
      ctx.fillRect(px - cellSize * (lightRadius + 1), py - cellSize * (lightRadius + 1), cellSize * (lightRadius + 1) * 2, cellSize * (lightRadius + 1) * 2);

      // Maze walls, lit only near the player.
      ctx.lineCap = "round";
      for (let r = 0; r < maze.rows; r++) {
        for (let c = 0; c < maze.cols; c++) {
          const dist = Math.hypot(c - playerPos.current.x, r - playerPos.current.y);
          if (dist > lightRadius + 0.7) continue;
          const alpha = Math.max(0, Math.min(1, 1 - (dist - lightRadius + 0.7) / 1.4));
          const cell = maze.cells[r][c];
          const x0 = offsetX + c * cellSize;
          const y0 = offsetY + r * cellSize;
          const wallPath = () => {};
          void wallPath;
          ctx.strokeStyle = `rgba(28, 58, 30, ${0.85 * alpha})`;
          ctx.lineWidth = Math.max(5, cellSize * 0.16);
          ctx.beginPath();
          if (cell.top) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + cellSize, y0);
          }
          if (cell.right) {
            ctx.moveTo(x0 + cellSize, y0);
            ctx.lineTo(x0 + cellSize, y0 + cellSize);
          }
          if (cell.bottom) {
            ctx.moveTo(x0, y0 + cellSize);
            ctx.lineTo(x0 + cellSize, y0 + cellSize);
          }
          if (cell.left) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0, y0 + cellSize);
          }
          ctx.stroke();
          ctx.strokeStyle = `rgba(214, 232, 168, ${0.55 * alpha})`;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          if (r === maze.goal.row && c === maze.goal.col && alpha > 0) {
            const gg = ctx.createRadialGradient(x0 + cellSize / 2, y0 + cellSize / 2, 0, x0 + cellSize / 2, y0 + cellSize / 2, cellSize * 0.8);
            gg.addColorStop(0, `rgba(255, 224, 130, ${0.55 * alpha})`);
            gg.addColorStop(1, "rgba(255, 200, 90, 0)");
            ctx.fillStyle = gg;
            ctx.beginPath(); ctx.arc(x0 + cellSize / 2, y0 + cellSize / 2, cellSize * 0.8, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = `rgba(255, 236, 160, ${0.95 * alpha})`;
            ctx.beginPath();
            ctx.arc(x0 + cellSize / 2, y0 + cellSize / 2, cellSize * 0.18, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // The firefly.
      const glow = ctx.createRadialGradient(px, py, 0, px, py, cellSize * lightRadius * 0.9);
      glow.addColorStop(0, "rgba(255, 226, 154, 0.16)");
      glow.addColorStop(1, "rgba(255, 226, 154, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, cellSize * lightRadius * 0.9, 0, Math.PI * 2);
      ctx.fill();

      // trail of sparks
      trail.push({ x: px, y: py, life: 1 });
      if (trail.length > 26) trail.shift();
      for (const sp of trail) {
        sp.life -= 0.04;
        if (sp.life <= 0) continue;
        ctx.fillStyle = `rgba(255, 226, 154, ${sp.life * 0.4})`;
        ctx.beginPath(); ctx.arc(sp.x, sp.y, cellSize * 0.05 * sp.life, 0, Math.PI * 2); ctx.fill();
      }
      const fl = 0.8 + 0.2 * Math.sin(tNow / 140);
      const core = ctx.createRadialGradient(px, py, 0, px, py, cellSize * 0.5);
      core.addColorStop(0, `rgba(255, 244, 190, ${0.9 * fl})`);
      core.addColorStop(1, "rgba(255, 226, 154, 0)");
      ctx.fillStyle = core;
      ctx.beginPath(); ctx.arc(px, py, cellSize * 0.5, 0, Math.PI * 2); ctx.fill();
      const wing = Math.sin(tNow / 40) * 0.5;
      ctx.fillStyle = "rgba(220, 240, 255, 0.45)";
      ctx.beginPath(); ctx.ellipse(px - cellSize * 0.05, py - cellSize * 0.12, cellSize * 0.12, cellSize * 0.05, -0.6 + wing, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(px + cellSize * 0.05, py - cellSize * 0.12, cellSize * 0.12, cellSize * 0.05, 0.6 - wing, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#2a2418";
      ctx.beginPath(); ctx.ellipse(px, py - cellSize * 0.03, cellSize * 0.05, cellSize * 0.1, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffe9a0";
      ctx.beginPath(); ctx.ellipse(px, py + cellSize * 0.08, cellSize * 0.07, cellSize * 0.09, 0, 0, Math.PI * 2); ctx.fill();

      raf = requestAnimationFrame(draw);
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") move("top");
      else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") move("bottom");
      else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") move("left");
      else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") move("right");
      else return;
      e.preventDefault();
    }

    let touchStart: { x: number; y: number } | null = null;
    function onPointerDown(e: PointerEvent) {
      touchStart = { x: e.clientX, y: e.clientY };
    }
    function onPointerUp(e: PointerEvent) {
      if (!touchStart) return;
      const dx = e.clientX - touchStart.x;
      const dy = e.clientY - touchStart.y;
      touchStart = null;
      if (Math.hypot(dx, dy) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? "right" : "left");
      else move(dy > 0 ? "bottom" : "top");
    }

    resize();
    raf = requestAnimationFrame(draw);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    window.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointerup", onPointerUp);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
    };
  }, [maze, level]);

  function nextDarkness() {
    setLevel((l) => l + 1);
  }

  const fact = FACTS[(level - 1) % FACTS.length];

  return (
    <ExperienceLayout
      title="The Last Firefly"
      category="Game"
      accent="#FFD86B"
      background="#030402"
    >
      <div ref={containerRef} className={styles.stage} tabIndex={-1}>
        <canvas ref={canvasRef} className={styles.canvas} />
        <div className={styles.levelBadge}>Darkness {level}</div>
        <div className={styles.hud}>
          <div className={styles.hudEyebrow}>Carry the light home</div>
          <p className={styles.hudPrompt}>
            Arrow keys or WASD to move — or swipe. Your light only reaches so
            far. Somewhere out there, very faint, is home.
          </p>
        </div>

        {complete && (
          <div className={styles.completePanel} role="status">
            <div className={styles.completeCard}>
              <div className={styles.completeTitle}>You made it home.</div>
              <p className={styles.completeFact}>{fact}</p>
              <button type="button" className={styles.nextButton} onClick={nextDarkness}>
                Into the next darkness →
              </button>
            </div>
          </div>
        )}
      </div>
    </ExperienceLayout>
  );
}
