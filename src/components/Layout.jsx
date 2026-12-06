import * as React from "react";

/** Сетка полей в 2–3 колонки. */
export function Row({ children, cols = 2 }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {children}
    </div>
  );
}

/** Приглушённый блок с заголовком внутри карточки. */
export function Panel({ title, children }) {
  return (
    <div className="rounded-xl bg-muted/20 p-3">
      {title ? (
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/70">
          {title}
        </div>
      ) : null}
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  );
}

/** Секция с заголовком капсом. */
export function Section({ title, children }) {
  return (
    <div className="flex flex-col gap-3">
      {title ? (
        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">
          {title}
        </div>
      ) : null}
      {children}
    </div>
  );
}
