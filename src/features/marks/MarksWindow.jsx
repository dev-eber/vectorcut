import * as React from "react";
import { Minus, PenWriting, Scan, Square, X } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import { Field } from "@/components/ui/label";
import { Resizable } from "@/components/ui/resizable";
import { Select } from "@/components/ui/select";
import { Slider, Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { buildMarks } from "@/lib/marks";
import { parseHpgl, PT_PER_MM } from "@/lib/cutting";

// Параметры команды «Метки совмещения…» плагина ru.vectorcut.
const MARK_PARAMS = [
  { tab: "marks", key: "selectionOnly", label: "Только выделенное", type: "bool", default: false, help: "Строить метки вокруг выделенных объектов, а не вокруг монтажной области." },
  {
    tab: "marks",
    key: "markColor",
    widthClass: "w-[40px]",
    rowWith: "types",
    compact: true,
    label: "Цвет",
    type: "color",
    help: "Цвет меток. Не должен совпадать с цветом маски — иначе маска перекроет метки.",
    default: "#000000",
  },
  {
    tab: "marks",
    key: "typeArms",
    rowWith: "types",
    compact: true,
    label: "Тип",
    type: "choice",
    help: "Форма уголковых меток: тип 1 — равноплечий угол, тип 2 — со смещённой перекладиной.",
    default: "тип 1",
    options: ["тип 1", "тип 2"],
  },
  {
    tab: "marks",
    key: "typePoints",
    rowWith: "types",
    label: "Кол-во пунктов",
    type: "choice",
    help: "Сколько меток ставить и как: по углам (2–4) или по площади сегмента.",
    default: "4 пункта",
    options: ["4 пункта", "3 пункта", "2 пункта", "Площадь сегмента", "Площадь сегмента XY"],
  },
  {
    tab: "marks",
    key: "directionX",
    hidden: true,
    label: "Направление X",
    type: "choice",
    default: "Вертикальный",
    options: ["Вертикальный", "Горизонтальный"],
    showWhen: (current) => current.typePoints === "Площадь сегмента",
  },
  { tab: "marks", key: "size", label: "Размер", type: "number",
    help: "Длина плеча метки от угла до конца линии.", min: 4, max: 20, step: 0.5, decimals: 1, unit: "мм", default: 5 },
  { tab: "marks", key: "margin", label: "Отступ", type: "number",
    help: "Отступ метки от края документа. Меньше 5 мм не ставится — нож не достанет.", min: 0, max: 100, step: 0.5, decimals: 1, unit: "мм", default: 10 },
  { tab: "marks", key: "line", label: "Линия", type: "number",
    help: "Толщина линии метки в готовом задании.", min: 0.3, max: 1, step: 0.05, decimals: 2, unit: "мм", default: 0.5 },
  {
    tab: "marks",
    key: "stepX",
    label: "Шаг",
    type: "number",
    min: 10,
    max: 2000,
    step: 10,
    unit: "мм",
    default: 100,
    help: "Метки через этот шаг вдоль направления.",
    showWhen: (current) => String(current.typePoints || "").startsWith("Площадь сегмента"),
  },




 { tab: "marks", key: "maskEnabled", label: "Маска печати вокруг меток", type: "bool",
    help: "Белая маска вокруг метки: перекрывает печать под меткой, чтобы нож читал контраст.", default: false, hidden: true },
  { tab: "marks", key: "maskColor", label: "Цвет маски", type: "color",
    help: "Цвет маски. Должен отличаться от цвета меток.", default: "#000000", hidden: true },
  { tab: "marks", key: "maskWidth", label: "Ширина маски", type: "number",
    help: "Ширина маски вокруг метки, максимум 5 мм.", min: 0.5, max: 5, step: 0.5, decimals: 1, unit: "мм", default: 3, hidden: true },

];

const COLOR_PRESETS = ["#000000", "#1a1a1a", "#333333", "#4d4d4d", "#666666", "#808080", "#999999", "#b3b3b3", "#cccccc", "#e6e6e6", "#ffffff", "#ff0000", "#ff4d4d", "#ff8000", "#ffcc00", "#ffff00", "#ccff00", "#66ff00", "#00ff00", "#00ff99", "#00ffff", "#00ccff", "#0066ff", "#0000ff", "#6600ff", "#cc00ff", "#ff00ff", "#ff0066", "#8b4513", "#a0522d", "#c0c0c0", "#2f4f4f"];

const MARK_DEFAULTS = Object.fromEntries(MARK_PARAMS.map((param) => [param.key, param.default]));
const TABS = [
  ["marks", "Метки"],
  ["trim", "Срез"],
];

const clampNum = (value, min, max, decimals = 0) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  const clamped = Math.min(max, Math.max(min, n));
  return decimals > 0 ? Number(clamped.toFixed(decimals)) : Math.round(clamped);
};

