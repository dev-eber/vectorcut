import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Две панели с перетаскиваемой границей: как в shadcn-демо resizable.
 * `direction` — "horizontal" (панели рядом) или "vertical" (одна над другой).
 * Размер второй панели в пикселях ограничен min…max, двойной клик по ручке
 * возвращает initial, стрелки двигают на 16 px.
 */
export function Resizable({
  first,
  second,
  secondClassName,
  direction = "horizontal",
  min = 320,
  max = 720,
  initial = 430,
  className,
}) {
  const horizontal = direction === "horizontal";
  const panelRef = React.useRef(null);
  const [size, setSize] = React.useState(initial);
  const [limits, setLimits] = React.useState({ min, max });
  const drag = React.useRef(null);

  // Ширину панели можно ограничить классами (`!min-w-30 !max-w-35`). Берём
  // вычисленные min/max-width и по ним же ограничиваем перетаскивание, иначе
  // CSS обрезает панель, а курсор продолжает двигать невидимый размер.
  React.useLayoutEffect(() => {
    const element = panelRef.current;
    if (!element) return;
    const style = window.getComputedStyle(element);
    const toPx = (value) => {
      const number = Number.parseFloat(value);
      return Number.isFinite(number) ? number : null;
    };
    setLimits({
      min: toPx(style.minWidth) ?? min,
      max: toPx(style.maxWidth) ?? max,
    });
  }, [min, max, secondClassName]);

  const clamp = React.useCallback(
    (value) => Math.min(limits.max, Math.max(limits.min, value)),
    [limits],
  );

  // Стартовая ширина тоже должна попасть в границы из классов.
  React.useEffect(() => {
    setSize((value) => clamp(value));
  }, [clamp]);

  React.useEffect(() => {
    const onMove = (event) => {
      if (!drag.current) return;
      const delta = horizontal
        ? event.clientX - drag.current.at
        : event.clientY - drag.current.at;
      // Тянем вправо/вниз — вторая панель уменьшается.
      setSize(clamp(drag.current.size - delta));
    };
    const onUp = () => {
      if (!drag.current) return;
      drag.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [clamp, horizontal]);

  const start = (event) => {
    event.preventDefault();
    drag.current = { at: horizontal ? event.clientX : event.clientY, size };
    document.body.style.cursor = horizontal ? "col-resize" : "row-resize";
    document.body.style.userSelect = "none";
  };

  const resizeBy = (step) =>
    setSize((value) =>
      horizontal ? clamp(value + step) : clamp(value - step),
    );

  return (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl p-1.5",
        horizontal ? "flex-row" : "flex-col",
        className,
      )}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg bg-card/20">
        {first}
      </div>

      <div
        role="separator"
        aria-orientation={horizontal ? "vertical" : "horizontal"}
        aria-valuenow={Math.round(size)}
        aria-valuemin={limits.min}
        aria-valuemax={limits.max}
        tabIndex={0}
        title="Потяните, чтобы изменить размер"
        onPointerDown={start}
        onDoubleClick={() => setSize(clamp(initial))}
        onKeyDown={(event) => {
          if (horizontal) {
            if (event.key === "ArrowLeft") resizeBy(16);
            if (event.key === "ArrowRight") resizeBy(-16);
          } else {
            if (event.key === "ArrowUp") resizeBy(16);
            if (event.key === "ArrowDown") resizeBy(-16);
          }
        }}
        className={cn(
          "group flex shrink-0 items-center justify-center outline-none",
          horizontal ? "w-2.5 cursor-col-resize" : "h-2.5 cursor-row-resize",
        )}
      >
        <span
          className={cn(
            "rounded-full bg-border transition-colors group-hover:bg-primary/60 group-focus-visible:bg-primary/60",
            horizontal ? "h-8 w-1" : "h-1 w-8",
          )}
        />
      </div>

      <div
        ref={panelRef}
        className={cn(
          "flex min-h-0 min-w-0 shrink-0 flex-col overflow-hidden rounded-lg bg-card/20",
          secondClassName,
        )}
        style={horizontal ? { width: size } : { height: size }}
      >
        {second}
      </div>
    </div>
  );
}
