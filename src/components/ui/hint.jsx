import * as React from "react";
import { createPortal } from "react-dom";
import { InfoCircle } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * Подсказка к полю, лейблу или кнопке: маленькая иконка «i», при наведении
 * или фокусе показывает короткое пояснение.
 *
 * Текст рисуем порталом в body с fixed-координатами: иначе внутри панелей с
 * overflow он обрезается у края правого блока.
 */
export function Hint({ text, className }) {
  const [coords, setCoords] = React.useState(null);
  const iconRef = React.useRef(null);
  const timer = React.useRef(null);

  const WIDTH = 224;

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const el = iconRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const margin = 8;
      let left = rect.left + rect.width / 2 - WIDTH / 2;
      left = Math.max(margin, Math.min(left, window.innerWidth - WIDTH - margin));
      const above = rect.top > 90;
      const top = above ? rect.top - 8 : rect.bottom + 8;
      setCoords({ left, top, above });
    }, 120);
  };

  const hide = () => {
    window.clearTimeout(timer.current);
    setCoords(null);
  };

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!text) return null;

  return (
    <span
      ref={iconRef}
      className={cn("relative inline-flex shrink-0 items-center", className)}
      onClick={(event) => event.stopPropagation()}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      tabIndex={0}
      role="note"
      aria-label={text}
    >
      <InfoCircle className="h-3 w-3 opacity-60 transition-opacity hover:opacity-100" />
      {coords
        ? createPortal(
            <span
              style={{
                position: "fixed",
                left: coords.left,
                top: coords.top,
                width: WIDTH,
                transform: coords.above ? "translateY(-100%)" : "none",
              }}
              className="pointer-events-none z-[100] rounded-md border border-border bg-popover px-2 py-1.5 text-[11px] font-normal leading-snug text-popover-foreground shadow-xl"
            >
              {text}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
