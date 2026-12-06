import * as React from "react";
import { PenWriting, Play, Scan } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { useI18n } from "@/i18n";

/**
 * Нижняя карточка: выбор пробного задания и запуск.
 *
 * «Интерактивно» и «Границы» — тоггл-группа (выбран один либо ни одного).
 * «Запустить» выполняет выбранный режим, а если ничего не выбрано — режет.
 */
export function JobActions({ testMode, onPickMode, onStart, disabled, busy }) {
  const { t } = useI18n();

  return (
    <div className="pointer-events-auto rounded-xl border border-border/60 bg-background p-2 shadow-[0_-8px_24px_-16px_rgba(0,0,0,0.95)]">
      <div className="mb-2 flex items-center gap-2">
        <Button
          size="sm"
          variant={testMode === "trace" ? "default" : "outline"}
          className="flex-1"
          onClick={() => onPickMode("trace")}
          title="Прогон по контурам без резки: плоттер едет по заданию, нож не опускается"
        >
          <PenWriting className="h-3.5 w-3.5" />
          {t("Интерактивно")}
          <Hint text="Прогон по контурам без опускания ножа: плоттер проедет всё задание и отработает метки, но резать не будет." />
        </Button>
        <Button
          size="sm"
          variant={testMode === "border" ? "default" : "outline"}
          className="flex-1"
          onClick={() => onPickMode("border")}
          title="Показать границы задания: плоттер проедет рамку габарита"
        >
          <Scan className="h-3.5 w-3.5" />
          {t("Границы")}
          <Hint text="Плоттер проедет рамку габарита задания — видно, где начинается и заканчивается работа." />
        </Button>
      </div>
      <Button size="xl" className="w-full" disabled={disabled || busy} onClick={onStart}>
        <Play className="h-4 w-4" />
        {t("Запустить")}
        <Hint text="Выполняет выбранный режим: прогон без резки, рамку границ или обычную резку, если ничего не выбрано." />
      </Button>
    </div>
  );
}
