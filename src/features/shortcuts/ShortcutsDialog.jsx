import * as React from "react";
import { X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ShortcutInput } from "@/components/ShortcutInput";

/**
 * Назначение горячих клавиш для команд плагина в VectorCraft.
 * Показывается после установки модуля и по кнопке с клавиатурой в шапке.
 */
export function ShortcutsDialog({
  open,
  onClose,
  items,
  onChange,
  onSave,
  saving,
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Горячие клавиши VectorCut"
      subtitle="Обе команды живут в меню «Объект» и в правом клике по холсту. Нажмите поле и введите сочетание."
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Позже
          </Button>
          <Button size="sm" onClick={onSave} disabled={saving || !items.length}>
            {saving ? "Назначаю…" : "Назначить"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 p-3"
          >
            <div className="min-w-0">
              <div className="text-xs font-medium">{item.label}</div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                Меню «Объект» · правый клик по холсту
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <ShortcutInput value={item.value} onChange={(next) => onChange(item.id, next)} />
              {item.value ? (
                <button
                  type="button"
                  title="Убрать сочетание"
                  onClick={() => onChange(item.id, "")}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>
        ))}
        <div className="text-[11px] leading-relaxed text-muted-foreground">
          Ctrl записывается как Cmd — так сочетания хранит VectorCraft. Backspace в поле
          очищает сочетание, «Назначить» применяет сразу, без перезапуска.
        </div>
      </div>
    </Dialog>
  );
}
