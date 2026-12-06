import * as React from "react";
import { Preview } from "@/features/preview/Preview";
import { MaterialPanel } from "@/features/job/MaterialPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Resizable } from "@/components/ui/resizable";
import { Input } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import { Field } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider, Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { anchorAxes, prepare } from "@/lib/cutting";
import { Hint } from "@/components/ui/hint";
import { Panel, Row, Section } from "@/components/Layout";
import { ConditionsDialog } from "@/features/conditions/ConditionsDialog";
import { AppHeader } from "@/app/AppHeader";
import { ShortcutInput } from "@/components/ShortcutInput";
import { shortcutFromEvent } from "@/lib/shortcuts";
import { ShortcutsDialog } from "@/features/shortcuts/ShortcutsDialog";
import { SettingsDialog } from "@/features/settings/SettingsDialog";
import { useJog } from "@/features/jog/useJog";
import { JogDialog } from "@/features/jog/JogDialog";
import { JobActions } from "@/features/job/JobActions";
import { InstrumentTab } from "@/features/instrument/InstrumentTab";
import { useI18n } from "@/i18n";
import { buildMarks, marksBounds } from "@/lib/marks";
import { DEVICES, deviceById, toolById, toolByHolderAngle, toolDefaults, HOLDER_KINDS, OFFSET_MAX_MM, OFFSET_STEP_MM, PASSES_MAX, OVERCUT_MAX_MM, OVERCUT_STEP_MM, DEFAULT_PRESETS } from "@/lib/tools";
import {
  Check,
  CheckCircle2,
  Crosshair,
  ChevronDown,
  ChevronRight,
  CircleSlash,
  Copy,
  Grid3x3,
  Hand,
  File,
  Keyboard,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  PenWriting,
  Move,
  Settings2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Scan,
  Scissors,
  Minus,
  Settings,
  Square,
  Pen,
  X,
} from "@/components/icons";

const DEFAULTS = {
  device: "CE6000-60",
  protocol: "hpgl",
  stepMm: 0.01,
  speed: 20,
  force: 10,
  accel: 2,
  offset: 0.3,
  passes: 1,
  mediaWidth: 603,
  mediaLength: 5000,
  scaleMode: "100%",
  scale: 100,
  rotate: 0,
  mirror: false,
  mirrorV: false,
  origin: "Нижний правый",
  posX: 0,
  posY: 0,
  copiesX: 1,
  copiesY: 1,
  gapX: 5,
  gapY: 5,
  overcutStart: 0,
  overcutEnd: 0,
  weedBorder: false,
  weedMargin: 5,
  weedLinesH: false,
  weedLinesV: false,
  weedSepsH: false,
  weedSepsV: false,
  advanceBefore: 0,
  advanceAfter: 0,
  tolerance: 0.1,
  sortMode: "none",
  insideFirst: false,
  tiling: false,
  tileH: 900,
  tileOverlap: 0,
  tileAdvance: true,
  direction: "Оригинал",
  // Доп. параметры из панели Cutting Master («Сортировать / Параметр»),
  // пока только хранятся в пресете — движок их ещё не учитывает.
  convertDashes: false,
  autoMerge: false,
  pagePause: false,
  fixSegments: false,
  cutPageIntersections: false,
  segmentsFromEnds: false,
  useColorConditions: true,
  penConds: [],
  regEnabled: false,
  regOffsetX: 0,
  regOffsetY: 0,
  regPattern: "1",
  regSize: 5,
  regMargin: 10,
  regLine: 0.5,
  regPoints: 4,
};

/** Ключи, которые хранятся в пресете: условия реза + доп. параметры. */
const PRESET_KEYS = [
  "speed",
  "force",
  "accel",
  "offset",
  "passes",
  "sortMode",
  "insideFirst",
  "overcutStart",
  "overcutEnd",
  "tileOverlap",
  "direction",
  "convertDashes",
  "autoMerge",
  "pagePause",
  "fixSegments",
  "cutPageIntersections",
  "segmentsFromEnds",
];

const TOOL_KEYS = ["speed", "force", "accel", "offset", "passes"];
const EXTRA_KEYS = PRESET_KEYS.filter((key) => !TOOL_KEYS.includes(key));

/** Нейтральные значения доп. параметров — «ничего не включено». */
function extraDefaults() {
  const out = {};
  for (const key of EXTRA_KEYS) out[key] = DEFAULTS[key];
  return out;
}

/** Снимок настроек пресета из общего состояния. */
function presetSettingsFrom(state) {
  const out = {};
  for (const key of PRESET_KEYS) out[key] = state[key];
  return out;
}

/** Старые пресеты в localStorage не знают новых полей — добиваем значениями. */
function withPresetDefaults(preset) {
  const raw = preset.settings || {};
  const settings = { ...presetSettingsFrom(DEFAULTS), ...raw };
  // Направление когда-то называлось «Как в макете» — переносим на новое имя.
  if (settings.direction === "Как в макете") settings.direction = "Оригинал";
  // Оптимизация порядка была флагом sortPaths — стала тремя режимами.
  if (!("sortMode" in raw) && "sortPaths" in raw) {
    settings.sortMode = raw.sortPaths ? "speed" : "none";
  }
  delete settings.sortPaths;
  return { ...preset, settings };
}

/**
 * Разовая миграция: пресеты, где доп. параметры так и остались прежними
 * умолчаниями (оптимизация «speed», внутренние первыми, плитки 5 мм),
 * переводим в нейтраль — «по умолчанию ничего не включено». Пресеты, где
 * что-то меняли, не трогаем.
 */
function neutralizeLegacyExtras(preset) {
  const st = preset.settings || {};
  const untouched =
    st.sortMode === "speed" &&
    st.insideFirst === true &&
    Number(st.tileOverlap) === 5 &&
    st.direction === "Оригинал" &&
    !Number(st.overcutStart) &&
    !Number(st.overcutEnd) &&
    !st.convertDashes &&
    !st.autoMerge &&
    !st.pagePause &&
    !st.fixSegments &&
    !st.cutPageIntersections &&
    !st.segmentsFromEnds;
  if (!untouched) return preset;
  return { ...preset, settings: { ...st, sortMode: "none", insideFirst: false, tileOverlap: 0 } };
}

const COND_DEFAULTS = {
  mediaName: "Плёнка",  tool: "CB09U",
  bladeOffset: 0.9,
  bladeOffsetOther: 0,
  punchingWidth: 0,
  speed: 20,
  force: 14,
  forceY: 14,
  acceleration: 2,
  toolHolder: "0.9 мм",
  edgeForce: 0,
  tangential: "Выкл",
  overcutStart: 0,
  overcutEnd: 0,
  initialDownForce: 0,
  distanceAdjust: "Выкл",
  adjustX: 0,
  adjustY: 0,
  cutLine: "Сплошная",
  cutLength: 0,
  gapLength: 0,
  cutLineForce: 0,
};

