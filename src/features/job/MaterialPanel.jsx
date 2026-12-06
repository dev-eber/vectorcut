import * as React from "react";
import { ChevronDown, ChevronRight, RefreshCw, Ruler } from "@/components/icons";
import { anchorAxes, anchorFromAxes } from "@/lib/cutting";
import { CUSTOM_SIZE_ID, MEDIA_SIZES, sizeById, sizeIdFor } from "@/lib/media";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { NumberField } from "@/components/ui/number-field";
import { Select } from "@/components/ui/select";
import { Slider, Switch } from "@/components/ui/switch";
import { Hint } from "@/components/ui/hint";

function Card({ title, aside, children }) {
  return (
    <div className="rounded-xl bg-muted/20 p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/70">
          {title}
        </span>
        {aside ? (
          <span className="truncate text-[11px] text-muted-foreground">{aside}</span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/**
 * Вкладка «Задание и материал»: две карточки — материал (лист и его ширина)
 * и задание (начало, позиция, масштаб, копии).
 */
export function MaterialPanel({ s, set, job, onReadWidth, widthLoading, selectionOnly, onSelectionOnly, hasSelection }) {
  const jobSize = job?.ok
    ? `${job.width.toFixed(1)} × ${job.height.toFixed(1)} мм`
    : "нет задания";

  const [feedOpen, setFeedOpen] = React.useState(false);
  const { vx, vy } = anchorAxes(s.origin);
  const setAnchor = (patch) =>
    set({ origin: anchorFromAxes(patch.vx ?? vx, patch.vy ?? vy) });

  return (
    <div className="flex flex-col gap-3">
      <Card title="Материал">
        {/* Формат листа: пока размеры совпадают со стандартом — он и выбран,
            любая ручная правка или чтение с плоттера даёт «Пользовательский». */}
        <Field label="Размер" className="mb-2">
          <Select
            className="text-[12px]"
            value={sizeIdFor(s.mediaWidth, s.mediaLength)}
            onValueChange={(id) => {
              if (id === CUSTOM_SIZE_ID) return;
              const size = sizeById(id);
              if (size) set({ mediaWidth: size.w, mediaLength: size.h });
            }}
            ariaLabel="Формат материала"
            options={[
              { value: CUSTOM_SIZE_ID, label: "Пользовательский" },
              ...MEDIA_SIZES.map((size) => ({
                value: size.id,
                label: `${size.label} · ${size.w} × ${size.h} мм`,
              })),
            ]}
          />
        </Field>

        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          <Field label="Ширина, мм" help="Ширина материала: по ней ограничено движение каретки и раскладка задания.">
            <NumberField
              value={s.mediaWidth}
              min={50}
              max={2000}
              step={1}
              onChange={(v) => set({ mediaWidth: v })}
            />
          </Field>
          <Field label="Высота, мм" help="Длина материала: влияет на раскладку копий и предел перемещения.">
            <NumberField
              value={s.mediaLength}
              min={50}
              max={60000}
              step={10}
              onChange={(v) => set({ mediaLength: v })}
            />
          </Field>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onReadWidth?.()}
            disabled={widthLoading}
            title="Запросить ширину материала у плоттера"
          >
            {widthLoading ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Ruler className="h-3.5 w-3.5" />
            )}
            {widthLoading ? "Спрашиваю плоттер…" : "Считать ширину с плоттера"}
          </Button>
        </div>
      </Card>

      <Card title="Задание" aside={jobSize}>
        {/* Только выделенное: берём в задание лишь выделенные объекты. */}
        <div className="mb-2 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-xs">
              Только выделенное
              <Hint text="В задание попадут только выделенные объекты. Метки совмещения остаются на своих местах." />
            </div>
            <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
              {hasSelection ? "В задание попадут только выделенные объекты" : "В VectorCraft ничего не выделено"}
            </div>
          </div>
          <Switch
            checked={Boolean(selectionOnly)}
            onCheckedChange={(next) => onSelectionOnly?.(next)}
            disabled={!hasSelection}
          />
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          <Field label="Начало" className="col-span-2">
            <div className="grid grid-cols-2 gap-3">
              <Select
                className="text-[12px]"
                value={vy}
                onValueChange={(v) => setAnchor({ vy: v })}
                ariaLabel="Начало: снизу или сверху"
                options={[
                  { value: "bottom", label: "Снизу" },
                  { value: "center", label: "Центр" },
                  { value: "top", label: "Сверху" },
                ]}
              />
              <Select
                className="text-[12px]"
                value={vx}
                onValueChange={(v) => setAnchor({ vx: v })}
                ariaLabel="Начало: слева или справа"
                options={[
                  { value: "left", label: "Слева" },
                  { value: "center", label: "Центр" },
                  { value: "right", label: "Справа" },
                ]}
              />
            </div>
          </Field>

          <Field label="Позиция X, мм" help="Смещение задания от выбранного начала отсчёта по горизонтали.">
            <NumberField
              value={s.posX}
              min={-9999}
              max={9999}
              step={1}
              decimals={1}
              onChange={(v) => set({ posX: v })}
            />
          </Field>
          <Field label="Позиция Y, мм" help="Смещение задания от выбранного начала отсчёта по вертикали.">
            <NumberField
              value={s.posY}
              min={-9999}
              max={9999}
              step={1}
              decimals={1}
              onChange={(v) => set({ posY: v })}
            />
          </Field>

          <Field label="Масштаб, %" className="col-span-2">
            <div className="flex items-center gap-3">
              <Slider
                value={s.scale}
                min={1}
                max={400}
                step={1}
                onValueChange={(v) => set({ scale: v })}
              />
              <div className="w-[92px] shrink-0">
                <NumberField
                  value={s.scale}
                  min={1}
                  max={1000}
                  step={1}
                  onChange={(v) => set({ scale: v })}
                />
              </div>
            </div>
          </Field>
          <Field label="Копии по X" help="Сколько раз повторить задание по горизонтали.">
            <NumberField
              value={s.copiesX}
              min={1}
              max={50}
              onChange={(v) => set({ copiesX: v })}
            />
          </Field>
          <Field label="Копии по Y" help="Сколько раз повторить задание по вертикали.">
            <NumberField
              value={s.copiesY}
              min={1}
              max={50}
              onChange={(v) => set({ copiesY: v })}
            />
          </Field>

          <Field label="Интервал копий X, мм" help="Расстояние между копиями по горизонтали.">
            <NumberField
              value={s.gapX}
              min={0}
              max={200}
              step={1}
              onChange={(v) => set({ gapX: v })}
            />
          </Field>
          <Field label="Интервал копий Y, мм" help="Расстояние между копиями по вертикали.">
            <NumberField
              value={s.gapY}
              min={0}
              max={200}
              step={1}
              onChange={(v) => set({ gapY: v })}
            />
          </Field>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2">
          <Switch
            label="Вписать в материал" help="Автоматически подобрать масштаб, чтобы задание поместилось в материал."
            checked={s.scaleMode === "Вписать"}
            onCheckedChange={(v) => set({ scaleMode: v ? "Вписать" : "100%" })}
          />
        </div>

        <button
          type="button"
          onClick={() => setFeedOpen((v) => !v)}
          className="mt-2.5 flex w-full items-center justify-between rounded-lg border border-border/60 px-2.5 py-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <span>Подача и тайлинг</span>
          {feedOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
        {feedOpen ? (
          <div className="mt-2.5 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <Field label="Точность, мм" help="Допуск аппроксимации кривых: меньше — точнее, но длиннее файл задания.">
                <NumberField value={s.tolerance} min={0} max={5} step={0.05} decimals={2} onChange={(v) => set({ tolerance: v })} />
              </Field>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Switch label="Резать полосами" help="Разбить длинное задание на полосы, чтобы не вести материал целиком." checked={s.tiling} onCheckedChange={(v) => set({ tiling: v })} />
              <Switch label="Подача между полосами" help="Плоттер сам подаёт материал на следующую полосу." checked={s.tileAdvance} onCheckedChange={(v) => set({ tileAdvance: v })} />
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <Field label="Высота полосы, мм" help="Высота одной полосы при резке полосами — для длинных заданий.">
                <NumberField value={s.tileH} min={10} max={10000} step={10} onChange={(v) => set({ tileH: v })} />
              </Field>
              <Field label="Перекрытие полос, мм" help="Нахлёст соседних полос, чтобы стыки не расходились.">
                <NumberField value={s.tileOverlap} min={0} max={100} step={1} onChange={(v) => set({ tileOverlap: v })} />
              </Field>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}


