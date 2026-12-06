import * as React from "react";
import { Check, Pencil, Plus, RotateCcw } from "@/components/icons";
import { Slider } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/label";
import { NumberField } from "@/components/ui/number-field";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Row } from "@/components/Layout";
import { toolByHolderAngle } from "@/lib/tools";

/**
 * Вкладка «Инструмент»: пресет, держатель, нож, условия резания и доп. параметры.
 * Всё состояние и функции пресетов приходят из App — компонент только рисует.
 */
export function InstrumentTab({
  s,
  set,
  presets,
  presetId,
  presetDirty,
  editingName,
  nameDraft,
  setNameDraft,
  startRename,
  commitRename,
  addPreset,
  deletePreset,
  savePreset,
  resetToRecommended,
  applyPreset,
  device,
  applyTool,
  holderOptions,
  tool,
  extraOpen,
  setExtraOpen,
  extraTags,
  SliderField,
}) {
  const holder = tool;
  const extraOpenState = extraOpen;
  return (
                    <div className="flex flex-col gap-3 rounded-xl bg-muted/25 p-3">    
                      <Field label="Пресет резки" help="Набор параметров инструмента: держатель, нож, скорость, сила.">    
                        {/* Имя живёт в самом селекте: справа два аддона — правка    
                            названия (карандаш/галочка) и добавление пресета. */}    
                        <div className="flex h-8 items-stretch overflow-hidden rounded-md border border-input bg-background/60 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 focus-within:ring-offset-background">    
                          {editingName ? (    
                            <input    
                              ref={presetNameRef}    
                              value={nameDraft}    
                              placeholder="Название пресета"    
                              onChange={(e) => setNameDraft(e.target.value)}    
                              onBlur={commitRename}    
                              onKeyDown={(e) => {    
                                if (e.key === "Enter") {    
                                  e.preventDefault();    
                                  commitRename();    
                                }    
                                if (e.key === "Escape") {    
                                  e.preventDefault();    
                                  setEditingName(false);    
                                }    
                              }}    
                              className="w-full min-w-0 bg-transparent px-2.5 text-sm outline-none placeholder:text-muted-foreground"    
                            />    
                          ) : (    
                            <Select    
                              className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent shadow-none"    
                              value={presetId}    
                              onValueChange={applyPreset}    
                              options={presets.map((p) => ({    
                                value: p.id,    
                                label: p.name || "Без названия",    
                              }))}    
                            />    
                          )}    
                          <button    
                            type="button"    
                            onClick={editingName ? commitRename : startRename}    
                            title={editingName ? "Сохранить название" : "Переименовать пресет"}    
                            aria-label={editingName ? "Сохранить название" : "Переименовать пресет"}    
                            className="flex w-7 shrink-0 items-center justify-center border-l border-input text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"    
                          >    
                            {editingName ? (    
                              <Check className="h-3.5 w-3.5" />    
                            ) : (    
                              <Pencil className="h-3.5 w-3.5" />    
                            )}    
                          </button>    
                          <button    
                            type="button"    
                            onClick={addPreset}    
                            title="Добавить пресет с заводскими настройками"    
                            aria-label="Добавить пресет"    
                            className="flex w-7 shrink-0 items-center justify-center border-l border-input text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"    
                          >    
                            <Plus className="h-3.5 w-3.5" />    
                          </button>    
                        </div>    
                      </Field>    
        
                      <Row>    
                        <Field label="Держатель" help="Тип держателя, установленного в плоттере.">    
                          <Select    
                            value={String(tool.holder)}    
                            onValueChange={(v) =>    
                              applyTool(toolByHolderAngle(device, Number(v), tool.bladeAngle).id)    
                            }    
                            options={holderOptions}    
                          />    
                        </Field>    
                        <Field label="Нож" help="Тип ножа: от него зависят допустимые скорость и сила.">    
                          <Select    
                            value={String(tool.bladeAngle)}    
                            onValueChange={(v) =>    
                              applyTool(toolByHolderAngle(device, tool.holder, Number(v)).id)    
                            }    
                            options={[    
                              { value: "30", label: "30°" },    
                              { value: "45", label: "45°" },    
                              { value: "60", label: "60°" },    
                              { value: "0", label: "Перо" },    
                            ]}    
                          />    
                        </Field>    
                      </Row>    
        
                      <SliderField    
                        label="Скорость, см/с"    
                        min={1}    
                        max={device.maxSpeedCms}    
                        step={1}    
                        value={s.speed}    
                        onChange={(v) => set({ speed: v })}    
                      />    
                      <SliderField    
                        label="Сила"    
                        min={1}    
                        max={38}    
                        step={1}    
                        value={s.force}    
                        onChange={(v) => set({ force: v })}    
                      />    
                      <Row cols={3}>    
                        <Field label="Ускорение" help="Разгон и торможение каретки: больше — быстрее, но грубее на углах.">    
                          <Select    
                            value={String(s.accel)}    
                            onValueChange={(v) => set({ accel: Number(v) })}    
                            options={["1", "2", "3"]}    
                          />    
                        </Field>    
                        <Field label="Смещение, мм" help="Смещение острия ножа относительно оси каретки.">    
                          <NumberField    
                            value={s.offset}    
                            min={0}    
                            max={OFFSET_MAX_MM}    
                            step={OFFSET_STEP_MM}    
                            decimals={3}    
                            onChange={(v) => set({ offset: v })}    
                          />    
                        </Field>    
                        <Field label="Проходов" help="Сколько раз прорезать контур — для плотных материалов.">    
                          <NumberField    
                            value={s.passes}    
                            min={1}    
                            max={PASSES_MAX}    
                            onChange={(v) => set({ passes: v })}    
                          />    
                        </Field>    
                      </Row>    
        
                      {/* Доп. параметры из панели Cutting Master — свёрнуты,    
                          чтобы не растягивать карточку. */}    
                      <div className="rounded-lg border border-border/60">    
                        <button    
                          type="button"    
                          onClick={() => setExtraOpen((v) => !v)}    
                          aria-expanded={extraOpen}    
                          className="flex w-full flex-col gap-1.5 px-2.5 py-2 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"    
                        >    
                          <span className="flex w-full items-center justify-between gap-2">    
                            <span>Дополнительно</span>    
                            {extraOpen ? (    
                              <ChevronDown className="h-3.5 w-3.5 shrink-0" />    
                            ) : (    
                              <ChevronRight className="h-3.5 w-3.5 shrink-0" />    
                            )}    
                          </span>    
                          {/* Теги идут отдельной строкой внутри триггера и    
                              переносятся, сколько бы пунктов ни было включено.    
                              При нейтральных значениях строки нет вовсе. */}    
                          {extraTags.length ? (    
                            <span className="flex flex-wrap items-center gap-1">    
                              {extraTags.map((tag) => (    
                                <span    
                                  key={tag}    
                                  className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] leading-none text-primary"    
                                >    
                                  {tag}    
                                </span>    
                              ))}    
                            </span>    
                          ) : null}    
                        </button>    
        
                        {/* Плавное раскрытие: grid-rows 0fr → 1fr, содержимое    
                            остаётся в DOM и подрезается по высоте. */}    
                        <div    
                          className={`grid transition-[grid-template-rows] duration-300 ease-out ${    
                            extraOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"    
                          }`}    
                        >    
                          <div className="overflow-hidden">    
                            <div className="flex flex-col gap-3 border-t border-border/60 p-2.5">    
                            <Row>    
                              <Field label="Оптимизация порядка резки" help="Сортирует контуры, чтобы сократить холостые перемещения.">    
                                <Select    
                                  value={s.sortMode}    
                                  onValueChange={(v) => set({ sortMode: v })}    
                                  options={[    
                                    { value: "none", label: "Нет" },    
                                    { value: "speed", label: "Приоритет скорости" },    
                                    { value: "media", label: "Ограничить движение материала" },    
                                  ]}    
                                />    
                              </Field>    
                              <Field label="Направление резки" help="Порядок обхода контура: по часовой стрелке или против.">    
                                <Select    
                                  value={s.direction}    
                                  onValueChange={(v) => set({ direction: v })}    
                                  options={["Оригинал", "По часовой", "Против часовой"]}    
                                />    
                              </Field>    
                            </Row>    
        
                            <div className="flex flex-col gap-2">    
                              <Switch    
                                label="Конвертировать штрихи в контуры"    
                                checked={s.convertDashes}    
                                onCheckedChange={(v) => set({ convertDashes: v })}    
                              />    
                              <Switch    
                                label="Автослияние"    
                                checked={s.autoMerge}    
                                onCheckedChange={(v) => set({ autoMerge: v })}    
                              />    
                              <Switch    
                                label="Пауза между страницами"    
                                checked={s.pagePause}    
                                onCheckedChange={(v) => set({ pagePause: v })}    
                              />    
                              <Switch    
                                label="Устранение перекрытия сегментов линии"    
                                checked={s.fixSegments}    
                                onCheckedChange={(v) => set({ fixSegments: v })}    
                              />    
                              <Switch    
                                label="Вырезать пересечения страниц"    
                                checked={s.cutPageIntersections}    
                                onCheckedChange={(v) => set({ cutPageIntersections: v })}    
                              />    
                              <Switch    
                                label="Сначала сортировать внутренние контуры"    
                                checked={s.insideFirst}    
                                onCheckedChange={(v) => set({ insideFirst: v })}    
                              />    
                              <Switch    
                                label="Резать сегменты от концов к центру"    
                                checked={s.segmentsFromEnds}    
                                onCheckedChange={(v) => set({ segmentsFromEnds: v })}    
                              />    
                            </div>    
        
                            <Field label="Перерез в начале, мм" help="Небольшой перерез в начале линии, чтобы контур сомкнулся.">    
                              <div className="flex items-center gap-2">    
                                <Slider    
                                  className="min-w-0 flex-1"    
                                  min={0}    
                                  max={OVERCUT_MAX_MM}    
                                  step={OVERCUT_STEP_MM}    
                                  value={s.overcutStart}    
                                  onValueChange={(v) => set({ overcutStart: v })}    
                                />    
                                <NumberField    
                                  className="w-[74px] shrink-0"    
                                  value={s.overcutStart}    
                                  min={0}    
                                  max={OVERCUT_MAX_MM}    
                                  step={OVERCUT_STEP_MM}    
                                  decimals={1}    
                                  onChange={(v) => set({ overcutStart: v })}    
                                />    
                              </div>    
                            </Field>    
        
                            <Field label="Перерез в конце, мм" help="Небольшой перерез в конце линии, чтобы контур сомкнулся.">    
                              <div className="flex items-center gap-2">    
                                <Slider    
                                  className="min-w-0 flex-1"    
                                  min={0}    
                                  max={OVERCUT_MAX_MM}    
                                  step={OVERCUT_STEP_MM}    
                                  value={s.overcutEnd}    
                                  onValueChange={(v) => set({ overcutEnd: v })}    
                                />    
                                <NumberField    
                                  className="w-[74px] shrink-0"    
                                  value={s.overcutEnd}    
                                  min={0}    
                                  max={OVERCUT_MAX_MM}    
                                  step={OVERCUT_STEP_MM}    
                                  decimals={1}    
                                  onChange={(v) => set({ overcutEnd: v })}    
                                />    
                              </div>    
                            </Field>    
                            </div>    
                          </div>    
                        </div>    
                      </div>    
        
                      <div className="flex items-center gap-1.5 pt-0.5">    
                        <Button    
                          size="sm"    
                          variant="ghost"    
                          onClick={resetToRecommended}    
                          title="Вернуть заводские значения для выбранного инструмента"    
                        >    
                          <RotateCcw className="h-3.5 w-3.5" />    
                          Рекомендуемые    
                        </Button>    
                        <div className="flex-1" />    
                        {presetDirty ? (    
                          <Button size="sm" variant="ghost" onClick={savePreset}>    
                            Сохранить    
                          </Button>    
                        ) : null}    
                        <Button    
                          size="sm"    
                          variant="ghost"    
                          onClick={deletePreset}    
                          disabled={presets.length <= 1}    
                        >    
                          Удалить    
                        </Button>    
                      </div>    
                    </div>
      );
    }
    