// Параметры команды «Метки совмещения…» плагина ru.vectorcut. Окно с вкладками
// живёт в приложении, а в VectorCraft уходят все значения сразу — команда их
// принимает и рисует метки в документе.
const MARK_PARAMS = [
  { tab: "marks", key: "selectionOnly", label: "Только выделенное", type: "bool", default: false, help: "Строить метки вокруг выделенных объектов, а не вокруг монтажной области." },
  {
    tab: "marks",
    key: "type",
    label: "Тип",
    type: "choice",
    default: "4 пункта, тип 1",
    options: [
      "4 пункта, тип 1",
      "4 пункта, тип 2",
      "3 пункта, тип 1",
      "3 пункта, тип 2",
      "2 пункта, тип 1",
      "2 пункта, тип 2",
      "Площадь сегмента, тип 1",
      "Площадь сегмента, тип 2",
      "Площадь сегмента XY, тип 1",
      "Площадь сегмента XY, тип 2",
    ],
  },
  { tab: "marks", key: "size", label: "Плечо", type: "number", min: 4, max: 20, step: 0.5, decimals: 1, unit: "мм", default: 5 },
  { tab: "marks", key: "margin", label: "Отступ", type: "number", min: 0, max: 100, step: 0.5, decimals: 1, unit: "мм", default: 10 },
  { tab: "marks", key: "line", label: "Линия", type: "number", min: 0.1, max: 1, step: 0.05, decimals: 2, unit: "мм", default: 0.5 },
  { tab: "marks", key: "stepX", label: "Шаг X", type: "number", min: 10, max: 2000, step: 10, unit: "мм", default: 100, help: "Только для «Площади сегмента»." },
  { tab: "marks", key: "directionX", label: "Направление X", type: "choice", default: "Вертикальный", options: ["Вертикальный", "Горизонтальный"] },

  { tab: "page", key: "fitToPage", label: "Согласно странице", type: "bool", default: false, help: "Рамка меток по странице с полями ниже, а не по монтажной области." },
  { tab: "page", key: "marginTop", label: "Поле сверху", type: "number", min: 0, max: 200, step: 1, unit: "мм", default: 25 },
  { tab: "page", key: "marginRight", label: "Поле справа", type: "number", min: 0, max: 200, step: 1, unit: "мм", default: 25 },
  { tab: "page", key: "marginBottom", label: "Поле снизу", type: "number", min: 0, max: 200, step: 1, unit: "мм", default: 25 },
  { tab: "page", key: "marginLeft", label: "Поле слева", type: "number", min: 0, max: 200, step: 1, unit: "мм", default: 25 },
  { tab: "page", key: "alignToSource", label: "Выравнивание к источнику", type: "bool", default: false },
  { tab: "page", key: "asf", label: "Автоподатчик листов (ASF)", type: "bool", default: false },
  { tab: "page", key: "convertRect", label: "Преобразовать прямоугольник", type: "bool", default: false },

  { tab: "trim", key: "trimMarks", label: "Метки среза", type: "bool", default: false },
  { tab: "trim", key: "trimStyle", label: "Тип", type: "choice", default: "Римский стиль", options: ["Римский стиль"] },
  { tab: "trim", key: "trimScan", label: "Режим сканирования", type: "choice", default: "2 пункта", options: ["2 пункта", "4 пункта"] },
  { tab: "trim", key: "trimLength", label: "Длина", type: "number", min: 1, max: 100, step: 1, unit: "мм", default: 20 },
  { tab: "trim", key: "trimDistance", label: "Расстояние", type: "number", min: 0, max: 50, step: 0.5, decimals: 1, unit: "мм", default: 0 },
  { tab: "trim", key: "trimRegX", label: "Регистрация X", type: "number", min: -50, max: 50, step: 0.5, decimals: 1, unit: "мм", default: 0 },
  { tab: "trim", key: "trimRegY", label: "Регистрация Y", type: "number", min: -50, max: 50, step: 0.5, decimals: 1, unit: "мм", default: 0 },

  { tab: "color", key: "markColor", label: "Цвет меток", type: "color", default: "#000000" },
  { tab: "color", key: "maskEnabled", label: "Маска печати вокруг меток", type: "bool", default: false },
  { tab: "color", key: "maskColor", label: "Цвет маски", type: "color", default: "#000000" },
  { tab: "color", key: "maskWidth", label: "Ширина маски", type: "number", min: 0.5, max: 50, step: 0.5, decimals: 1, unit: "мм", default: 6 },

  { tab: "barcode", key: "barcode", label: "Штрих-код", type: "bool", default: false },
  { tab: "barcode", key: "barcodeType", label: "Тип штрих-кода", type: "choice", default: "Стандартный", options: ["Стандартный"] },
  { tab: "barcode", key: "barcodeArea", label: "Область штрих-кода", type: "choice", default: "Рекомендуется", options: ["Рекомендуется"] },
  { tab: "barcode", key: "barcodeY", label: "Y штрих-кода", type: "number", min: -100, max: 100, step: 1, unit: "мм", default: 0 },
  { tab: "barcode", key: "barcodePlacement", label: "Расположение", type: "choice", default: "Оба края", options: ["Оба края", "Слева", "Справа"] },
  { tab: "barcode", key: "barcodeLength", label: "Длина штрих-кода", type: "number", min: 0.1, max: 20, step: 0.1, decimals: 1, unit: "мм", default: 0.8 },
  { tab: "barcode", key: "barcodeKeepMarks", label: "Сохранить метки", type: "bool", default: false },
  { tab: "barcode", key: "barcodeNote", label: "Примечание (до 35 ASCII)", type: "string", default: "" },
];

const MARK_DEFAULTS = Object.fromEntries(MARK_PARAMS.map((param) => [param.key, param.default]));

const clampNum = (value, min, max, decimals = 0) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  const clamped = Math.min(max, Math.max(min, n));
  return decimals > 0 ? Number(clamped.toFixed(decimals)) : Math.round(clamped);
};

/**
 * Сочетание из события клавиатуры в нотацию VectorCraft: Ctrl → Cmd,
 * порядок модификаторов Cmd+Alt+Shift, затем сама клавиша. `null` — нажаты
 * только модификаторы, ждём настоящую клавишу.
 */
/** Ошибку VectorCraft — по-русски и по делу. */
function shortcutErrorText(message) {
  const text = String(message || "");
  if (/Keyboard Shortcuts is open/i.test(text)) {
    return "В VectorCraft открыто окно «Горячие клавиши» — закройте его и назначьте снова.";
  }
  const conflict = text.match(/^(.+?) is already used by (.+?)\.?$/);
  if (conflict) return `Сочетание ${conflict[1]} уже занято: ${conflict[2]}.`;
  return text;
}