const pathBox = (line) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of line) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
};

/** Рамка выделения: габарит выгрузки ищем среди контуров документа. */
function selectionRect(paths, text) {
  if (!text || !paths.length) return null;
  const parsed = parseHpgl(text);
  const boxes = [];
  for (const pen of parsed.order) {
    for (const path of parsed.pens[pen] || []) {
      if (path.length > 1) boxes.push(pathBox(path.map(([x, y]) => [x * PT_PER_MM, y * PT_PER_MM])));
    }
  }
  if (!boxes.length) return null;
  const wx0 = Math.min(...boxes.map((b) => b[0]));
  const wy0 = Math.min(...boxes.map((b) => b[1]));
  const wx1 = Math.max(...boxes.map((b) => b[2]));
  const wy1 = Math.max(...boxes.map((b) => b[3]));
  const ww = wx1 - wx0;
  const wh = wy1 - wy0;
  const matched = paths
    .map((line) => pathBox(line))
    .filter((b) => Math.abs(b[2] - b[0] - ww) < 2 && Math.abs(b[3] - b[1] - wh) < 2);
  if (!matched.length) return null;
  return [
    Math.min(...matched.map((b) => b[0])),
    Math.min(...matched.map((b) => b[1])),
    Math.max(...matched.map((b) => b[2])),
    Math.max(...matched.map((b) => b[3])),
  ];
}
/** Выделение приходит HP-GL с пересчитанным началом — ищем контуры по габаритам. */
function matchSelection(paths, text) {
  if (!text) return [];
  const parsed = parseHpgl(text);
  const wanted = [];
  for (const pen of parsed.order) {
    for (const path of parsed.pens[pen] || []) {
      if (path.length > 1) wanted.push(path.map(([x, y]) => [x * PT_PER_MM, y * PT_PER_MM]));
    }
  }
  const used = new Set();
  const picked = [];
  for (const want of wanted) {
    const [wx0, wy0, wx1, wy1] = pathBox(want);
    const ww = wx1 - wx0;
    const wh = wy1 - wy0;
    let best = -1;
    let bestDelta = Infinity;
    paths.forEach((line, index) => {
      if (used.has(index)) return;
      const [x0, y0, x1, y1] = pathBox(line);
      const delta = Math.abs(x1 - x0 - ww) + Math.abs(y1 - y0 - wh);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = index;
      }
    });
    if (best >= 0 && bestDelta < 4) {
      used.add(best);
      picked.push(paths[best]);
    }
  }
  return picked;
}
/** Иконка типа метки: серый уголок — край листа, чёрный — сама скобка. */
function TypeGlyph({ type }) {
  const d = type === "тип 2" ? "M10,6 L6,6 L6,10" : "M2,6 L6,6 L6,2";
  return (
    <svg viewBox="0 0 14 14" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path d="M0,0 L0,14 M0,0 L14,0" stroke="#64748b" strokeWidth="0.9" fill="none" opacity="0.7" />
      <path d={d} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="square" />
    </svg>
  );
}
/** Иконка направления: стрелки вдоль вертикали или горизонтали. */
function DirectionGlyph({ vertical }) {
  const arrow = vertical
    ? "M4.5,4.5 L7,2 L9.5,4.5 M4.5,9.5 L7,12 L9.5,9.5 M7,2 L7,12"
    : "M4.5,4.5 L2,7 L4.5,9.5 M9.5,4.5 L12,7 L9.5,9.5 M2,7 L12,7";
  return (
    <svg viewBox="0 0 14 14" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path d={arrow} stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export default function MarksWindow() {
  const [tab, setTab] = React.useState("marks");
  const [env, setEnv] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [colorOpen, setColorOpen] = React.useState(null);
  const paletteRef = React.useRef(null);

  // Клик мимо палитры — закрываем её.
  React.useEffect(() => {
    if (!colorOpen) return undefined;
    const onDown = (event) => {
      if (paletteRef.current && !paletteRef.current.contains(event.target)) setColorOpen(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [colorOpen]);
  const [status, setStatus] = React.useState("");
  const [rect, setRect] = React.useState(null);
  // Геометрия задания для предпросмотра: весь документ и выделение (в пунктах).
  const [jobAll, setJobAll] = React.useState([]);
  const [selRect, setSelRect] = React.useState(null);
  const [hasSelection, setHasSelection] = React.useState(false);
  const [settings, setSettings] = React.useState(() => {
    let loaded = { ...MARK_DEFAULTS };
    try {
      const raw = localStorage.getItem("vectorcut.marks");
      if (raw) loaded = { ...loaded, ...JSON.parse(raw) };
    } catch {}
    // Числовые значения приводим к их диапазонам (настройки могли остаться старыми).
    for (const param of MARK_PARAMS) {
      if (param.type !== "number") continue;
      const current = Number(loaded[param.key]);
      if (Number.isFinite(current)) {
        loaded[param.key] = clampNum(current, param.min, param.max, param.decimals ?? 0);
      }
    }
    // Цвет мог остаться пустым — приводим к нормальному HEX.
    if (!/^#[0-9a-fA-F]{6}$/.test(String(loaded.markColor || ""))) {
      loaded.markColor = MARK_DEFAULTS.markColor || "#000000";
    }
    // Старое значение «4 пункта, тип 2» разбираем на два селекта.
    const legacy = String(loaded.type || "");
    if (!loaded.typePoints && legacy) {
      loaded.typePoints = legacy.startsWith("Площадь") ? "Площадь сегмента" : (legacy.split(",")[0] || "4 пункта").trim();
    }
    if (!loaded.typeArms && legacy) {
      loaded.typeArms = /тип 2/.test(legacy) ? "тип 2" : "тип 1";
    }
    return loaded;
  });

  React.useEffect(() => {
    try {
      localStorage.setItem("vectorcut.marks", JSON.stringify(settings));
    } catch {}
  }, [settings]);

  React.useEffect(() => {
    window.vectorcut
      ?.env?.()
      .then((info) => setEnv(info?.env || null))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    let alive = true;
    window.vectorcut
      ?.marksContext?.()
      .then((context) => {
        if (!alive) return;
        if (context?.ok) setRect(context.rect);
        else setStatus(context?.message || "VectorCraft не ответил");
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Задание — контуры документа; выделение находим по выгрузке (она пересчитывает
  // координаты, поэтому сопоставляем по габаритам и берём настоящие координаты).
  const loadJobs = React.useCallback(async () => {
    const api = window.vectorcut;
    if (!api?.marksPreview) return;
    const [reply, selInfo] = await Promise.all([
      api.marksPreview().catch(() => null),
      api.selectionInfo?.().catch(() => null) ?? null,
    ]);
    const paths = reply?.ok && Array.isArray(reply.paths) ? reply.paths : [];
    setJobAll(paths);
    // Рамку выделения отдаёт плагин — координаты точные, объекты не меняются.
    const nextSel = selInfo?.ok && Array.isArray(selInfo.rect) ? selInfo.rect : null;
    setSelRect(nextSel);
    setHasSelection(Boolean(nextSel));
  }, []);

  React.useEffect(() => {
    loadJobs();
  }, [loadJobs]);
  // Вернулись из VectorCraft — перечитываем и задание, и выделение.
  React.useEffect(() => {
    const onFocus = () => loadJobs();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadJobs]);

  // Отступ сам не опускается ниже минимума: 5 мм по документу, 0 по выделению.
  React.useEffect(() => {
    const minMargin = settings.selectionOnly ? 0 : 5;
    if (Number(settings.margin) < minMargin) {
      setSettings((prev) => ({ ...prev, margin: minMargin }));
    }
  }, [settings.selectionOnly, settings.margin]);

  // Выделение пропало — снимаем «Только выделенное».
  React.useEffect(() => {
    if (!hasSelection && settings.selectionOnly) {
      setSettings((prev) => ({ ...prev, selectionOnly: false }));
    }
  }, [hasSelection, settings.selectionOnly]);

  const showSelection = Boolean(settings.selectionOnly) && Boolean(selRect);
  // Вокруг выделения метки стоят СНАРУЖИ объекта: рамку расширяем на два отступа,
  // чтобы после внутреннего сдвига вершина встала на «Отступ» наружу от объекта.
  const marginPt = (Number(settings.margin) || 0) * 2.834645669;
  // Вокруг выделения «Отступ» считается от внутренней границы метки: ближний
  // к объекту край метки должен встать ровно на отступ.
  const sizePt = (Number(settings.size) || 0) * 2.834645669;
  // У типа 2 плечи смотрят на объект, поэтому ближний край — конец плеча,
  // и рамку расширяем меньше: иначе нулевой отступ не нулевой.
  const armsOut = String(settings.typeArms || "тип 1") === "тип 1";
  const expandPt = 2 * marginPt + (armsOut ? sizePt : -sizePt);
  const baseRect =
    showSelection && selRect
      ? [selRect[0] - expandPt, selRect[1] - expandPt, selRect[2] + expandPt, selRect[3] + expandPt]
      : rect;
  // Толщина меток в единицах документа: предпросмотр показывает её как в файле.
  const markWidth = Math.max(0.5, (Number(settings.line) || 0.5) * 2.834645669);

  // В предпросмотре задания при «Только выделенном» — лишь контуры выделения.
  const job = React.useMemo(() => {
    if (!showSelection || !selRect) return jobAll;
    return jobAll.filter((line) => {
      const [x0, y0, x1, y1] = pathBox(line);
      return x0 >= selRect[0] - 0.5 && y0 >= selRect[1] - 0.5 && x1 <= selRect[2] + 0.5 && y1 <= selRect[3] + 0.5;
    });
  }, [showSelection, selRect, jobAll]);

  // Два селекта (кол-во пунктов и тип) склеиваем в строку стиля для расчёта.
  const buildSettings = React.useMemo(
    () => ({ ...settings, type: `${settings.typePoints || "4 пункта"}, ${settings.typeArms || "тип 1"}` }),
    [settings],
  );

  // Метки строятся по выделению, а границами остаётся документ.
  const preview = React.useMemo(() => {
    if (!baseRect) return null;
    const built = buildMarks(baseRect, buildSettings);
    return built && rect ? { ...built, bounds: rect } : built;
  }, [baseRect, rect, buildSettings]);

  // Метки внутри документа и не ближе 5 мм к границе — иначе построение блокируется.
  const colorIssue =
    settings.maskEnabled &&
    String(settings.maskColor || "").toLowerCase() === String(settings.markColor || "").toLowerCase()
      ? "Цвет маски должен отличаться от цвета меток."
      : null;

  const boundsIssue = React.useMemo(() => {
    if (!preview?.bounds) return null;
    const [dx0, dy0, dx1, dy1] = preview.bounds;
    const minGap = 5 * 2.834645669;
    let outside = false;
    let tooClose = false;
    for (const [x, y] of preview.marks.flat()) {
      if (x < dx0 - 0.01 || x > dx1 + 0.01 || y < dy0 - 0.01 || y > dy1 + 0.01) {
        outside = true;
        continue;
      }
      if (Math.min(x - dx0, dx1 - x, y - dy0, dy1 - y) < minGap - 0.01) tooClose = true;
    }
    if (outside) return "Метки выходят за границы документа — уменьшите «Размер» или увеличьте «Отступ».";
    if (tooClose) return "Метка ближе 5 мм к границе документа — увеличьте «Отступ» или уменьшите «Размер».";
    return null;
  }, [preview]);

  const view = React.useMemo(() => {
    if (!preview) return null;
    const xs = [preview.frame[0], preview.frame[2]];
    const ys = [preview.frame[1], preview.frame[3]];
    const add = (shape) => (shape.points || shape).forEach(([x, y]) => { xs.push(x); ys.push(y); });
    preview.marks.forEach(add);
    preview.trims.forEach(add);
    preview.masks.forEach(add);
    job.forEach(add);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const pad = Math.max((x1 - x0) * 0.05, (y1 - y0) * 0.05, 10);
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  }, [preview, job]);

  // Пикер цвета: квадратик + палитра с пресетами и HEX. Закрывается кликом мимо.
  function colorPicker(key, label) {
    const current = String(settings[key] || "#000000");
    const open = colorOpen === key;
    const setColor = (next) => setSettings((prev) => ({ ...prev, [key]: next }));
    return (
      <div ref={paletteRef} className="relative flex w-full shrink-0 flex-col gap-1 overflow-hidden">
        <span className="truncate text-[11px] leading-none text-muted-foreground">{label}</span>
        <button
          type="button"
          onClick={() => setColorOpen(open ? null : key)}
          title={label}
          className="flex h-8 w-8 items-center justify-center rounded-md border border-input"
        >
          <span className="h-4 w-4 rounded-sm border border-border/70" style={{ background: current }} />
        </button>
        {open ? (
          <div className="absolute left-0 top-9 z-30 w-64 rounded-lg border border-border/60 bg-popover p-2.5 shadow-lg">
            <div className="grid grid-cols-8 gap-1.5">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  title={preset}
                  className="h-6 w-full rounded border border-border/60"
                  style={{ background: preset }}
                />
              ))}
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground">HEX</span>
              <Input value={current} onChange={(event) => setColor(event.target.value)} className="h-7 flex-1" />
            </div>
          </div>
        ) : null}
      </div>
    );
  }
  function field(param) {
    const value = settings[param.key];
    const setValue = (next) => setSettings((prev) => ({ ...prev, [param.key]: next }));
    if (param.type === "bool") {
      // «Только выделенное» доступно, лишь когда в VectorCraft что-то выбрано.
      const offline = param.key === "selectionOnly" && !hasSelection;
      return (
        <div key={param.key} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs">{param.label}</div>
            {param.help ? (
              <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{param.help}</div>
            ) : null}
            {offline ? (
              <div className="mt-0.5 text-[11px] text-muted-foreground/80">В VectorCraft ничего не выделено</div>
            ) : null}
          </div>
          <Switch checked={Boolean(value) && !offline} disabled={offline} onCheckedChange={setValue} />
        </div>
      );
    }
    if (param.key === "directionX") {
      // Направление: подпись над кнопкой, кнопка фиксированной ширины.
      const vertical = String(value || "Вертикальный").startsWith("В");
      return (
        <Field key={param.key} label={vertical ? "Направление Y" : "Направление X"} help={param.help}>
          <button
            type="button"
            onClick={() => setValue(vertical ? "Горизонтальный" : "Вертикальный")}
            title={
              vertical
                ? "Направление X: вертикальный — нажмите, чтобы переключить на горизонтальный"
                : "Направление X: горизонтальный — нажмите, чтобы переключить на вертикальный"
            }
            className="flex h-8 w-[76px] shrink-0 items-center justify-center gap-1.5 rounded-md border border-input text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <DirectionGlyph vertical={vertical} />
            <span className="text-[11px] font-medium">{vertical ? "Y" : "X"}</span>
          </button>
        </Field>
      );
    }
    if (param.key === "typeArms") {
      // Вместо списка — две наглядные кнопки: как смотрят плечи метки.
      // Номер выбранного типа показывает лейбл, в кнопках только иконки.
      const current = String(value) === "тип 2" ? 2 : 1;
      return (
        <Field key={param.key} label={`Тип ${current}`} help={param.help}>
          <div className="flex gap-2">
            {param.options.map((option) => {
              const active = String(value) === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setValue(option)}
                  title={option === "тип 1" ? "Плечи к краю листа" : "Плечи внутрь, к середине"}
                  className={[
                    "flex h-8 w-8 shrink-0 items-center justify-center gap-1 rounded-md border text-xs transition-colors",
                    active
                      ? "border-primary bg-primary/15 text-foreground"
                      : "border-input text-muted-foreground hover:bg-accent hover:text-foreground",
                  ].join(" ")}
                >
                  <TypeGlyph type={option} />
                </button>
              );
            })}
          </div>
        </Field>
      );
    }
    if (param.key === "typePoints") {
      // «Кол-во пунктов» и переключатель направления — один блок: селект + иконка.
      const showDirection = String(settings.typePoints || "").startsWith("Площадь сегмента");
      const vertical = String(settings.directionX || "Вертикальный").startsWith("В");
      return (
        <div key={param.key} className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate text-[11px] leading-none text-muted-foreground">
              {param.label}
            </span>
            {showDirection ? (
              <span className="w-8 shrink-0 text-center text-[11px] leading-none text-muted-foreground">
                {vertical ? "Y" : "X"}
              </span>
            ) : null}
          </div>
          <div className="flex items-stretch">
            <Select
              value={String(value)}
              onValueChange={setValue}
              options={param.options}
              className={showDirection ? "rounded-r-none" : undefined}
            />
            {showDirection ? (
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    directionX: vertical ? "Горизонтальный" : "Вертикальный",
                  }))
                }
                title="Направление меток"
                aria-label="Направление меток"
                className="-ml-px flex h-8 w-8 shrink-0 items-center justify-center rounded-r-md border border-input text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <DirectionGlyph vertical={vertical} />
              </button>
            ) : null}
          </div>
        </div>
      );
    }    if (param.type === "choice") {
      return (
        <Field key={param.key} label={param.label} help={param.help}>
          <Select value={String(value)} onValueChange={setValue} options={param.options} />
        </Field>
      );
    }
    if (param.type === "color") {
      return <span key={param.key}>{colorPicker(param.key, param.label)}</span>;
    }
    if (param.type === "string") {
      return (
        <Field key={param.key} label={param.label} help={param.help}>
          <Input value={String(value || "")} onChange={(event) => setValue(event.target.value)} />
        </Field>
      );
    }
    // Числа — ползунком со значением в точке, как в главном окне.
    const min = param.key === "margin" ? (settings.selectionOnly ? 0 : 5) : param.min ?? 0;
    let max = param.max ?? 100;
    // Шаг не больше половины расстояния между угловыми метками.
    if (param.key === "stepX" && preview?.spanLength) {
      const halfMm = preview.spanLength / 2 / 2.834645669;
      if (halfMm > min) max = Math.min(max, Math.floor(halfMm));
    }
    const step = param.step ?? 1;
    const decimals = param.decimals ?? 0;
    const shown = Math.min(max, Math.max(min, Number(value) || min));
    const apply = (next) => setValue(clampNum(next, min, max, decimals));
    return (
      <Field key={param.key} label={param.unit ? `${param.label}, ${param.unit}` : param.label} help={param.help}>
        <div className="flex items-center gap-2">
          <Slider
            className="min-w-0 flex-1"
            min={min}
            max={max}
            step={step}
            value={shown}
            onValueChange={apply}
          />
          <NumberField
            className="w-[86px] shrink-0"
            value={shown}
            min={min}
            max={max}
            step={step}
            decimals={decimals}
            onChange={apply}
          />
        </div>
        {param.key === "stepX" && preview?.stepActual ? (
          <div className="text-[11px] text-muted-foreground">
            Фактический шаг: {(preview.stepActual / 2.834645669).toFixed(1)} мм
          </div>
        ) : null}
      </Field>
    );
  }

  async function apply() {
    if (!preview) {
      setStatus("Не построены: нет документа");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      // Рисует приложение: команда плагина возвращала выделение и хост затирал
      // им же объекты (у них пропадал `live`).
      const result = await window.vectorcut?.drawMarks?.({
        shapes: preview.marks,
        masks: preview.masks,
        markColor: settings.markColor,
        maskColor: settings.maskColor || "#000000",
        line: Number(settings.line) || 0,
      });
      if (result?.ok) setStatus(result.message || "Метки построены.");
      else setStatus("Не построены: " + (result?.message || "VectorCraft не ответил"));
    } catch (e) {
      setStatus("Не построены: " + String(e.message || e));
    } finally {
      setBusy(false);
    }
  }

  const previewPanel = (
    <div className="flex min-h-0 flex-1 flex-col p-3">
      <div className="flex min-h-0 flex-1 items-center justify-center relative overflow-hidden rounded-xl bg-white">
        {preview && view ? (
          <svg
            viewBox={`${view[0]} ${view[1]} ${view[2] - view[0]} ${view[3] - view[1]}`}
            className="absolute inset-0 h-full w-full"
            preserveAspectRatio="xMidYMid meet"
          >
            {rect ? (
              <rect
                x={rect[0]}
                y={rect[1]}
                width={rect[2] - rect[0]}
                height={rect[3] - rect[1]}
                fill="#ffffff"
                stroke="#94a3b8"
                strokeWidth={(rect[2] - rect[0]) / 400}
                strokeDasharray={`${(rect[2] - rect[0]) / 90} ${(rect[2] - rect[0]) / 130}`}
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
            {job.map((line, index) => {
              // Оригинал объекта: заливка и обводка из документа.
              const points = (line.points || line).map(([x, y]) => `${x},${y}`).join(" ");
              const stroke = line.stroke || "#64748b";
              const width = line.strokeWidth || 0.8;
              // Открытый контур не замыкаем: иначе появляется лишняя линия.
              if (line.closed === false) {
                return (
                  <polyline
                    key={`job-${index}`}
                    points={points}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={width}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              }
              return (
                <polygon
                  key={`job-${index}`}
                  points={points}
                  fill={line.fill || "none"}
                  fillRule="evenodd"
                  stroke={stroke}
                  strokeWidth={width}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {preview.masks.map((shape, index) => (
              <polygon
                key={`mask-${index}`}
                points={shape.map(([x, y]) => `${x},${y}`).join(" ")}
                fill={settings.maskColor || settings.markColor || "#000000"}
              />
            ))}
            {preview.marks.map((shape, index) => (
              <polyline
                key={`mark-${index}`}
                points={shape.map(([x, y]) => `${x},${y}`).join(" ")}
                fill="none"
                stroke={boundsIssue ? "#ef4444" : settings.markColor}
                strokeWidth={markWidth}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {preview.trims.map((line, index) => (
              <line
                key={`trim-${index}`}
                x1={line[0][0]}
                y1={line[0][1]}
                x2={line[1][0]}
                y2={line[1][1]}
                stroke={settings.markColor}
                strokeWidth={markWidth}
                strokeLinecap="round"
              />
            ))}
          </svg>
        ) : (
          <div className="px-4 text-center text-[11px] leading-relaxed text-muted-foreground">
            Предпросмотр появится, когда в VectorCraft открыт документ.
          </div>
        )}
      </div>
      {colorIssue || boundsIssue ? (
        <div className="mt-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] leading-snug text-destructive">
          {colorIssue || boundsIssue}
        </div>
      ) : null}
    </div>
  );

    // Секция-переключатель с плавным раскрытием.
  function SwitchSection({ title, description, checked, onChange, children }) {
    return (
      <div className="rounded-xl bg-muted/20 p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs">{title}</div>
            {description ? (
              <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{description}</div>
            ) : null}
          </div>
          <Switch checked={checked} onCheckedChange={onChange} />
        </div>
        <div
          className={[
            "grid transition-all duration-300 ease-out",
            checked ? "mt-2 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          ].join(" ")}
        >
          <div className="overflow-hidden">
            <div className="flex flex-col gap-3 border-t border-border/40 pt-2">{children}</div>
          </div>
        </div>
      </div>
    );
  }

  const rowsToCards = (list, buildRows) => {
    const selectionParams = list.filter((param) => param.key === "selectionOnly");
    const restParams = list.filter((param) => param.key !== "selectionOnly");
    const pick = (keys) =>
      keys
        .map((key) => MARK_PARAMS.find((param) => param.key === key))
        .filter(Boolean);
    return (
      <>
        <div className="rounded-xl bg-muted/20 p-2.5">{buildRows(selectionParams)}</div>

        <div className="rounded-xl bg-muted/20 p-3">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/70">
            Размер
          </div>
          <div className="flex flex-col gap-3">{buildRows(restParams)}</div>
        </div>

        <SwitchSection
          title="Маска печати вокруг меток"
          description="Залитая плашка под каждой меткой для датчика"
          checked={Boolean(settings.maskEnabled)}
          onChange={(next) => setSettings((prev) => ({ ...prev, maskEnabled: next }))}
        >
          {buildRows(pick(["maskWidth"]))}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Цвет маски</span>
            {colorPicker("maskColor", "Цвет маски")}
          </div>
          {String(settings.maskColor || "").toLowerCase() === String(settings.markColor || "").toLowerCase() ? (
            <div className="text-[11px] leading-snug text-destructive">
              Цвет маски должен отличаться от цвета меток
            </div>
          ) : null}
        </SwitchSection>

      </>
    );
  };
const settingsPanel = (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-2 pb-28">
        <div className="flex flex-col gap-2 pt-2">
          {(() => {
            const value = "marks";
            const list = MARK_PARAMS.filter(
              (param) => param.tab === value && !param.hidden && (!param.showWhen || param.showWhen(settings)),
            );
            const buildRows = (params) => {
              const rows = [];
              let group = [];
              const flush = () => {
                if (group.length) {
                  rows.push(group);
                  group = [];
                }
              };
              for (const param of params) {
                if (param.rowWith) {
                  if (group.length && group[0].rowWith !== param.rowWith) flush();
                  group.push(param);
                } else {
                  flush();
                  rows.push([param]);
                }
              }
              flush();
              return rows.map((row) =>
                row.length === 1 && !row[0].rowWith ? (
                  field(row[0])
                ) : (
                  <div key={row.map((param) => param.key).join("-")} className="flex items-end gap-2">
                    {row.map((param) => (
                      <div
                        key={param.key}
                        className={param.compact ? `shrink-0 ${param.widthClass || ""}` : "min-w-0 flex-1"}
                      >
                        {field(param)}
                      </div>
                    ))}
                  </div>
                ),
              );
            };
            return rowsToCards(list, buildRows);
          })()}
        </div>
      </div>

      {/* Нижняя карточка лежит поверх контента: он уходит под неё. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-2 pb-2">
        <div className="pointer-events-auto rounded-xl border border-border/60 bg-background p-1.5 shadow-[0_-8px_24px_-16px_rgba(0,0,0,0.95)]">
          <Button size="xl" className="w-full" onClick={apply} disabled={busy || Boolean(boundsIssue || colorIssue)}>
            <Scan className="h-4 w-4" />
            {busy ? "Строю…" : "Построить"}
          </Button>
          {status ? (
            <div className="mt-2 text-[11px] leading-snug text-muted-foreground">{status}</div>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      <header className="drag-region flex h-14 shrink-0 items-center justify-between px-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <PenWriting className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-sm font-semibold leading-tight">
              VectorCut
              {env === "dev" ? <Badge variant="destructive">dev</Badge> : null}
            </div>
            <div className="text-[11px] leading-tight text-muted-foreground">
              Построение меток совмещения
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2" style={{ WebkitAppRegion: "no-drag" }}>
          <div className="ml-1 flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => window.vectorcut?.win?.minimize()}
              className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Свернуть"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => window.vectorcut?.win?.maximize()}
              className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Развернуть"
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => window.vectorcut?.win?.close()}
              className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-destructive/80 hover:text-destructive-foreground"
              title="Закрыть"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Слева предпросмотр во всю высоту, справа фиксированная узкая панель */}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{previewPanel}</div>
        <div className="flex min-h-0 w-[400px] shrink-0 flex-col">
          {settingsPanel}
        </div>
      </div>
    </div>
  );
}
