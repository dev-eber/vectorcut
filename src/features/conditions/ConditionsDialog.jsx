import * as React from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Row } from "@/components/layout";

/**
 * «Условия резания» — материал, кромка и линия реза для плоттера.
 * Значения живут в состоянии главного окна и приходят пропсами.
 */
export function ConditionsDialog({ open, onClose, s, cond, condTab, setCondTab, setCondValue }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Условия резания"
      subtitle={`${s.device} · ${s.protocol === "hpgl" ? "HP-GL" : "GP-GL"} ${s.stepMm}`}
      footer={
        <Button size="sm" onClick={onClose}>
          Готово
        </Button>
      }
    >
        <Tabs value={condTab} onValueChange={setCondTab}>
          <TabsList className="w-full justify-between">
            <TabsTrigger value="media">Материал</TabsTrigger>
            <TabsTrigger value="edge">Кромка</TabsTrigger>
            <TabsTrigger value="line">Линия реза</TabsTrigger>
          </TabsList>

          <TabsContent value="media">
            <div className="flex flex-col gap-3">
              <Row>
                <Field label="Материал">
                  <Input
                    value={cond.mediaName}
                    onChange={(e) => setCondValue("mediaName", e.target.value)}
                  />
                </Field>
                <Field label="Инструмент">
                  <Select
                    value={cond.tool}
                    onValueChange={(v) => setCondValue("tool", v)}
                    options={["CB09U", "CB09U-K60", "CB15U", "Пишущий узел"]}
                  />
                </Field>
              </Row>
              <Row>
                <Field label="Смещение ножа">
                  <Input
                    type="number"
                    value={cond.bladeOffset}
                    onChange={(e) => setCondValue("bladeOffset", Number(e.target.value))}
                  />
                </Field>
                <Field label="Другое смещение" help="Смещение для инструмента, отличного от ножа.">
                  <Input
                    type="number"
                    value={cond.bladeOffsetOther}
                    onChange={(e) => setCondValue("bladeOffsetOther", Number(e.target.value))}
                  />
                </Field>
              </Row>
              <Row>
                <Field label="Ширина перфорации" help="Ширина перфорационных надрезов по краю задания.">
                  <Input
                    type="number"
                    value={cond.punchingWidth}
                    onChange={(e) => setCondValue("punchingWidth", Number(e.target.value))}
                  />
                </Field>
                <Field label="Держатель">
                  <Select
                    value={cond.toolHolder}
                    onValueChange={(v) => setCondValue("toolHolder", v)}
                    options={[
                      { value: "0.9 мм", label: "CB09U · 0.9 мм" },
                      { value: "1.5 мм", label: "CB15U · 1.5 мм" },
                    ]}
                  />
                </Field>
              </Row>
              <Row cols={3}>
                <Field label="Скорость, см/с" help="Скорость движения ножа. Меньше — чище резка тонких материалов.">
                  <Input
                    type="number"
                    value={cond.speed}
                    onChange={(e) => setCondValue("speed", Number(e.target.value))}
                  />
                </Field>
                <Field label="Сила" help="Давление ножа на материал. Подбирается под толщину и тип плёнки.">
                  <Input
                    type="number"
                    value={cond.force}
                    onChange={(e) => setCondValue("force", Number(e.target.value))}
                  />
                </Field>
                <Field label="Сила по Y" help="Отдельное давление для движения по вертикали.">
                  <Input
                    type="number"
                    value={cond.forceY}
                    onChange={(e) => setCondValue("forceY", Number(e.target.value))}
                  />
                </Field>
              </Row>
              <Row>
                <Field label="Ускорение">
                  <Input
                    type="number"
                    value={cond.acceleration}
                    onChange={(e) => setCondValue("acceleration", Number(e.target.value))}
                  />
                </Field>
                <Field label="Прижим кромки" help="Давление прижимного ролика на край материала.">
                  <Input
                    type="number"
                    value={cond.edgeForce}
                    onChange={(e) => setCondValue("edgeForce", Number(e.target.value))}
                  />
                </Field>
              </Row>
            </div>
          </TabsContent>

          <TabsContent value="edge">
            <div className="flex flex-col gap-3">
              <Field label="Тангенциальный нож" help="Режим поворотного ножа: острие разворачивается по направлению реза.">
                <Select
                  value={cond.tangential}
                  onValueChange={(v) => setCondValue("tangential", v)}
                  options={["Выкл", "Вкл"]}
                />
              </Field>
              <Row>
                <Field label="Перерез в начале, мм">
                  <Input
                    type="number"
                    step="0.1"
                    value={cond.overcutStart}
                    onChange={(e) => setCondValue("overcutStart", Number(e.target.value))}
                  />
                </Field>
                <Field label="Перерез в конце, мм">
                  <Input
                    type="number"
                    step="0.1"
                    value={cond.overcutEnd}
                    onChange={(e) => setCondValue("overcutEnd", Number(e.target.value))}
                  />
                </Field>
              </Row>
              <Row>
                <Field label="Начальная сила опускания" help="Давление в момент касания материала — влияет на чистоту входа ножа.">
                  <Input
                    type="number"
                    value={cond.initialDownForce}
                    onChange={(e) => setCondValue("initialDownForce", Number(e.target.value))}
                  />
                </Field>
                <Field label="Коррекция расстояния" help="Поправка на износ ножа: компенсирует заглубление.">
                  <Select
                    value={cond.distanceAdjust}
                    onValueChange={(v) => setCondValue("distanceAdjust", v)}
                    options={["Выкл", "Вкл"]}
                  />
                </Field>
              </Row>
              <Row>
                <Field label="Коррекция X" help="Поправка положения по горизонтали для этого инструмента.">
                  <Input
                    type="number"
                    value={cond.adjustX}
                    onChange={(e) => setCondValue("adjustX", Number(e.target.value))}
                  />
                </Field>
                <Field label="Коррекция Y" help="Поправка положения по вертикали для этого инструмента.">
                  <Input
                    type="number"
                    value={cond.adjustY}
                    onChange={(e) => setCondValue("adjustY", Number(e.target.value))}
                  />
                </Field>
              </Row>
            </div>
          </TabsContent>

          <TabsContent value="line">
            <div className="flex flex-col gap-3">
              <Field label="Линия реза">
                <Select
                  value={cond.cutLine}
                  onValueChange={(v) => setCondValue("cutLine", v)}
                  options={["Сплошная", "Пунктир"]}
                />
              </Field>
              <Row cols={3}>
                <Field label="Длина, мм" help="Длина штриха линии реза.">
                  <Input
                    type="number"
                    step="0.1"
                    value={cond.cutLength}
                    onChange={(e) => setCondValue("cutLength", Number(e.target.value))}
                  />
                </Field>
                <Field label="Промежуток, мм" help="Пауза между штрихами линии реза.">
                  <Input
                    type="number"
                    step="0.1"
                    value={cond.gapLength}
                    onChange={(e) => setCondValue("gapLength", Number(e.target.value))}
                  />
                </Field>
                <Field label="Сила">
                  <Input
                    type="number"
                    value={cond.cutLineForce}
                    onChange={(e) => setCondValue("cutLineForce", Number(e.target.value))}
                  />
                </Field>
              </Row>
              <div className="rounded-lg bg-muted/20 p-3 text-[11px] leading-relaxed text-muted-foreground">
                Значения условий применяются к заданию, которое уходит на плоттер. Панель
                повторяет Condition из Graphtec Remote Panel Utility.
              </div>
            </div>
          </TabsContent>
        </Tabs>
    </Dialog>
  );
}
