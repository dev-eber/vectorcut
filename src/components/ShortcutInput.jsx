import * as React from "react";
import { shortcutFromEvent } from "@/lib/shortcuts";

/**
 * Поле сочетания клавиш: фокус — и нажимайте клавиши; Backspace/Delete/Escape
 * очищает. Хранимый формат совместим с VectorCraft (Ctrl → Cmd).
 */
export function ShortcutInput({ value, onChange }) {
  const [recording, setRecording] = React.useState(false);

  return (
    <button
      type="button"
      onFocus={() => setRecording(true)}
      onBlur={() => setRecording(false)}
      onKeyDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape" || event.key === "Backspace" || event.key === "Delete") {
          onChange("");
          return;
        }
        const next = shortcutFromEvent(event);
        if (next) onChange(next);
      }}
      className={
        "flex h-8 min-w-[150px] items-center justify-center rounded-md border px-2.5 font-mono text-[11px] transition-colors " +
        (recording
          ? "border-primary/60 bg-primary/10 text-foreground"
          : "border-border/70 bg-background/60 text-foreground/90 hover:bg-accent")
      }
      title="Нажмите поле и введите сочетание; Backspace очищает"
    >
      {value || (recording ? "Нажмите сочетание…" : "Не задано")}
    </button>
  );
}
