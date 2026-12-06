/**
 * Стандартные форматы материала (мм, портрет). Список без дублей: если два
 * стандарта дают одинаковые размеры, остаётся первый.
 */

const RAW = [
  // ISO A
  { id: "iso-a0", label: "ISO A0", w: 841, h: 1189 },
  { id: "iso-a1", label: "ISO A1", w: 594, h: 841 },
  { id: "iso-a2", label: "ISO A2", w: 420, h: 594 },
  { id: "iso-a3", label: "ISO A3", w: 297, h: 420 },
  { id: "iso-a4", label: "ISO A4", w: 210, h: 297 },
  { id: "iso-a5", label: "ISO A5", w: 148, h: 210 },
  { id: "iso-a6", label: "ISO A6", w: 105, h: 148 },

  // ISO B
  { id: "iso-b0", label: "ISO B0", w: 1000, h: 1414 },
  { id: "iso-b1", label: "ISO B1", w: 707, h: 1000 },
  { id: "iso-b2", label: "ISO B2", w: 500, h: 707 },
  { id: "iso-b3", label: "ISO B3", w: 353, h: 500 },
  { id: "iso-b4", label: "ISO B4", w: 250, h: 353 },
  { id: "iso-b5", label: "ISO B5", w: 176, h: 250 },

  // ANSI
  { id: "ansi-a", label: "ANSI A", w: 216, h: 279 },
  { id: "ansi-b", label: "ANSI B", w: 279, h: 432 },
  { id: "ansi-c", label: "ANSI C", w: 432, h: 559 },
  { id: "ansi-d", label: "ANSI D", w: 559, h: 864 },
  { id: "ansi-e", label: "ANSI E", w: 864, h: 1118 },

  // DIN C (конверты)
  { id: "din-c2", label: "DIN C2", w: 458, h: 648 },
  { id: "din-c3", label: "DIN C3", w: 324, h: 458 },
  { id: "din-c4", label: "DIN C4", w: 229, h: 324 },
  { id: "din-c5", label: "DIN C5", w: 162, h: 229 },
  { id: "din-c6", label: "DIN C6", w: 114, h: 162 },
];

/** Без дублей по паре размеров (порядок вариантов сохраняется). */
export const MEDIA_SIZES = RAW.filter((size, index) => {
  const key = `${Math.min(size.w, size.h)}x${Math.max(size.w, size.h)}`;
  return RAW.findIndex((s) => `${Math.min(s.w, s.h)}x${Math.max(s.w, s.h)}` === key) === index;
});

export const CUSTOM_SIZE_ID = "custom";

/** Подходящий формат по размерам (допускаем поворот на 90°). */
export function sizeIdFor(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h)) return CUSTOM_SIZE_ID;
  const found = MEDIA_SIZES.find(
    (s) =>
      (Math.abs(s.w - w) < 0.6 && Math.abs(s.h - h) < 0.6) ||
      (Math.abs(s.w - h) < 0.6 && Math.abs(s.h - w) < 0.6),
  );
  return found ? found.id : CUSTOM_SIZE_ID;
}

export function sizeById(id) {
  return MEDIA_SIZES.find((s) => s.id === id) || null;
}
