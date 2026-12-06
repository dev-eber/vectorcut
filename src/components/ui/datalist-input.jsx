import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Поле ввода со списком готовых значений в стиле shadcn/ui.
 *
 * Значение вводится вручную или выбирается из подсказок. Суффикс (например,
 * «°») — часть текста поля: пока поле в фокусе, его можно стереть как обычный
 * символ; когда фокус уходит, суффикс возвращается на место.
 */
export function DatalistInput({
  value,
  onChange,
  options = [],
  suffix,
  min,
  max,
  ariaLabel,
  className,
  placeholder,
}) {
  const [open, setOpen] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [draft, setDraft] = React.useState(String(value ?? ""));
  const wrapRef = React.useRef(null);
  const inputRef = React.useRef(null);

  React.useEffect(() => {
    setDraft(String(value ?? ""));
  }, [value]);

  React.useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const apply = (raw) => {
    const parsed = Number(String(raw).replace(",", "."));
    const safe = Number.isFinite(parsed) ? parsed : 0;
    const low = Number.isFinite(min) ? Math.max(min, safe) : safe;
    const high = Number.isFinite(max) ? Math.min(max, low) : low;
    onChange?.(high);
    setDraft(String(high));
    return String(high);
  };

  // В фокусе показываем только то, что ввёл пользователь: суффикс можно
  // стереть. Вне фокуса суффикс стоит рядом с числом.
  const display = focused ? draft : draft === "" ? "" : `${draft}${suffix || ""}`;

  return (
    <div ref={wrapRef} className={cn("relative flex h-6 items-center", className)}>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        value={display}
        aria-label={ariaLabel}
        placeholder={placeholder}
        onFocus={(event) => {
          setFocused(true);
          setOpen(true);
          const el = event.currentTarget;
          const caret = el.value.length;
          requestAnimationFrame(() => el.setSelectionRange(caret, caret));
        }}
        onChange={(event) => {
          const raw = event.target.value.replace(/[^\d.,-]/g, "");
          setDraft(raw);
          if (raw.trim() === "" || raw.trim() === "-") return;
          const parsed = Number(raw.replace(",", "."));
          if (Number.isFinite(parsed)) onChange?.(parsed);
        }}
        onBlur={() => {
          setFocused(false);
          apply(draft);
          setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply(draft);
            setOpen(false);
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            setDraft(String(value ?? ""));
            setOpen(false);
            event.currentTarget.blur();
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="h-6 w-full min-w-0 rounded-none border-0 bg-transparent px-0 text-right text-[10px] leading-none tabular-nums text-foreground outline-none"
      />

      {open && options.length ? (
        <div
          // Не даём полю потерять фокус, иначе список закроется раньше клика.
          onMouseDown={(event) => event.preventDefault()}
          className="absolute right-0 top-6 z-40 min-w-[64px] overflow-hidden rounded-md border border-border bg-popover p-0.5 shadow-lg"
        >
          {options.map((option) => (
            <button
              key={String(option)}
              type="button"
              onMouseDown={(event) => {
                event.preventDefault();
                const next = apply(option);
                setDraft(next);
                setOpen(false);
                inputRef.current?.focus();
              }}
              className={cn(
                "flex w-full items-center rounded px-2 py-1 text-left text-[11px] tabular-nums hover:bg-accent",
                Number(option) === Number(value) ? "text-primary" : "text-popover-foreground",
              )}
            >
              {option}
              {suffix || ""}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
