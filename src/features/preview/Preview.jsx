import * as React from "react";
import { HandTool, Loader2, Maximize, MirrorLeft, RotateRight, ZoomIn, ZoomOut } from "@/components/icons";
import { anchorAxes } from "@/lib/cutting";
import { DatalistInput } from "@/components/ui/datalist-input";
import { Select } from "@/components/ui/select";

/**
 * Предпросмотр задания: материал (muted-лист) на тёмном столе, линейки в мм,
 * оси координат и метки ARMS. Масштаб — автоподбор, плюс кнопки зума.
 */

const RULER = { left: 34, top: 20, right: 14, bottom: 14 };

/** Шаг линеек в мм, подобранный под масштаб (чтобы подписи не слипались). */
function niceStep(scale) {
  const targetPx = 64;
  const raw = targetPx / Math.max(scale, 0.0001);
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const base = raw / pow;
  const mult = base <= 1 ? 1 : base <= 2 ? 2 : base <= 5 ? 5 : 10;
  return mult * pow;
}

function clamp(v, lo, hi) {
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
}

export function Preview({ job, settings, interactive = false, onMove, onRotate, onMirror, onInteractive, showBounds = false, loading = false }) {
  const canvasRef = React.useRef(null);
  // Канвас монтируется позже (плейсхолдер загрузки) — рисуем, когда он появился.
  const [canvasEl, setCanvasEl] = React.useState(null);
  const wrapRef = React.useRef(null);
  const viewRef = React.useRef({ scale: 1 });
  const dragRef = React.useRef(null);
  const [size, setSize] = React.useState({ w: 800, h: 600 });
  const [zoom, setZoom] = React.useState(1);

  // Перетаскивание задания мышью в «интерактивном» режиме.
  const onPointerDown = (event) => {
    if (!interactive) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerMove = (event) => {
    if (!interactive || !dragRef.current) return;
    const scale = viewRef.current.scale || 1;
    const dx = (event.clientX - dragRef.current.x) / scale;
    const dy = -(event.clientY - dragRef.current.y) / scale;
    dragRef.current = { x: event.clientX, y: event.clientY };
    if (dx || dy) onMove?.({ dx, dy });
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  React.useEffect(() => {
    if (!wrapRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize({ w: Math.max(200, r.width), h: Math.max(200, r.height) });
    });
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  // Рисуем по фактическому размеру обёртки: канвас монтируется позже первого
  // рендера, и сохранённый в состоянии размер может быть ещё нулевым.
  React.useLayoutEffect(() => {
    const canvas = canvasEl || canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !job?.ok) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(200, Math.round(wrap.clientWidth || size.w));
    const h = Math.max(200, Math.round(wrap.clientHeight || size.h));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Тема: цвет материала берём из --muted, «стол» — чуть темнее фона.
    const css = getComputedStyle(document.documentElement);
    const muted = css.getPropertyValue("--muted").trim() || "240 3.7% 15.9%";
    const materialFill = `hsl(${muted})`;

    const bands = job.bands || [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const band of bands) {
      for (const path of band.paths) {
        for (const [x, y] of path.pts) {
          const yy = y + (band.dy || 0);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (yy < minY) minY = yy;
          if (yy > maxY) maxY = yy;
        }
      }
    }
    if (!Number.isFinite(minX)) return;

    const mediaW = Number(settings.mediaWidth) || 603;
    const mediaH = Number(settings.mediaLength) || 5000;

    // Лист материала лежит относительно нуля по «Началу»: если начало справа,
    // лист уходит влево, если по центру — лист вокруг нуля, и т.д.
    const { vx: ax, vy: ay } = anchorAxes(settings.origin);
    const sheet = {
      x0: ax === "right" ? -mediaW : ax === "center" ? -mediaW / 2 : 0,
      x1: ax === "right" ? 0 : ax === "center" ? mediaW / 2 : mediaW,
      y0: ay === "top" ? -mediaH : ay === "center" ? -mediaH / 2 : 0,
      y1: ay === "top" ? 0 : ay === "center" ? mediaH / 2 : mediaH,
    };

    const jobW = Math.max(1, maxX - minX);
    const jobH = Math.max(1, maxY - minY);
    const marginX = Math.max(12, jobW * 0.08);
    const marginY = Math.max(12, jobH * 0.08);
    const availW = Math.max(40, w - RULER.left - RULER.right);
    const availH = Math.max(40, h - RULER.top - RULER.bottom);

    // Автоподбор: задание с полем вписывается в кадр; zoom множит масштаб.
    const fitScale = Math.min(availW / (jobW + marginX * 2), availH / (jobH + marginY * 2));
    const scale = fitScale * zoom;

    const viewW = availW / scale;
    const viewH = availH / scale;
    // Кадр всегда по заданию: при включении «руки» картинка не должна
    // прыгать в начало координат, иначе кажется, что задание «уехало».
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    let viewX0 = centerX - viewW / 2;
    let viewY0 = centerY - viewH / 2;
    if (sheet.x1 - sheet.x0 >= viewW) {
      viewX0 = clamp(viewX0, sheet.x0, sheet.x1 - viewW);
    }
    if (sheet.y1 - sheet.y0 >= viewH) {
      viewY0 = clamp(viewY0, sheet.y0, sheet.y1 - viewH);
    }
    const viewX1 = viewX0 + viewW;
    const viewY1 = viewY0 + viewH;

    const ox = RULER.left - viewX0 * scale;
    const oy = RULER.top + viewY1 * scale;
    const px = (x) => ox + x * scale;
    const py = (y) => oy - y * scale;
    viewRef.current = { scale };

    // «Стол»
    ctx.fillStyle = "#101114";
    ctx.fillRect(0, 0, w, h);

    // Материал (muted, не белый)
    const sx = px(sheet.x0);
    const sy = py(sheet.y1);
    const sw = (sheet.x1 - sheet.x0) * scale;
    const sh = (sheet.y1 - sheet.y0) * scale;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = materialFill;
    ctx.fillRect(sx, sy, sw, sh);
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    ctx.strokeRect(sx + 0.5, sy + 0.5, sw, sh);

    // Границы материала (по кнопке «Границы»): пунктир и размеры листа.
    if (showBounds) {
      ctx.save();
      ctx.strokeStyle = "rgba(96,165,250,0.9)";
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(sx + 0.5, sy + 0.5, sw, sh);
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(96,165,250,0.95)";
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(`${mediaW} × ${mediaH} мм`, sx + 6, sy - 4);
      ctx.restore();
    }

    // Границы полос
    if (settings.tiling) {
      ctx.save();
      ctx.strokeStyle = "rgba(96,165,250,0.45)";
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1;
      for (const band of bands) {
        const top = py((band.rect ? band.rect[3] : 0) + 0);
        ctx.beginPath();
        ctx.moveTo(px(sheet.x0), top);
        ctx.lineTo(px(sheet.x1), top);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Пути реза
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = 1.1;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const band of bands) {
      for (const path of band.paths) {
        if (path.pts.length < 2) continue;
        ctx.beginPath();
        path.pts.forEach(([x, y], i) => {
          const X = px(x);
          const Y = py(y + (band.dy || 0));
          if (i === 0) ctx.moveTo(X, Y);
          else ctx.lineTo(X, Y);
        });
        ctx.stroke();
      }
    }

    // Рамка задания
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.strokeRect(px(minX), py(maxY), (maxX - minX) * scale, (maxY - minY) * scale);
    ctx.setLineDash([]);

    // ---------- линейки ----------
    const step = niceStep(scale);
    ctx.fillStyle = "rgba(15,16,19,0.94)";
    ctx.fillRect(0, 0, w, RULER.top);
    ctx.fillRect(0, 0, RULER.left, h);

    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.lineWidth = 1;

    const startX = Math.ceil(viewX0 / step) * step;
    for (let x = startX; x <= viewX1; x += step) {
      const X = Math.round(px(x)) + 0.5;
      if (X < RULER.left || X > w - 2) continue;
      ctx.beginPath();
      ctx.moveTo(X, RULER.top - 6);
      ctx.lineTo(X, RULER.top);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(String(Math.round(x)), X, 3);
    }

    const startY = Math.ceil(viewY0 / step) * step;
    for (let y = startY; y <= viewY1; y += step) {
      const Y = Math.round(py(y)) + 0.5;
      if (Y < RULER.top || Y > h - 2) continue;
      ctx.beginPath();
      ctx.moveTo(RULER.left - 6, Y);
      ctx.lineTo(RULER.left, Y);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(String(Math.round(y)), RULER.left - 8, Y);
    }

    // Уголок линеек
    ctx.fillStyle = "rgba(15,16,19,0.98)";
    ctx.fillRect(0, 0, RULER.left, RULER.top);

    // Оси координат материала
    const X0 = px(0);
    const Y0 = py(0);
    if (X0 > RULER.left && X0 < w - 10 && Y0 > RULER.top && Y0 < h - 10) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(220,38,38,0.95)";
      ctx.beginPath();
      ctx.moveTo(X0, Y0 - 2);
      ctx.lineTo(X0, Y0 - 34);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(X0 - 4, Y0 - 26);
      ctx.lineTo(X0, Y0 - 34);
      ctx.lineTo(X0 + 4, Y0 - 26);
      ctx.stroke();

      ctx.strokeStyle = "rgba(37,99,235,0.95)";
      const dirX = ax === "right" ? -1 : 1; // ось X смотрит внутрь листа
      ctx.beginPath();
      ctx.moveTo(X0 + dirX * 2, Y0);
      ctx.lineTo(X0 + dirX * 34, Y0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(X0 + dirX * 26, Y0 - 4);
      ctx.lineTo(X0 + dirX * 34, Y0);
      ctx.lineTo(X0 + dirX * 26, Y0 + 4);
      ctx.stroke();
    }
  }, [canvasEl, job, settings, size, zoom, showBounds]);

  return (
    <div
      ref={wrapRef}
      className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-xl bg-[#101114]"
    >
      {loading ? (
        <div className="flex flex-col items-center gap-3 px-6 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <div className="text-sm text-muted-foreground">Загружаю задание из VectorCraft…</div>
        </div>
      ) : job?.ok ? (
        <canvas
          ref={(el) => {
            canvasRef.current = el;
            setCanvasEl(el);
          }}
          style={{ width: size.w, height: size.h }}
          className={interactive ? "cursor-grab active:cursor-grabbing" : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      ) : (
        <div className="px-6 text-center text-sm text-muted-foreground">
          {job?.error || "Нет данных для предпросмотра"}
        </div>
      )}

      {/* Управление предпросмотром: отдельные капсулы для зума, поворота, зеркал и руки */}
      <div className="absolute right-5 top-[26px] flex items-start gap-1">
        <div className="flex items-center gap-0.5 rounded-lg border border-border/60 bg-background/80 p-0.5 backdrop-blur">
          <button
            type="button"
            title="Уменьшить"
            aria-label="Уменьшить"
            onClick={() => setZoom((z) => Math.max(0.25, z / 1.25))}
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-9 text-center text-[10px] tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            title="Увеличить"
            aria-label="Увеличить"
            onClick={() => setZoom((z) => Math.min(8, z * 1.25))}
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Вписать задание"
            aria-label="Вписать задание"
            onClick={() => setZoom(1)}
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Maximize className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex h-7 items-center gap-1.5 rounded-lg border border-border/60 bg-background/80 px-1.5 backdrop-blur">
          <RotateRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <DatalistInput
            value={Math.round(Number(settings?.rotate) || 0)}
            onChange={(next) => onRotate?.(Number(next) || 0)}
            options={[0, 90, 180, 270, 360]}
            suffix="°"
            min={0}
            max={360}
            ariaLabel="Поворот задания"
            className="w-[32px] shrink-0"
          />
        </div>

        <div className="flex items-center gap-0.5 rounded-lg border border-border/60 bg-background/80 p-0.5 backdrop-blur">
          <button
            type="button"
            title="Зеркально по горизонтали"
            aria-label="Зеркально по горизонтали"
            onClick={() => onMirror?.("h")}
            className={[
              "flex h-6 w-6 items-center justify-center rounded-md transition-colors",
              settings?.mirror
                ? "bg-primary/20 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            ].join(" ")}
          >
            <MirrorLeft className={["h-3.5 w-3.5", settings?.mirror ? "-scale-x-100" : ""].join(" ")} />
          </button>
          <button
            type="button"
            title="Зеркально по вертикали"
            aria-label="Зеркально по вертикали"
            onClick={() => onMirror?.("v")}
            className={[
              "flex h-6 w-6 items-center justify-center rounded-md transition-colors",
              settings?.mirrorV
                ? "bg-primary/20 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            ].join(" ")}
          >
            <MirrorLeft className={["h-3.5 w-3.5 rotate-90", settings?.mirrorV ? "-scale-x-100" : ""].join(" ")} />
          </button>
        </div>

        <div className="flex items-center gap-0.5 rounded-lg border border-border/60 bg-background/80 p-0.5 backdrop-blur">
          <button
            type="button"
            title={interactive ? "Перетаскивание включено" : "Перетаскивать задание мышью"}
            aria-label="Рука"
            onClick={() => onInteractive?.()}
            className={[
              "flex h-6 w-6 items-center justify-center rounded-md transition-colors",
              interactive
                ? "bg-primary/20 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            ].join(" ")}
          >
            <HandTool className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

    </div>
  );
}
