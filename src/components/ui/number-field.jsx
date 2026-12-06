import * as React from "react";
import { Minus, Plus } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * Числовое поле в рамке с аддонами: «−» слева, «+» справа, нативные спиннеры
 * убраны. Кнопки шагают на `step` и повторяют шаг, пока их держат.
 */
export function NumberField({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  decimals = 0,
  className,
  disabled,
}) {
  const [text, setText] = React.useState(String(value));
  const valueRef = React.useRef(value);
  const changeRef = React.useRef(onChange);
  const holdTimer = React.useRef(null);
  const holdInterval = React.useRef(null);

  valueRef.current = value;
  changeRef.current = onChange;

  const stopHold = React.useCallback(() => {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (holdInterval.current !== null) {
      window.clearInterval(holdInterval.current);
      holdInterval.current = null;
    }
  }, []);

  React.useEffect(() => stopHold, [stopHold]);

  // Значение поменяли извне (ползунок, пресет) — подтянуть текст, но не мешать
  // набору «0.» или «1.5», где Number(text) уже совпадает с value.
  React.useEffect(() => {
    if (Number(text) !== Number(value)) setText(String(value));
  }, [value]);

  const round = (v) => Number(Number(v).toFixed(decimals));
  const clamp = (v) => round(Math.min(max, Math.max(min, v)));

  const commit = (raw) => {
    setText(raw);
    const n = Number(raw);
    if (raw !== "" && Number.isFinite(n)) changeRef.current(clamp(n));
  };

  const nudge = (dir) => {
    const current = Number(valueRef.current);
    const next = clamp(current + dir * step);
    if (next !== current) changeRef.current(next);
  };

  // Зажали кнопку: сразу шаг, затем автоповтор (сначала пауза 420 мс, потом 70 мс).
  const startHold = (dir) => (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    nudge(dir);
    stopHold();
    holdTimer.current = window.setTimeout(() => {
      holdInterval.current = window.setInterval(() => nudge(dir), 70);
    }, 420);
    window.addEventListener("pointerup", stopHold, { once: true });
    window.addEventListener("pointercancel", stopHold, { once: true });
  };

  const atMin = Number(value) <= min;
  const atMax = Number(value) >= max;

  const stepButton = (dir, atEdge) => (
    <button
      type="button"
      tabIndex={-1}
      title={dir < 0 ? "Меньше" : "Больше"}
      aria-label={dir < 0 ? "Меньше" : "Больше"}
      disabled={disabled || atEdge}
      onPointerDown={startHold(dir)}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onLostPointerCapture={stopHold}
      className="flex w-6 shrink-0 select-none items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {dir < 0 ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
    </button>
  );

  return (
    <div
      className={cn(
        "flex h-8 items-stretch overflow-hidden rounded-md border border-input bg-background/60",
        "focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 focus-within:ring-offset-background",
        disabled && "opacity-50",
        className,
      )}
    >
      {stepButton(-1, atMin)}
      <input
        type="number"
        inputMode="decimal"
        value={text}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => commit(e.target.value)}
        onBlur={() => {
          const next = clamp(Number(text) || min);
          setText(String(next));
          changeRef.current(next);
        }}
        className="w-full min-w-0 bg-transparent text-center text-xs tabular-nums outline-none"
      />
      {stepButton(1, atMax)}
    </div>
  );
}
