/**
 * Каталог плоттеров, инструментов и ножей.
 *
 * Скорость/сила/ускорение взяты из заводской таблицы условий CE6000
 * (руководство, приложение A-14, «ツール条件設定»). Смещение ножа — стартовое
 * значение по типу держателя; точное подбирается калибровкой под материал.
 */

export const DEVICES = [
  {
    id: "CE6000-60",
    name: "Graphtec CE6000-60",
    widthMm: 603,
    maxSpeedCms: 64,
    maxForce: 38,
    maxAccel: 3,
    stepMm: 0.01,
    tools: [
      {
        id: "cb09u",
        name: "CB09U · нож 45°",
        holder: 0.9,
        holderName: "CB09U",
        bladeAngle: 45,
        offsetMm: 0.9,
        speedCms: 30,
        force: 14,
        accel: 2,
        passes: 1,
        note: "Стандартный нож для плёнок (заводское условие 1).",
      },
      {
        id: "cb09u-k60",
        name: "CB09U · нож 60°",
        holder: 0.9,
        holderName: "CB09U",
        bladeAngle: 60,
        offsetMm: 0.9,
        speedCms: 30,
        force: 17,
        accel: 2,
        passes: 1,
        note: "Жёсткие и толстые материалы (заводское условие 7).",
      },
      {
        id: "cb15u",
        name: "CB15U · нож 45°",
        holder: 1.5,
        holderName: "CB15U",
        bladeAngle: 45,
        offsetMm: 1.0,
        speedCms: 5,
        force: 30,
        accel: 1,
        passes: 1,
        note: "Толстые материалы, флок (заводское условие 8).",
      },
      {
        id: "pen",
        name: "Пишущий узел (фломастер/ручка)",
        holder: 0,
        holderName: "—",
        bladeAngle: 0,
        offsetMm: 0,
        speedCms: 30,
        force: 12,
        accel: 2,
        passes: 1,
        note: "Без компенсации смещения (заводское условие 2).",
      },
      {
        id: "cb09u-a30",
        name: "CB09U · нож 30°",
        holder: 0.9,
        holderName: "CB09U",
        bladeAngle: 30,
        offsetMm: 0.9,
        speedCms: 30,
        force: 14,
        accel: 2,
        passes: 1,
        note: "Тонкие плёнки и мелкие детали.",
      },
      {
        id: "cb15u-a30",
        name: "CB15U · нож 30°",
        holder: 1.5,
        holderName: "CB15U",
        bladeAngle: 30,
        offsetMm: 1.0,
        speedCms: 5,
        force: 30,
        accel: 1,
        passes: 1,
        note: "Тонкие материалы, держатель 1.5 мм.",
      },
      {
        id: "cb15u-k60",
        name: "CB15U · нож 60°",
        holder: 1.5,
        holderName: "CB15U",
        bladeAngle: 60,
        offsetMm: 1.0,
        speedCms: 5,
        force: 30,
        accel: 1,
        passes: 1,
        note: "Жёсткие и толстые материалы, держатель 1.5 мм.",
      },
    ],
  },
];

/**
 * Держатели: их всего два, и у каждого есть ножи 30°, 45° и 60°.
 * `value` — то, что хранится в инструменте (`holder`, мм), `name` — надпись.
 */
export const HOLDER_KINDS = [
  { value: "0.9", name: "CB09U", label: "CB09U · 0.9 мм" },
  { value: "1.5", name: "CB15U", label: "CB15U · 1.5 мм" },
];

export const BLADE_ANGLES = [30, 45, 60];

/**
 * Смещение ножа. В GP-GL команда FC принимает 0…45 в шаге 0.025 мм
 * (см. описание GP-GL: «FC p,q — cutter offset p = 0..45 in 0.025 mm»),
 * то есть максимум 1.125 мм.
 */
export const FC_UNIT_MM = 0.025;
export const OFFSET_MAX_MM = 45 * FC_UNIT_MM;
export const OFFSET_STEP_MM = FC_UNIT_MM;

/** Проходов: плоттер это не ограничивает, поэтому предел ставим сами. */
export const PASSES_MAX = 32;

/**
 * Перерез «начало» и «конец»: у нас он геометрический (продлеваем контур),
 * поэтому предел свой — 5 мм шагом 0.1. Команда плоттера `FF a,b` (0…9 по
 * 0.1 мм) к этому полю отношения не имеет.
 */
export const OVERCUT_MAX_MM = 5;
export const OVERCUT_STEP_MM = 0.1;

/**
 * Скорости, которые плоттер принимает по паспорту CE6000-60: 1…10, затем
 * 15, 20, 25, 30, 35, 40, 45, 50, 55, 60 и 64 см/с (вдоль оси 45° — до 90).
 */
export const SPEED_VALUES = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 64,
];

/** Ближайшая скорость из паспортного ряда. */
export function snapSpeed(value) {
  const v = Number(value) || 1;
  return SPEED_VALUES.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), SPEED_VALUES[0]);
}

/** Название держателя по его толщине (0.9 → CB09U). */
export function holderName(holder) {
  const kind = HOLDER_KINDS.find((h) => Number(h.value) === Number(holder));
  return kind ? kind.name : "—";
}

export function deviceById(id) {
  return DEVICES.find((d) => d.id === id) || DEVICES[0];
}

export function toolById(device, id) {
  return device.tools.find((t) => t.id === id) || device.tools[0];
}

/** Инструмент по паре «держатель + угол ножа»: перо — угол 0. */
export function toolByHolderAngle(device, holder, angle) {
  const h = Number(holder);
  const a = Number(angle);
  if (!a) return device.tools.find((t) => t.bladeAngle === 0) || device.tools[0];
  return (
    device.tools.find((t) => t.bladeAngle === a && t.holder === h) ||
    device.tools.find((t) => t.bladeAngle === a) ||
    device.tools[0]
  );
}

/** Настройки, которые задаёт выбранный инструмент. */
export function toolDefaults(tool) {
  return {
    offset: tool.offsetMm,
    speed: tool.speedCms,
    force: tool.force,
    accel: tool.accel,
    passes: tool.passes,
  };
}

export const DEFAULT_PRESETS = [
  {
    id: "vinyl-cb09u",
    name: "Плёнка · CB09U 45°",
    device: "CE6000-60",
    tool: "cb09u",
    settings: { speed: 30, force: 14, accel: 2, offset: 0.9, passes: 1 },
  },
  {
    id: "flex-cb09u",
    name: "Флекс · CB09U 45° 22",
    device: "CE6000-60",
    tool: "cb09u",
    settings: { speed: 10, force: 22, accel: 2, offset: 0.9, passes: 1 },
  },
  {
    id: "thick-cb15u",
    name: "Толстый материал · CB15U",
    device: "CE6000-60",
    tool: "cb15u",
    settings: { speed: 5, force: 30, accel: 1, offset: 1.0, passes: 1 },
  },
];