/**
 * Ползунок и справа от него маленькое поле с аддонами «−/+» для ручного ввода.
 * Шаг кнопок и стрелок — `step` (у скорости и силы это 1).
 */
function SliderField({ label, value, min, max, step = 1, decimals = 0, onChange }) {
  const apply = (v) => onChange(clampNum(v, min, max, decimals));
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <Slider
          className="min-w-0 flex-1"
          min={min}
          max={max}
          step={step}
          value={value}
          onValueChange={apply}
        />
        <NumberField
          className="w-[86px] shrink-0"
          value={value}
          min={min}
          max={max}
          step={step}
          decimals={decimals}
          onChange={apply}
        />
      </div>
    </Field>
  );
}

export default function App() {
  const [s, setS] = React.useState(DEFAULTS);
  const [tab, setTab] = React.useState("job");
  const [interactive, setInteractive] = React.useState(false);
  // Выбранный тип пробного задания: "trace" (прогон), "border" (границы) или null.
  const [testMode, setTestMode] = React.useState(null);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const { t } = useI18n();
  const [showBounds, setShowBounds] = React.useState(false);
  const [widthNote, setWidthNote] = React.useState("");
  const [condOpen, setCondOpen] = React.useState(false);
  const [condTab, setCondTab] = React.useState("media");
  const [cond, setCond] = React.useState(() => {
    try {
      const raw = localStorage.getItem("vectorcut.cond");
      if (raw) return { ...COND_DEFAULTS, ...JSON.parse(raw) };
    } catch {}
    return COND_DEFAULTS;
  });
  const [hpgl, setHpgl] = React.useState('');
  // «Только выделенное»: режем лишь выделенные объекты (авто — если есть выделение).
  const [selectionOnly, setSelectionOnly] = React.useState(() => {
    try {
      return localStorage.getItem('vectorcut.selectionOnly') === '1';
    } catch {
      return false;
    }
  });
  const [selectionHpgl, setSelectionHpgl] = React.useState('');
  const [hasSelection, setHasSelection] = React.useState(false);
  // HP-GL без слоя меток — когда свитч «Использовать метки» выключен.
  const [marksFreeHpgl, setMarksFreeHpgl] = React.useState('');
  const [selRect, setSelRect] = React.useState(null);
  // Диалог продвижения головки плоттера.
  const jog = useJog();
  const [jobHpglText, setJobHpglText] = React.useState('');
  const [connected, setConnected] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState("Нет задания: запустите «Вырезать» в VectorCraft.");
  const [plugin, setPlugin] = React.useState({ connected: false, installed: false });
  const [installing, setInstalling] = React.useState(false);
  const [shortcutOpen, setShortcutOpen] = React.useState(false);
  const [shortcutItems, setShortcutItems] = React.useState([]);
  const [shortcutSaving, setShortcutSaving] = React.useState(false);
  const shortcutPrompt = React.useRef(false);
  const [marksOpen, setMarksOpen] = React.useState(false);
  const [marksRect, setMarksRect] = React.useState(null);
  const [marksArea, setMarksArea] = React.useState("");
  const [marksTab, setMarksTab] = React.useState("marks");
  const [marksBusy, setMarksBusy] = React.useState(false);
  const [markSettings, setMarkSettings] = React.useState(() => {
    try {
      const raw = localStorage.getItem("vectorcut.marks");
      if (raw) return { ...MARK_DEFAULTS, ...JSON.parse(raw) };
    } catch {}
    return MARK_DEFAULTS;
  });
  const [widthLoading, setWidthLoading] = React.useState(false);
  const [marks, setMarks] = React.useState({ known: false, present: false });
  const [docLoading, setDocLoading] = React.useState(false);
  const [appEnv, setAppEnv] = React.useState(null);
  const [toasts, setToasts] = React.useState([]);

  // Все ошибки показываем во всплывающих плашках, а не молча.
  const pushToast = React.useCallback((message, kind = "error", action = null) => {
    if (!message) return;
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind, action }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 7000);
  }, []);

  React.useEffect(() => {
    try {
      localStorage.setItem("vectorcut.cond", JSON.stringify(cond));
    } catch {}
  }, [cond]);

  React.useEffect(() => {
    try {
      localStorage.setItem("vectorcut.marks", JSON.stringify(markSettings));
    } catch {}
  }, [markSettings]);

  const setCondValue = (key, value) => setCond((prev) => ({ ...prev, [key]: value }));

  // Нет меток в документе — вкладка «Метки» недоступна, уводим с неё.
  React.useEffect(() => {
    if (marks.known && !marks.present && tab === "marks") setTab("job");
  }, [marks, tab]);

  // Плагин в VectorCraft: спрашиваем статус при старте и раз в несколько секунд.
  React.useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        const next = await window.vectorcut?.pluginStatus?.();
        if (alive && next) setPlugin(next);
      } catch {}
    };
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  async function installPlugin() {
    setInstalling(true);
    setStatus("Устанавливаю модуль в VectorCraft…");
    try {
      const result = await window.vectorcut?.installPlugin?.();
      if (result?.status) setPlugin(result.status);
      if (result?.ok) {
        const message =
          result.message || "Модуль установлен: команды «Метки совмещения» и «Вырезать» в меню «Объект».";
        setStatus(message);
        // Сразу после установки предложим назначить горячие клавиши. Диалог
        // откроется, когда VectorCraft уже видит команды (см. эффект ниже).
        shortcutPrompt.current = true;
        if (result.restart) {
          const state = await window.vectorcut?.vectorcraftState?.();
          const running = Boolean(state?.running);
          pushToast(message, "info", {
            label: running ? "Перезапустить" : "Запустить",
            onClick: async () => {
              const out = await window.vectorcut?.vectorcraftLaunch?.({ restart: running });
              if (!out?.ok) pushToast(out?.message || "Не удалось запустить VectorCraft");
            },
          });
        } else {
          pushToast(message, "info");
        }
      } else {
        const message = "Модуль не установлен: " + (result?.message || "неизвестная ошибка");
        setStatus(message);
        pushToast(message);
      }
    } catch (e) {
      const message = "Модуль не установлен: " + String(e.message || e);
      setStatus(message);
      pushToast(message);
    } finally {
      setInstalling(false);
    }
  }

  /** Диалог горячих клавиш: текущие сочетания, а если их нет — предложенные. */
  async function openShortcutDialog() {
    const result = await window.vectorcut?.shortcuts?.();
    const items = result?.items || [];
    setShortcutItems(items.map((item) => ({ ...item, value: item.shortcut || item.suggested || "" })));
    setShortcutOpen(true);
  }

  function setShortcutValue(id, value) {
    setShortcutItems((prev) => prev.map((item) => (item.id === id ? { ...item, value } : item)));
  }

  async function saveShortcuts() {
    setShortcutSaving(true);
    try {
      const result = await window.vectorcut?.setShortcuts?.(
        shortcutItems.map((item) => ({ id: item.id, shortcut: item.value })),
      );
      const failed = (result?.applied || []).filter((row) => !row.ok);
      if (failed.length) {
        // Причина приходит из VectorCraft по-английски — переводим частые случаи.
        pushToast("Горячие клавиши не назначены: " + shortcutErrorText(failed[0]?.message));
        return;
      }
      const assigned = shortcutItems.filter((item) => item.value);
      pushToast(
        assigned.length
          ? "Горячие клавиши: " + assigned.map((item) => `${item.label} — ${item.value}`).join(", ")
          : "Сочетания очищены.",
        "info",
      );
      setShortcutOpen(false);
    } catch (e) {
      pushToast("Горячие клавиши не назначены: " + String(e.message || e));
    } finally {
      setShortcutSaving(false);
    }
  }

  /** Поле параметра меток — по типу из MARK_PARAMS. */
  function markField(param) {
    const value = markSettings[param.key];
    const setValue = (next) => setMarkSettings((prev) => ({ ...prev, [param.key]: next }));
    if (param.type === "bool") {
      return (
        <div
          key={param.key}
          className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 px-3 py-2"
        >
          <div className="min-w-0">
            <div className="text-xs">{param.label}</div>
            {param.help ? (
              <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{param.help}</div>
            ) : null}
          </div>
          <Switch checked={Boolean(value)} onCheckedChange={setValue} />
        </div>
      );
    }
    if (param.type === "choice") {
      return (
        <Field key={param.key} label={param.label}>
          <Select value={String(value)} onValueChange={setValue} options={param.options} />
        </Field>
      );
    }
    if (param.type === "color") {
      return (
        <Field key={param.key} label={param.label}>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={String(value || "#000000")}
              onChange={(event) => setValue(event.target.value)}
              className="h-8 w-10 shrink-0 cursor-pointer rounded border border-border/70 bg-transparent"
            />
            <Input value={String(value || "")} onChange={(event) => setValue(event.target.value)} />
          </div>
        </Field>
      );
    }
    if (param.type === "string") {
      return (
        <Field key={param.key} label={param.label}>
          <Input value={String(value || "")} onChange={(event) => setValue(event.target.value)} />
        </Field>
      );
    }
    return (
      <Field key={param.key} label={param.unit ? `${param.label}, ${param.unit}` : param.label}>
        <NumberField
          value={Number(value)}
          min={param.min}
          max={param.max}
          step={param.step ?? 1}
          decimals={param.decimals ?? 0}
          onChange={setValue}
        />
      </Field>
    );
  }

  /** Окно меток: сразу подтягиваем монтажную область для предпросмотра. */
  async function openMarksDialog() {
    setMarksOpen(true);
    const context = await window.vectorcut?.marksContext?.();
    if (context?.ok) {
      setMarksRect(context.rect);
      setMarksArea(context.name || "");
    } else {
      setMarksRect(null);
      setMarksArea(context?.message || "VectorCraft не ответил");
    }
  }

  const marksPreview = React.useMemo(
    () => (marksOpen && marksRect ? buildMarks(marksRect, markSettings) : null),
    [marksOpen, marksRect, markSettings],
  );

  const marksView = React.useMemo(() => {
    if (!marksPreview) return null;
    const box = marksBounds(marksPreview) || marksPreview.frame;
    const pad = Math.max((box[2] - box[0]) * 0.08, (box[3] - box[1]) * 0.08, 10);
    return [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
  }, [marksPreview]);

  async function drawMarks() {
    setMarksBusy(true);
    try {
      const result = await window.vectorcut?.drawMarks?.(markSettings);
      if (result?.ok) {
        pushToast(result.message || "Метки совмещения построены.", "info");
        setMarksOpen(false);
      } else {
        pushToast("Метки не построены: " + (result?.message || "VectorCraft не ответил"));
      }
    } catch (e) {
      pushToast("Метки не построены: " + String(e.message || e));
    } finally {
      setMarksBusy(false);
    }
  }

  // После установки модуля открываем диалог только когда команды уже видны  // VectorCraft: иначе shortcuts.set не найдёт их по id.
  React.useEffect(() => {
    if (!shortcutPrompt.current || !plugin?.installed) return;
    shortcutPrompt.current = false;
    openShortcutDialog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plugin?.installed]);

  const set = (patch) => setS((prev) => ({ ...prev, ...patch }));
  const [toolId, setToolId] = React.useState("cb09u");
  const [presets, setPresets] = React.useState(() => {
    try {
      const raw = localStorage.getItem("vectorcut.presets");
      const list = (raw ? JSON.parse(raw) : DEFAULT_PRESETS).map(withPresetDefaults);
      if (!localStorage.getItem("vectorcut.extrasNeutral")) {
        localStorage.setItem("vectorcut.extrasNeutral", "1");
        return list.map(neutralizeLegacyExtras);
      }
      return list;
    } catch {}
    return DEFAULT_PRESETS.map(withPresetDefaults);
  });
  const [presetId, setPresetId] = React.useState(() => presets[0]?.id ?? DEFAULT_PRESETS[0].id);
  const presetNameRef = React.useRef(null);
  const [editingName, setEditingName] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState("");
  const [extraOpen, setExtraOpen] = React.useState(false);

  React.useEffect(() => {
    try {
      localStorage.setItem("vectorcut.presets", JSON.stringify(presets));
    } catch {}
  }, [presets]);

  // На старте подставляем настройки выбранного пресета, чтобы поля и пресет
  // совпадали (иначе «Сохранить» висела бы с первого кадра).
  React.useEffect(() => {
    const preset = presets.find((p) => p.id === presetId);
    if (!preset) return;
    setToolId(preset.tool);
    setS((prev) => ({ ...prev, ...preset.settings, device: preset.device }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const device = deviceById(s.device);
  const tool = toolById(device, toolId);
  const currentPreset = presets.find((p) => p.id === presetId) || null;

  // «Сохранить» показываем, только когда настройки разошлись с пресетом.
  const presetDirty = React.useMemo(() => {
    if (!currentPreset) return true;
    if (currentPreset.tool !== toolId) return true;
    const st = currentPreset.settings || {};
    return PRESET_KEYS.some((key) => String(st[key]) !== String(s[key]));
  }, [currentPreset, toolId, s]);

  // Теги в триггере «Дополнительно»: показываем только то, что включено или
  // отличается от нейтральных значений — по умолчанию тегов нет вовсе.
  const extraTags = React.useMemo(() => {
    const tags = [];
    if (s.sortMode !== DEFAULTS.sortMode) {
      tags.push(s.sortMode === "media" ? "Ограничить движение" : "Приоритет скорости");
    }
    if (s.direction !== DEFAULTS.direction) tags.push(s.direction);
    if (s.insideFirst) tags.push("Внутренние первыми");
    if (s.convertDashes) tags.push("Штрихи в контуры");
    if (s.autoMerge) tags.push("Автослияние");
    if (s.pagePause) tags.push("Пауза страниц");
    if (s.fixSegments) tags.push("Без перекрытия");
    if (s.cutPageIntersections) tags.push("Пересечения страниц");
    if (s.segmentsFromEnds) tags.push("От концов к центру");
    if (s.overcutStart > 0 || s.overcutEnd > 0) {
      tags.push(`Перерез ${s.overcutStart || 0} / ${s.overcutEnd || 0}`);
    }
    if (Number(s.tileOverlap) !== Number(DEFAULTS.tileOverlap)) {
      tags.push(`Плитки ${s.tileOverlap}`);
    }
    return tags;
  }, [
    s.convertDashes,
    s.autoMerge,
    s.pagePause,
    s.fixSegments,
    s.cutPageIntersections,
    s.insideFirst,
    s.segmentsFromEnds,
    s.overcutStart,
    s.overcutEnd,
    s.tileOverlap,
    s.sortMode,
    s.direction,
  ]);

  // Держателей два — CB09U (0.9 мм) и CB15U (1.5 мм), у каждого ножи 30/45/60°.
  const holderOptions = HOLDER_KINDS.map((h) => ({ value: h.value, label: h.label }));
  if (!holderOptions.some((o) => o.value === String(tool.holder))) {
    holderOptions.push({ value: String(tool.holder), label: "—" });
  }

  function applyTool(id) {
    const next = toolById(device, id);
    setToolId(id);
    setS((prev) => ({ ...prev, ...toolDefaults(next) }));
  }

  function applyPreset(id) {
    const preset = presets.find((p) => p.id === id);
    if (!preset) return;
    setPresetId(id);
    setToolId(preset.tool);
    setS((prev) => ({ ...prev, ...preset.settings, device: preset.device }));
  }

  function savePreset() {
    // «Сохранить» перезаписывает выбранный пресет текущими настройками.
    setPresets((prev) =>
      prev.map((p) =>
        p.id === presetId
          ? { ...p, device: s.device, tool: toolId, settings: presetSettingsFrom(s) }
          : p,
      ),
    );
  }

  async function readMediaWidth() {
    if (widthLoading) return;
    setWidthLoading(true);
    try {
      const res = await window.vectorcut?.readMediaWidth?.({ stepMm: s.stepMm });
      if (res?.ok && Number(res.width) > 0) {
        set({
          mediaWidth: Math.round(Number(res.width)),
          ...(Number(res.length) > 0 ? { mediaLength: Number(res.length) } : {}),
        });
      } else if (!res?.quiet && res?.message) {
        pushToast(res.message);
      }
    } catch (e) {
      const message = String(e?.message || e);
      pushToast(
        /No handler registered/i.test(message)
          ? "Сборка не умеет читать ширину — перезапустите приложение (build-app.ps1)."
          : "Не удалось прочитать ширину: " + message,
      );
    } finally {
      setWidthLoading(false);
    }
  }

  // «Рекомендуемые»: заводские значения инструмента и нейтральные доп. параметры.
  function resetToRecommended() {
    setS((prev) => ({ ...prev, ...toolDefaults(tool), ...extraDefaults() }));
  }

  // Новый пресет добавляется прямо в карточке: имя вводится в поле «Название»,
  // остальные настройки — заводские для текущего инструмента.
  function addPreset() {
    const preset = {
      id: "p" + Date.now(),
      name: "",
      device: s.device,
      tool: toolId,
      settings: { ...presetSettingsFrom(s), ...toolDefaults(tool) },
    };
    setPresets((prev) => [...prev, preset]);
    setPresetId(preset.id);
    setS((prev) => ({ ...prev, ...preset.settings }));
    // Сразу открываем правку имени: его и надо заполнить.
    setNameDraft("");
    setEditingName(true);
    window.setTimeout(() => presetNameRef.current?.focus(), 0);
  }

  function renamePreset(name) {
    setPresets((prev) => prev.map((p) => (p.id === presetId ? { ...p, name } : p)));
  }

  // Карандаш в селекте: открыть правку имени / сохранить введённое.
  function startRename() {
    setNameDraft(currentPreset?.name ?? "");
    setEditingName(true);
    window.setTimeout(() => {
      presetNameRef.current?.focus();
      presetNameRef.current?.select();
    }, 0);
  }

  function commitRename() {
    if (!editingName) return;
    renamePreset(nameDraft.trim());
    setEditingName(false);
  }

  function deletePreset() {
    if (presets.length <= 1) return;
    const rest = presets.filter((p) => p.id !== presetId);
    setPresets(rest);
    const next = rest[0];
    if (next) {
      setPresetId(next.id);
      setToolId(next.tool);
      setS((prev) => ({ ...prev, ...next.settings, device: next.device }));
    }
  }




  React.useEffect(() => {
    try {
      localStorage.setItem("vectorcut.selectionOnly", selectionOnly ? "1" : "0");
    } catch {}
  }, [selectionOnly]);

  // Свитч «Использовать метки» выключен — слой меток в задание не попадает.
  React.useEffect(() => {
    let alive = true;
    if (s.regEnabled) {
      setMarksFreeHpgl("");
      return undefined;
    }
    (async () => {
      const res = await (window.vectorcut?.hpglWithoutMarks?.().catch(() => null) ?? null);
      if (alive && res?.ok && res.text) setMarksFreeHpgl(res.text);
    })();
    return () => {
      alive = false;
    };
  }, [s.regEnabled, hpgl]);

  // Если включено «Только выделенное» и выделение есть — режем только его.
  // Задание собираем из документа с учётом свитчей: метки и выделение.
  React.useEffect(() => {
    let alive = true;
    (async () => {
      const res = await (window.vectorcut?.jobHpgl?.({ includeMarks: Boolean(s.regEnabled), selectionRect: selectionOnly ? selRect : null }).catch(() => null) ?? null);
      if (!alive) return;
      setJobHpglText(res?.ok ? res.text || "" : "");
    })();
    return () => {
      alive = false;
    };
  }, [hpgl, s.regEnabled, selectionOnly, selRect]);

  const baseHpgl = String(jobHpglText || "").trim() ? jobHpglText : hpgl;
  const sourceHpgl = baseHpgl;

  const job = React.useMemo(() => {
    // Приложение открыто само по себе: задания нет, кнопки резания неактивны.
    if (!String(hpgl || "").trim()) {
      return {
        ok: false,
        error: "Нет задания: запустите «Вырезать» в VectorCraft — приложение получит документ.",
      };
    }
    try {
      return { ok: true, ...prepare(sourceHpgl, s) };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  }, [sourceHpgl, hpgl, s]);

  async function loadInbox(silent) {
    try {
      const inbox = await window.vectorcut?.readInbox?.();
      if (inbox?.text) {
        setHpgl(inbox.text);
        setConnected(true);
        // Из inbox нельзя узнать про метки — вкладку не блокируем.
        setMarks({ known: false, present: false });
        if (!silent) setStatus("Документ загружен из VectorCraft.");
        return true;
      }
    } catch {}
    return false;
  }

  // Документ идёт по каналу управления (это всегда свежая выгрузка), а inbox.plt
  // от скрипта — запасной путь.
  async function openFromVectorCraft() {
    setDocLoading(true);
    try {
      const result = await window.vectorcut?.exportHpgl?.();
      const text = typeof result === "string" ? result : result?.text;
      if (!text) throw new Error("канал управления не ответил");
      setHpgl(text);
      setConnected(true);
      // Рамку выделения main.cjs читает ДО экспорта — экспорт сбрасывает выделение.
      const rect = Array.isArray(result?.selectionRect) ? result.selectionRect : null;
      setSelRect(rect);
      setHasSelection(Boolean(rect));
      if (rect) {
        setSelectionOnly(true);
        const sel = await (window.vectorcut?.hpglSelection?.(rect).catch(() => null) ?? null);
        setSelectionHpgl(sel?.ok ? sel.text || "" : "");
      } else {
        setSelectionHpgl("");
      }
      // В документе есть слой меток совмещения — включаем их сразу.
      if (result && typeof result === "object") {
        const present = Boolean(result.marks);
        setMarks({ known: true, present });
        set({ regEnabled: present });
      } else {
        setMarks({ known: false, present: false });
      }
      setStatus("Документ получен из VectorCraft.");
      // Плагин мог открыть приложение командой «Метки совмещения…» —
      // показываем отдельное окно настроек меток.
      if (await window.vectorcut?.takeMarksRequest?.()) {
        window.vectorcut?.openMarksWindow?.();
      }
      return;
    } catch (e) {
      const detail = String(e?.message || e);
      // Запасной путь: скрипт «Вырезать» мог положить inbox.plt — тогда документ
      // берём оттуда, без канала управления.
      if (await loadInbox(false)) return;

      // Канал управления закрыт: VectorCraft запущен без --control или без того
      // токена, что лежит в control-token.txt. Чинится перезапуском — приложение
      // стартует его само и передаёт токен.
      if (/не слушает порт|ECONNREFUSED|authentication required|токен/i.test(detail)) {
        const text = "VectorCraft запущен без канала управления или без токена — нужен перезапуск.";
        setStatus(text);
        pushToast(text, "error", {
          label: "Перезапустить",
          onClick: async () => {
            const out = await window.vectorcut?.vectorcraftLaunch?.({ restart: true });
            if (!out?.ok) pushToast(out?.message || "Не удалось перезапустить VectorCraft");
          },
        });
        return;
      }

      const message = "Документ не получен: " + (detail.length > 240 ? detail.slice(0, 240) + "…" : detail);
      setStatus(message);
      pushToast(message);
    } finally {
      setDocLoading(false);
    }
  }

  React.useEffect(() => {
    window.vectorcut
      ?.env?.()
      .then((info) => setAppEnv(info?.env || null))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    let alive = true;

    // Обычный запуск (не по команде) — задания нет.
    (async () => {
      const mode = await window.vectorcut?.launchMode?.().catch(() => null);
      if (!alive) return;
      if (mode?.open) await openFromVectorCraft();
    })();

    // Команду вызвали при открытом приложении: документ приходит событием.
    const off = window.vectorcut?.onOpen?.(() => {
      if (alive) openFromVectorCraft();
    });

    return () => {
      alive = false;
      off?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Пробное задание: прогон без резки или рамка габарита.
  // Тоггл-группа пробных заданий: повторный клик снимает выбор.
  function pickTestMode(mode) {
    const next = testMode === mode ? null : mode;
    setTestMode(next);
    // Предпросмотр не трогаем: это только выбор для кнопки «Запустить».
  }
  async function sendTestJob(mode) {
    try {
      setStatus(mode === "border" ? "Отправляю рамку габарита…" : "Отправляю прогон без резки…");
      const res = await window.vectorcut?.sendTestJob?.({
        mode,
        includeMarks: Boolean(s.regEnabled),
        selectionRect: selectionOnly ? selRect : null,
        device: s.device,
        speed: s.speed,
        force: s.force,
        settings: s,
      });
      if (res?.ok === false) pushToast(res?.message || "Задание не отправлено");
      setStatus(res?.message || "Задание отправлено.");
    } catch (e) {
      const message = `Ошибка отправки: ${e.message || e}`;
      setStatus(message);
      pushToast(message);
    }
  }
  async function sendJob() {
    if (!job.ok) return;
    // Выбран режим в тоггл-группе — запускаем его, иначе режем по-настоящему.
    if (testMode) {
      await sendTestJob(testMode);
      return;
    }
    setBusy(true);
    setStatus("Отправляю задание на плоттер…");
    try {
      const res = await window.vectorcut?.sendJob?.({
        payload: job.payload,
        format: job.format,
        pens: s.penConds,
        settings: s,
      });
      setStatus(res?.message || "Задание отправлено в очередь.");
      if (res?.ok === false) pushToast(res?.message || "Задание не отправлено.");
    } catch (e) {
      const message = `Ошибка отправки: ${e.message || e}`;
      setStatus(message);
      pushToast(message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex h-full flex-col">
      <AppHeader
        appEnv={appEnv}
        plugin={plugin}
        installing={installing}
        onInstall={installPlugin}
        onShortcuts={openShortcutDialog}
        onMarks={() => window.vectorcut?.openMarksWindow?.()}
        onJog={() => jog.setOpen(true)}
        onSettings={() => setSettingsOpen(true)}
      />

      {/* body: предпросмотр | настройки с кнопкой */}
      <Resizable
        min={340}
        max={720}
        initial={430}
        secondClassName="!min-w-30 !max-w-35"
        first={
          <div className="flex min-h-0 flex-1 items-stretch p-3">
            <Preview
              job={job}
              loading={docLoading}
              settings={s}
              interactive={interactive}
              showBounds={showBounds}
              onRotate={(value) => set({ rotate: Number(value) || 0 })}
              onMirror={(axis) => set(axis === "v" ? { mirrorV: !s.mirrorV } : { mirror: !s.mirror })}
              onInteractive={() => setInteractive((v) => !v)}
              onMove={({ dx, dy }) =>
                setS((prev) => {
                  // Защита от «прыжка»: одиночный сдвиг больше листа — ошибка масштаба.
                  const maxStep = Number(prev.mediaWidth) || 603;
                  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return prev;
                  if (Math.abs(dx) > maxStep || Math.abs(dy) > maxStep) return prev;
                  // Задание нельзя утащить за пределы материала: считаем его
                  // габарит и обрезаем сдвиг по листу.
                  const b = job?.bands
                    ? job.bands.reduce(
                        (acc, band) => {
                          for (const path of band.paths) {
                            for (const [x, y] of path.pts) {
                              const yy = y + (band.dy || 0);
                              if (x < acc.x0) acc.x0 = x;
                              if (x > acc.x1) acc.x1 = x;
                              if (yy < acc.y0) acc.y0 = yy;
                              if (yy > acc.y1) acc.y1 = yy;
                            }
                          }
                          return acc;
                        },
                        { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity },
                      )
                    : null;
                  if (!b || !Number.isFinite(b.x0)) return prev;
                  const { vx, vy } = anchorAxes(prev.origin);
                  const mediaW = Number(prev.mediaWidth) || 603;
                  const mediaL = Number(prev.mediaLength) || 5000;
                  const sheetX = vx === "right" ? [-mediaW, 0] : vx === "left" ? [0, mediaW] : [-mediaW / 2, mediaW / 2];
                  const sheetY = vy === "top" ? [-mediaL, 0] : vy === "bottom" ? [0, mediaL] : [-mediaL / 2, mediaL / 2];
                  // Ограничиваем сам сдвиг, а не абсолютное положение: если
                  // задание уже вне листа, его не «телепортирует» к краю —
                  // просто не даём уйти дальше наружу.
                  let sdx = dx;
                  let sdy = dy;
                  if (b.x0 >= sheetX[0] && b.x0 + sdx < sheetX[0]) sdx = sheetX[0] - b.x0;
                  if (b.x1 <= sheetX[1] && b.x1 + sdx > sheetX[1]) sdx = sheetX[1] - b.x1;
                  if (b.y0 >= sheetY[0] && b.y0 + sdy < sheetY[0]) sdy = sheetY[0] - b.y0;
                  if (b.y1 <= sheetY[1] && b.y1 + sdy > sheetY[1]) sdy = sheetY[1] - b.y1;
                  return {
                    ...prev,
                    posX: Math.round((prev.posX + sdx) * 10) / 10,
                    posY: Math.round((prev.posY + sdy) * 10) / 10,
                  };
                })
              }
            />
          </div>
        }
        second={
          <div className="relative flex min-h-0 flex-1 flex-col">
            {/* Плоттер, протокол, шаг и шестерёнка — одной строкой. Блок
                закреплён сверху: прокручивается только содержимое вкладок. */}

            <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-32">
            <Tabs value={tab} onValueChange={setTab}>
              <div className="sticky top-0 z-10 -mx-3 px-3 pb-2 pt-3 backdrop-blur-md">
                <div className="mb-2 flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <Select
                      value={s.device}
                      onValueChange={(v) => set({ device: v })}
                      options={["CE6000-60"]}
                      title="Плоттер"
                      ariaLabel="Плоттер"
                    />
                  </div>
                  <Select
                    className="w-[84px] shrink-0"
                    value={s.protocol}
                    onValueChange={(v) => set({ protocol: v })}
                    options={[
                      { value: "gpgl", label: "GP-GL" },
                      { value: "hpgl", label: "HP-GL" },
                    ]}
                    title="Протокол: GP-GL или HP-GL"
                    ariaLabel="Протокол"
                  />
                  <Hint
                    text="Язык управления плоттером. Для CE6000-60 рабочий режим — HP-GL: GP-GL по USB команды не принимает."
                    side="bottom"
                  />
                  <Select
                    className="w-[102px] shrink-0"
                    value={String(s.stepMm)}
                    onValueChange={(v) => set({ stepMm: Number(v) })}
                    disabled={s.protocol === "hpgl"}
                    options={[
                      { value: "0.01", label: "0.01 мм" },
                      { value: "0.025", label: "0.025 мм" },
                      { value: "0.05", label: "0.05 мм" },
                      { value: "0.1", label: "0.1 мм" },
                    ]}
                    title="Шаг сетки, мм (только для GP-GL)"
                    ariaLabel="Шаг, мм"
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    className="shrink-0"
                    title="Панель плоттера — Remote Panel Utility"
                    onClick={() => setCondOpen(true)}
                  >
                  <Settings className="h-4 w-4" />
                  </Button>
                </div>
                <TabsList className="no-scrollbar w-full justify-between gap-0.5 overflow-x-auto [&>button]:shrink-0 [&>button]:px-1.5 [&>button]:text-[11px]">
                  <TabsTrigger value="job">
                    <File className="h-3.5 w-3.5" />
                    {t("Материал и задание")}
                  </TabsTrigger>
                  <TabsTrigger value="tool">
                    <Pen className="h-3.5 w-3.5" />
                    {t("Инструмент")}
                  </TabsTrigger>
                  <TabsTrigger
                    value="marks"
                    disabled={marks.known && !marks.present}
                    title={
                      marks.known && !marks.present
                        ? "В документе нет меток совмещения"
                        : undefined
                    }
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    {t("Метки")}
                  </TabsTrigger>
                  <TabsTrigger value="weed">
                    <Grid3x3 className="h-3.5 w-3.5" />
                    {t("Выбравка")}
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="job">
                <MaterialPanel
                  s={s}
                  set={set}
                  job={job}
                  onReadWidth={readMediaWidth}
                  widthLoading={widthLoading}
                  selectionOnly={selectionOnly}
                  onSelectionOnly={setSelectionOnly}
                  hasSelection={hasSelection}
                />
              </TabsContent>

              <TabsContent value="tool">
                <InstrumentTab
                  s={s}
                  set={set}
                  presets={presets}
                  presetId={presetId}
                  presetDirty={presetDirty}
                  editingName={editingName}
                  nameDraft={nameDraft}
                  setNameDraft={setNameDraft}
                  startRename={startRename}
                  commitRename={commitRename}
                  addPreset={addPreset}
                  deletePreset={deletePreset}
                  savePreset={savePreset}
                  resetToRecommended={resetToRecommended}
                  applyPreset={applyPreset}
                  device={device}
                  applyTool={applyTool}
                  holderOptions={holderOptions}
                  tool={tool}
                  extraOpen={extraOpen}
                  setExtraOpen={setExtraOpen}
                  extraTags={extraTags}
                  SliderField={SliderField}
                />
              </TabsContent>
              <TabsContent value="marks">
                <Panel title="Метки совмещения">
                  <Switch
                    label="Использовать метки совмещения"
                    checked={s.regEnabled}
                    onCheckedChange={(v) => set({ regEnabled: v })}
                  />
                  <Field label="Смещение по оси X, мм" help="Дополнительное смещение инструмента по горизонтали.">
                    <SliderField
                      min={-30}
                      max={30}
                      step={0.1}
                      decimals={1}
                      value={s.regOffsetX}
                      onChange={(v) => set({ regOffsetX: v })}
                    />
                  </Field>
                  <Field label="Смещение по оси Y, мм" help="Дополнительное смещение инструмента по вертикали.">
                    <SliderField
                      min={-30}
                      max={30}
                      step={0.1}
                      decimals={1}
                      value={s.regOffsetY}
                      onChange={(v) => set({ regOffsetY: v })}
                    />
                  </Field>
                </Panel>
              </TabsContent>

              <TabsContent value="weed">
                <Panel title="Выбраковка">
                  <Switch
                    label="Граница выбраковки"
                    checked={s.weedBorder}
                    onCheckedChange={(v) => set({ weedBorder: v })}
                  />
                  <Field label="Поле панели, мм" help="Ширина области панели управления плоттера слева от материала.">
                    <SliderField
                      min={0}
                      max={50}
                      step={1}
                      value={s.weedMargin}
                      onChange={(v) => set({ weedMargin: v })}
                    />
                  </Field>
                  <div className="flex flex-col gap-2">
                    <Switch
                      label="Горизонтальные линии выбраковки"
                      checked={s.weedLinesH}
                      onCheckedChange={(v) => set({ weedLinesH: v })}
                    />
                    <Switch
                      label="Вертикальные линии выбраковки"
                      checked={s.weedLinesV}
                      onCheckedChange={(v) => set({ weedLinesV: v })}
                    />
                    <Switch
                      label="Горизонтальные разделительные линии"
                      checked={s.weedSepsH}
                      onCheckedChange={(v) => set({ weedSepsH: v })}
                    />
                    <Switch
                      label="Вертикальные разделительные линии"
                      checked={s.weedSepsV}
                      onCheckedChange={(v) => set({ weedSepsV: v })}
                    />
                  </div>
                </Panel>
              </TabsContent>

            </Tabs>
          </div>

          {/* Нижняя карточка лежит поверх контента: он уходит под неё. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-3 pb-3">
            <JobActions
              testMode={testMode}
              onPickMode={pickTestMode}
              onStart={sendJob}
              disabled={!job.ok}
              busy={busy}
            />
          </div>
        </div>
        }
      />



      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <ConditionsDialog
        open={condOpen}
        onClose={() => setCondOpen(false)}
        s={s}
        cond={cond}
        condTab={condTab}
        setCondTab={setCondTab}
        setCondValue={setCondValue}
      />

      <ShortcutsDialog
        open={shortcutOpen}
        onClose={() => setShortcutOpen(false)}
        items={shortcutItems}
        onChange={setShortcutValue}
        onSave={saveShortcuts}
        saving={shortcutSaving}
      />
      <JogDialog jog={jog} />
      {/* Метки совмещения: вкладки в приложении, параметры уходят в команду плагина */}
      <Dialog
        open={marksOpen}
        onClose={() => setMarksOpen(false)}
        title="Метки совмещения"
        subtitle="Параметры команды VectorCraft. «Построить» нарисует метки в открытом документе."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setMarksOpen(false)}>
              Отмена
            </Button>
            <Button size="sm" onClick={drawMarks} disabled={marksBusy}>
              {marksBusy ? "Строю…" : "Построить"}
            </Button>
          </>
        }
      >
        {marksPreview && marksView ? (
          <div className="mb-3 overflow-hidden rounded-lg border border-border/60 bg-muted/20">
            <svg
              viewBox={`${marksView[0]} ${-marksView[3]} ${marksView[2] - marksView[0]} ${marksView[3] - marksView[1]}`}
              className="h-[190px] w-full"
              preserveAspectRatio="xMidYMid meet"
            >
              <rect
                x={marksView[0]}
                y={-marksView[3]}
                width={marksView[2] - marksView[0]}
                height={marksView[3] - marksView[1]}
                fill="#f6f7f9"
              />
              <rect
                x={marksPreview.frame[0]}
                y={-marksPreview.frame[3]}
                width={marksPreview.frame[2] - marksPreview.frame[0]}
                height={marksPreview.frame[3] - marksPreview.frame[1]}
                fill="none"
                stroke="#9ca3af"
                strokeDasharray="4 4"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              {marksPreview.masks.map((shape, index) => (
                <polygon
                  key={`mask-${index}`}
                  points={shape.map(([x, y]) => `${x},${-y}`).join(" ")}
                  fill={markSettings.maskColor}
                />
              ))}
              {marksPreview.marks.map((shape, index) => (
                <polyline
                  key={`mark-${index}`}
                  points={shape.map(([x, y]) => `${x},${-y}`).join(" ")}
                  fill="none"
                  stroke={markSettings.markColor}
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {marksPreview.trims.map((line, index) => (
                <line
                  key={`trim-${index}`}
                  x1={line[0][0]}
                  y1={-line[0][1]}
                  x2={line[1][0]}
                  y2={-line[1][1]}
                  stroke={markSettings.markColor}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
          </div>
        ) : (
          <div className="mb-3 rounded-lg border border-border/60 bg-muted/20 p-3 text-[11px] text-muted-foreground">
            {marksArea || "Откройте документ в VectorCraft, чтобы увидеть предпросмотр."}
          </div>
        )}

        <Tabs value={marksTab} onValueChange={setMarksTab}>
          <TabsList className="w-full justify-between">
            <TabsTrigger value="marks">Метки</TabsTrigger>
            <TabsTrigger value="page">Страница</TabsTrigger>
            <TabsTrigger value="trim">Срез</TabsTrigger>
            <TabsTrigger value="color">Цвет</TabsTrigger>
            <TabsTrigger value="barcode">Штрих-код</TabsTrigger>
          </TabsList>
          {["marks", "page", "trim", "color", "barcode"].map((tab) => (
            <TabsContent key={tab} value={tab}>
              <div className="flex flex-col gap-2.5">
                {MARK_PARAMS.filter((param) => param.tab === tab).map((param) => markField(param))}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </Dialog>

      {/* Всплывающие ошибки */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex flex-col items-center gap-2 px-4">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={
              "pointer-events-auto max-w-[520px] rounded-lg border px-3 py-2 text-xs leading-snug text-foreground shadow-lg backdrop-blur " +
              (toast.kind === "info"
                ? "border-border/70 bg-muted/90"
                : "border-destructive/50 bg-destructive/20")
            }
          >
            <div className="flex items-center gap-3">
              <span className="min-w-0">{toast.message}</span>
              {toast.action ? (
                <button
                  type="button"
                  onClick={() => {
                    setToasts((prev) => prev.filter((item) => item.id !== toast.id));
                    toast.action.onClick?.();
                  }}
                  className="shrink-0 rounded-md border border-border/70 bg-background/70 px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
                >
                  {toast.action.label}
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}











