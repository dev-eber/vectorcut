import * as React from "react";
import { cn } from "@/lib/utils";
import { Hint } from "./hint";
import { Tr } from "@/i18n";

export function Switch({ checked, onCheckedChange, className, disabled, label, help }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn(
        "inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      <span
        className={cn(
          "relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full border transition-colors",
          checked ? "border-primary bg-primary/90" : "border-input bg-muted",
        )}
        style={{ height: 18, width: 32 }}
      >
        <span
          className={cn(
            "block rounded-full bg-background shadow transition-transform",
            checked ? "translate-x-[15px]" : "translate-x-[2px]",
          )}
          style={{ height: 14, width: 14 }}
        />
      </span>
      {label ? <span><Tr>{label}</Tr></span> : null}
      {help ? (
        <span
          onClick={(event) => event.stopPropagation()}
          className="inline-flex"
        >
          <Hint text={help} />
        </span>
      ) : null}
    </button>
  );
}

/**
 * Ползунок с дорожкой: значение показано прямо в «точке», за которую тянут.
 * Взаимодействие и клавиатуру оставляет нативный input[type=range] поверх
 * (прозрачный), поэтому мышь, таб и стрелки работают как обычно.
 */
export function Slider({ value, onValueChange, min = 0, max = 100, step = 1, className, disabled }) {
  const current = Math.min(max, Math.max(min, Number(value) || 0));
  const ratio = max === min ? 0 : (current - min) / (max - min);
  return (
    <div
      className={cn(
        "relative flex h-8 w-full touch-none items-center select-none",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
    >
      <div className="absolute inset-x-3 h-1 rounded-full bg-muted" />
      <div
        className="absolute left-3 h-1 rounded-full bg-primary/80"
        style={{ width: `calc((100% - 1.5rem) * ${ratio})` }}
      />
      <div
        className="pointer-events-none absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-primary bg-primary text-[10px] font-semibold leading-none text-primary-foreground shadow-sm"
        style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${ratio})`, top: "50%" }}
      >
        {current}
      </div>
      <input
        type="range"
        value={current}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => onValueChange?.(Number(e.target.value))}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent opacity-0"
      />
    </div>
  );
}
