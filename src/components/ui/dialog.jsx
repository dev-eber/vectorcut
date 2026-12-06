import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "@/components/icons";
import { cn } from "@/lib/utils";

export function Dialog({ open, onClose, title, subtitle, children, footer, className }) {
  React.useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8">
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
        onClick={() => onClose?.()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        className={cn(
          "animate-rise relative flex max-h-[min(84vh,860px)] w-full max-w-2xl flex-col overflow-hidden",
          "rounded-xl border border-border bg-card text-card-foreground shadow-[0_1px_0_rgb(255_255_255/0.05)_inset,0_30px_80px_-20px_rgb(0_0_0/0.9)]",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border/70 px-5 py-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold leading-tight">{title}</div>
            {subtitle ? (
              <div className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{subtitle}</div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            title="Закрыть"
            className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-xs leading-relaxed">
          {children}
        </div>

        {footer ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/70 px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/** Строка отчёта: название шага, отметка и сам ответ построчно. */
export function DialogStep({ title, ok, message, detail }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-border/60 bg-muted/20 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="font-mono text-[11px] text-foreground/80">{title}</div>
        <span
          className={cn(
            "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide",
            ok
              ? "bg-emerald-500/15 text-emerald-300"
              : "bg-destructive/15 text-destructive",
          )}
        >
          {ok ? "выполнено" : "ошибка"}
        </span>
      </div>
      {message ? (
        <div className="whitespace-pre-wrap break-words font-mono text-[11px] text-muted-foreground selection:bg-primary/30">
          {message}
        </div>
      ) : null}
      {detail ? (
        <div className="whitespace-pre-wrap break-words text-[11px] text-muted-foreground/80">
          {detail}
        </div>
      ) : null}
    </div>
  );
}

/** Сплошной текст без оформления шагов. */
export function DialogPre({ children }) {
  return (
    <pre className="whitespace-pre-wrap break-words rounded-lg border border-border/60 bg-muted/20 p-3 font-mono text-[11px] leading-relaxed text-muted-foreground selection:bg-primary/30">
      {children}
    </pre>
  );
}

/** Пометка «что это значит» — не ошибка, а подсказка. */
export function DialogNote({ tone = "info", children }) {
  return (
    <div
      className={cn(
        "rounded-lg border p-3 text-[11px] leading-relaxed",
        tone === "warn"
          ? "border-amber-500/30 bg-amber-500/10 text-amber-200/90"
          : "border-border/60 bg-muted/20 text-muted-foreground",
      )}
    >
      {children}
    </div>
  );
}
