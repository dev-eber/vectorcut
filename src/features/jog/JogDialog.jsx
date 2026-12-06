import * as React from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/label";

/** Шаги перемещения, мм. */
const STEPS = [1, 10, 50];

/**
 * Окно продвижения головки. Логика — в useJog, здесь только интерфейс.
 */
export function JogDialog({ jog }) {
  return (
    <Dialog
      open={jog.open}
      onClose={() => jog.setOpen(false)}
      title="Продвижение головки"
      subtitle="Сдвиг каретки и головки плоттера. Нож поднят — резки нет."
      footer={
        <Button variant="ghost" size="sm" onClick={() => jog.setOpen(false)}>
          Закрыть
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Шаг, мм" help="Шаг перемещения — на него опираются стрелки и клавиатура.">
          <div className="flex gap-1.5">
            {STEPS.map((step) => (
              <Button
                key={step}
                size="sm"
                variant={jog.step === step ? "default" : "outline"}
                className="flex-1"
                onClick={() => jog.setStep(step)}
              >
                {step}
              </Button>
            ))}
          </div>
        </Field>

        <div className="grid w-full max-w-[220px] grid-cols-3 gap-1.5 self-center">
          <span />
          <Button
            size="sm"
            variant="outline"
            disabled={jog.busy}
            onPointerDown={() => jog.head(-jog.step, 0)}
            onPointerUp={jog.stop}
            onPointerLeave={jog.stop}
            title="От себя"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
          <span />
          <Button
            size="sm"
            variant="outline"
            disabled={jog.busy}
            onPointerDown={() => jog.head(0, jog.step)}
            onPointerUp={jog.stop}
            onPointerLeave={jog.stop}
            title="Влево"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={jog.busy}
            onPointerDown={() => jog.head(jog.step, 0)}
            onPointerUp={jog.stop}
            onPointerLeave={jog.stop}
            title="На себя"
          >
            <ArrowDown className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={jog.busy}
            onPointerDown={() => jog.head(0, -jog.step)}
            onPointerUp={jog.stop}
            onPointerLeave={jog.stop}
            title="Вправо"
          >
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

        <Button size="sm" variant="outline" className="w-full" onClick={() => jog.command("ORIGIN", "ORIGIN установлен")}>
          ORIGIN (пробел)
        </Button>

        <div className="text-[11px] leading-snug text-muted-foreground">
          {jog.status || "Стрелки клавиатуры двигают головку, Shift — быстро, пробел — ORIGIN."}
        </div>
      </div>
    </Dialog>
  );
}
