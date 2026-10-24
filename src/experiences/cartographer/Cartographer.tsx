import { useEffect, useMemo, useRef, useState } from "react";
import { ExperienceLayout } from "../../components/ExperienceLayout";
import { generateExpedition, type Clue } from "./data";
import styles from "./Cartographer.module.css";

interface Point {
  x: number;
  y: number;
}

const MOUTH_Y = 68;

export function Cartographer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [expedition, setExpedition] = useState(1);
  const data = useMemo(() => generateExpedition(expedition), [expedition]);
  const [clueIndex, setClueIndex] = useState(0);
  const [placements, setPlacements] = useState<Record<number, Point>>({});
  const [rejectFlash, setRejectFlash] = useState<Point | null>(null);

  const clue: Clue | undefined = data.clues[clueIndex];
  const finished = clueIndex >= data.clues.length - 1 && clue?.kind === "unknown";
  const placedForCurrent = clue ? !clue.manual || placements[clueIndex] !== undefined : true;

  const coastlineX = findPlacement("coastline");
  const mountainPos = findPlacement("mountain");
  const lakePos = findPlacement("lake");
  const riverWaypoint = findPlacement("river");
  const forestPos = findPlacement("forest");
  const hillsPos = findPlacement("hills");
  const settlementPos = findPlacement("settlement");
  const secondSettlementPos = findPlacement("second-settlement");

  function findPlacement(kind: Clue["kind"]): Point | null {
    const idx = data.clues.findIndex((c) => c.kind === kind);
    if (idx === -1) return null;
    return placements[idx] ?? null;
  }

  const mouthPoint: Point | null = coastlineX !== null ? { x: coastlineX.x, y: MOUTH_Y } : null;

  /**
   * The river isn't straight — it's a curve through mountain, the
   * player's waypoint, and the mouth. "West of the river" only means
   * something relative to where the river actually is at that same
   * height, so this walks the curve to find the closest point to `y`.
   */
  function riverXAtY(y: number): number | null {
    if (!mountainPos || !riverWaypoint || !mouthPoint) return null;
    let bestX = riverWaypoint.x;
    let bestDist = Infinity;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const mt = 1 - t;
      const bx = mt * mt * mountainPos.x + 2 * mt * t * riverWaypoint.x + t * t * mouthPoint.x;
      const by = mt * mt * mountainPos.y + 2 * mt * t * riverWaypoint.y + t * t * mouthPoint.y;
      const d = Math.abs(by - y);
      if (d < bestDist) {
        bestDist = d;
        bestX = bx;
      }
    }
    return bestX;
  }

  /** Whether a click at (x, y) satisfies the current clue, given what's already on the map. */
  function validate(x: number, y: number): boolean {
    if (!clue) return false;
    switch (clue.kind) {
      case "coastline":
        return x >= data.coastlineRange[0] - 6 && x <= data.coastlineRange[1] + 4;
      case "mountain": {
        const r = data.mountainRegion;
        return x >= r.minX - 3 && x <= r.maxX + 3 && y >= r.minY - 3 && y <= r.maxY + 3;
      }
      case "lake": {
        if (!mountainPos) return false;
        const dx = x - mountainPos.x;
        const dy = y - (mountainPos.y + 18);
        return Math.hypot(dx, dy) < 16;
      }
      case "river": {
        if (!mountainPos || !mouthPoint) return false;
        const minX = Math.min(mountainPos.x, mouthPoint.x) - 12;
        const maxX = Math.max(mountainPos.x, mouthPoint.x) + 12;
        const minY = Math.min(mountainPos.y, mouthPoint.y) - 6;
        const maxY = Math.max(mountainPos.y, mouthPoint.y) + 6;
        return x >= minX && x <= maxX && y >= minY && y <= maxY;
      }
      case "forest": {
        if (!riverWaypoint) return false;
        const riverX = riverXAtY(y) ?? riverWaypoint.x;
        const margin = 4;
        const onSide = data.forestSide === "west" ? x < riverX - margin : x > riverX + margin;
        return onSide && y >= 15 && y <= 78;
      }
      case "hills": {
        const r = data.hillsRegion;
        return x >= r.minX - 3 && x <= r.maxX + 3 && y >= r.minY - 3 && y <= r.maxY + 3;
      }
      case "settlement": {
        if (!mouthPoint || !riverWaypoint) return false;
        if (data.settlementTarget === "mouth") {
          return Math.hypot(x - mouthPoint.x, y - mouthPoint.y) < 12;
        }
        const target = { x: riverWaypoint.x, y: riverWaypoint.y };
        return Math.hypot(x - target.x, y - target.y) < 16;
      }
      case "second-settlement": {
        if (!settlementPos || !coastlineX) return false;
        const dy = data.secondSettlementDir === "north" ? settlementPos.y - y : y - settlementPos.y;
        return Math.abs(x - coastlineX.x) < 10 && dy > 16 && y >= 6 && y <= 92;
      }
      default:
        return false;
    }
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
    let raf = 0;

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function px(p: Point) {
      return { x: (p.x / 100) * width, y: (p.y / 100) * height };
    }

    let paper: HTMLCanvasElement | null = null;
    const hsh = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };

    function buildPaper() {
      paper = document.createElement("canvas");
      paper.width = Math.max(1, width);
      paper.height = Math.max(1, height);
      const g = paper.getContext("2d")!;
      const bg = g.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.75);
      bg.addColorStop(0, "#e8e0c8");
      bg.addColorStop(1, "#cdbf9c");
      g.fillStyle = bg;
      g.fillRect(0, 0, width, height);
      for (let i = 0; i < width * height / 110; i++) {
        g.fillStyle = `rgba(110, 85, 50, ${0.02 + hsh(i) * 0.05})`;
        g.fillRect(hsh(i * 3 + 1) * width, hsh(i * 5 + 2) * height, 1.2, 1.2);
      }
      for (let i = 0; i < 5; i++) {
        const sx = hsh(i + 70) * width, sy = hsh(i + 90) * height, sr = 30 + hsh(i + 110) * 70;
        const st = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
        st.addColorStop(0, "rgba(130, 95, 45, 0.1)");
        st.addColorStop(1, "rgba(130, 95, 45, 0)");
        g.fillStyle = st;
        g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
      }
      // faint graticule
      g.strokeStyle = "rgba(60, 50, 35, 0.1)";
      g.lineWidth = 1;
      for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo((i / 8) * width, 0); g.lineTo((i / 8) * width, height); g.stroke(); }
      for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(0, (i / 5) * height); g.lineTo(width, (i / 5) * height); g.stroke(); }
    }

    function draw() {
      if (!paper || paper.width !== Math.max(1, width)) buildPaper();
      ctx.drawImage(paper!, 0, 0, width, height);
      const ink = "#2b3a4a";

      if (coastlineX !== null) {
        const cx = (coastlineX.x / 100) * width;
        const edge = (y: number) => cx + Math.sin(y / 26) * 8 + Math.sin(y / 9) * 2.5;
        ctx.beginPath();
        ctx.moveTo(edge(0), 0);
        for (let y = 0; y <= height; y += 6) ctx.lineTo(edge(y), y);
        ctx.lineTo(width, height);
        ctx.lineTo(width, 0);
        ctx.closePath();
        const sea = ctx.createLinearGradient(cx, 0, width, 0);
        sea.addColorStop(0, "#9fbfca");
        sea.addColorStop(1, "#7a9fb0");
        ctx.fillStyle = sea;
        ctx.fill();
        // shoreline echo lines, the way old charts shade the water along a coast
        for (let k = 1; k <= 4; k++) {
          ctx.strokeStyle = `rgba(43, 58, 74, ${0.3 - k * 0.055})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let y = 0; y <= height; y += 6) { const x = edge(y) + k * 9; if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
          ctx.stroke();
        }
        // little wave ticks further out
        ctx.strokeStyle = "rgba(255,255,255,0.4)";
        for (let i = 0; i < 26; i++) {
          const wy = hsh(i + 5) * height, wx = edge(wy) + 50 + hsh(i + 9) * (width - cx - 80);
          if (wx > width - 10) continue;
          ctx.beginPath(); ctx.moveTo(wx, wy); ctx.quadraticCurveTo(wx + 5, wy - 4, wx + 10, wy); ctx.quadraticCurveTo(wx + 15, wy + 4, wx + 20, wy); ctx.stroke();
        }
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let y = 0; y <= height; y += 6) { if (y === 0) ctx.moveTo(edge(y), y); else ctx.lineTo(edge(y), y); }
        ctx.stroke();
      }

      if (lakePos) {
        const p = px(lakePos);
        const lg = ctx.createRadialGradient(p.x - 4, p.y - 3, 0, p.x, p.y, 18);
        lg.addColorStop(0, "#b4d0da");
        lg.addColorStop(1, "#86a9b8");
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 16, 11, 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.strokeStyle = "rgba(43,58,74,0.35)";
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 11, 7, 0.2, 0, Math.PI * 2); ctx.stroke();
      }

      if (mountainPos && mouthPoint && riverWaypoint) {
        const m = px(mountainPos);
        const wp = px(riverWaypoint);
        const e = px(mouthPoint);
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(43,58,74,0.45)";
        ctx.lineWidth = 4.6;
        ctx.beginPath(); ctx.moveTo(m.x, m.y + 20); ctx.quadraticCurveTo(wp.x, wp.y, e.x, e.y); ctx.stroke();
        ctx.strokeStyle = "#8fb3c2";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(m.x, m.y + 20); ctx.quadraticCurveTo(wp.x, wp.y, e.x, e.y); ctx.stroke();
      }

      if (hillsPos) {
        const p = px(hillsPos);
        for (const [dx, s] of [[-16, 12], [0, 16], [16, 12]] as [number, number][]) {
          ctx.fillStyle = "rgba(168, 140, 100, 0.85)";
          ctx.beginPath(); ctx.ellipse(p.x + dx, p.y, s, s * 0.55, 0, Math.PI, 0); ctx.fill();
          ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.stroke();
          ctx.strokeStyle = "rgba(43,58,74,0.35)";
          for (let h = 1; h < 4; h++) { ctx.beginPath(); ctx.moveTo(p.x + dx - s * 0.4 + h * 3, p.y - 1); ctx.lineTo(p.x + dx - s * 0.3 + h * 3.5, p.y - s * 0.4); ctx.stroke(); }
        }
      }

      if (mountainPos) {
        const p = px(mountainPos);
        for (const [dx, s] of [[-14, 22], [8, 30], [-2, 26]] as [number, number][]) {
          const tx = p.x + dx, ty = p.y;
          ctx.fillStyle = "#b08a6a";
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - s * 0.5, ty + s); ctx.lineTo(tx + s * 0.5, ty + s); ctx.closePath(); ctx.fill();
          ctx.fillStyle = "rgba(60, 40, 25, 0.35)";
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + s * 0.5, ty + s); ctx.lineTo(tx + s * 0.05, ty + s); ctx.closePath(); ctx.fill();
          ctx.fillStyle = "#f4efe2";
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - s * 0.17, ty + s * 0.34); ctx.lineTo(tx - s * 0.04, ty + s * 0.28); ctx.lineTo(tx + s * 0.05, ty + s * 0.36); ctx.lineTo(tx + s * 0.17, ty + s * 0.34); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = ink; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(tx - s * 0.5, ty + s); ctx.lineTo(tx, ty); ctx.lineTo(tx + s * 0.5, ty + s); ctx.stroke();
        }
      }

      if (forestPos) {
        const p = px(forestPos);
        for (const [dx, dy] of [[0, 0], [-10, 6], [10, 4], [-4, -10], [8, -8], [-16, -2], [16, 12], [0, 12]] as [number, number][]) {
          const tx = p.x + dx, ty = p.y + dy;
          ctx.fillStyle = "#6d9262";
          ctx.beginPath(); ctx.moveTo(tx, ty - 11); ctx.lineTo(tx - 6, ty + 3); ctx.lineTo(tx + 6, ty + 3); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = ink; ctx.lineWidth = 0.9; ctx.stroke();
          ctx.fillStyle = "#5a3f28"; ctx.fillRect(tx - 0.8, ty + 3, 1.6, 3);
        }
      }

      function drawSettlement(pos: Point) {
        const p = px(pos);
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.beginPath(); ctx.ellipse(p.x + 1, p.y + 5, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
        for (const [dx, w, h] of [[-6, 7, 6], [2, 8, 8], [-1, 6, 5]] as [number, number, number][]) {
          ctx.fillStyle = "#d9c7a0"; ctx.fillRect(p.x + dx, p.y - h + 3, w, h);
          ctx.fillStyle = "#b85a57";
          ctx.beginPath(); ctx.moveTo(p.x + dx - 1, p.y - h + 3); ctx.lineTo(p.x + dx + w / 2, p.y - h - 2); ctx.lineTo(p.x + dx + w + 1, p.y - h + 3); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = ink; ctx.lineWidth = 0.8; ctx.strokeRect(p.x + dx, p.y - h + 3, w, h);
        }
        ctx.strokeStyle = ink; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(p.x + 8, p.y + 3); ctx.lineTo(p.x + 8, p.y - 14); ctx.stroke();
        ctx.fillStyle = "#b85a57";
        ctx.beginPath(); ctx.moveTo(p.x + 8, p.y - 14); ctx.lineTo(p.x + 15, p.y - 11); ctx.lineTo(p.x + 8, p.y - 8); ctx.closePath(); ctx.fill();
      }

      if (settlementPos) drawSettlement(settlementPos);
      if (secondSettlementPos) drawSettlement(secondSettlementPos);

      // compass rose and a drawn border, so the page reads as a chart
      const crx = width * 0.09, cry = height * 0.85, cr = Math.min(width, height) * 0.07;
      ctx.save();
      ctx.translate(crx, cry);
      ctx.strokeStyle = "rgba(43,58,74,0.6)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, cr * 0.72, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = i === 3 ? "#b85a57" : "rgba(43,58,74,0.75)";
        ctx.beginPath(); ctx.moveTo(0, -cr); ctx.lineTo(cr * 0.16, -cr * 0.16); ctx.lineTo(-cr * 0.16, -cr * 0.16); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = "rgba(43,58,74,0.7)";
      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText("N", crx, cry - cr - 6);
      ctx.textAlign = "left";
      ctx.strokeStyle = "rgba(43,58,74,0.55)";
      ctx.lineWidth = 2;
      ctx.strokeRect(8, 8, width - 16, height - 16);
      ctx.lineWidth = 0.8;
      ctx.strokeRect(13, 13, width - 26, height - 26);
      const edgeShade = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.4, width / 2, height / 2, Math.max(width, height) * 0.75);
      edgeShade.addColorStop(0, "rgba(90, 60, 25, 0)");
      edgeShade.addColorStop(1, "rgba(90, 60, 25, 0.28)");
      ctx.fillStyle = edgeShade;
      ctx.fillRect(0, 0, width, height);

      if (finished) {
        const fog = ctx.createLinearGradient(0, 0, width * 0.35, 0);
        fog.addColorStop(0, "rgba(217,214,201,0.97)");
        fog.addColorStop(1, "rgba(217,214,201,0)");
        ctx.fillStyle = fog;
        ctx.fillRect(0, 0, width * 0.35, height);
        ctx.fillStyle = "rgba(38,55,71,0.5)";
        ctx.font = '12px "IBM Plex Mono", "SFMono-Regular", monospace';
        ctx.save();
        ctx.translate(width * 0.1, height * 0.5);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText("UNCHARTED", 0, 0);
        ctx.restore();
      }

      raf = requestAnimationFrame(draw);
    }

    function onClick(e: MouseEvent) {
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      const currentClue = data.clues[clueIndex];
      if (!currentClue || !currentClue.manual || placements[clueIndex] !== undefined) return;
      if (validate(x, y)) {
        setPlacements((prev) => ({ ...prev, [clueIndex]: { x, y } }));
        setRejectFlash(null);
      } else {
        setRejectFlash({ x, y });
        window.setTimeout(() => setRejectFlash(null), 500);
      }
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
    // Re-bind whenever any placement, the active clue, or the expedition changes,
    // since the click handler and drawing both depend on all of them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placements, clueIndex, data, finished]);

  function nextClue() {
    setClueIndex((i) => Math.min(data.clues.length - 1, i + 1));
  }

  function newExpedition() {
    setExpedition((e) => e + 1);
    setClueIndex(0);
    setPlacements({});
    setRejectFlash(null);
  }

  if (!clue) return null;

  return (
    <ExperienceLayout title="The Cartographer" category="History & Culture" accent="#8fafbd" background="#d9d6c9" light>
      <div className={styles.stage}>
        <div className={styles.expeditionLabel}>Expedition {expedition}</div>

        <div className={styles.mapFrame}>
          <canvas ref={canvasRef} className={styles.canvas} />
          {rejectFlash && (
            <div
              className={styles.rejectMark}
              style={{ left: `${rejectFlash.x}%`, top: `${rejectFlash.y}%` }}
            />
          )}
        </div>

        <div className={styles.reportBox}>
          <div className={styles.reportEyebrow}>Report {clueIndex + 1} of {data.clues.length}</div>
          <p className={styles.reportText}>{clue.text}</p>
          {clue.manual && !placedForCurrent && (
            <p className={styles.prompt}>
              {rejectFlash ? "That doesn't match the report — look again." : "Click the map to place it."}
            </p>
          )}
        </div>

        {!finished ? (
          <button type="button" className={styles.nextButton} onClick={nextClue} disabled={!placedForCurrent}>
            Next report {"\u2192"}
          </button>
        ) : (
          <div className={styles.donePanel}>
            <button type="button" className={styles.nextButton} onClick={newExpedition}>
              A new expedition {"\u2192"}
            </button>
          </div>
        )}
      </div>
    </ExperienceLayout>
  );
}
