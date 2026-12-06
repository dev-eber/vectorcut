// Геометрия меток совмещения — зеркало lib.rs плагина, чтобы предпросмотр
// в приложении совпадал с тем, что нарисует VectorCraft.
const PT_PER_MM = 2.834645669;

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

/** Сколько меток и куда смотрят плечи: «2/3/4 пункта, тип 1/2». */
export function markStyle(settings) {
  const style = String(settings?.type || "4 пункта, тип 1");
  const points = style.startsWith("2") ? 2 : style.startsWith("3") ? 3 : 4;
  return { points, armsOut: /тип 1/.test(style), segment: style.startsWith("Площадь") };
}

/**
 * Метки для области `rect` = [x0, y0, x1, y1] в пунктах.
 * Возвращает { marks, trims, masks, frame } — всё в пунктах.
 */
export function buildMarks(rect, settings = {}) {
  if (!Array.isArray(rect) || rect.length !== 4) return null;
  const [bx0, by0, bx1, by1] = rect;
  const { points, armsOut, segment } = markStyle(settings);

  const fit = Boolean(settings.fitToPage);
  const left = fit ? num(settings.marginLeft, 25) * PT_PER_MM : 0;
  const right = fit ? num(settings.marginRight, 25) * PT_PER_MM : 0;
  const top = fit ? num(settings.marginTop, 25) * PT_PER_MM : 0;
  const bottom = fit ? num(settings.marginBottom, 25) * PT_PER_MM : 0;
  const frame = [bx0 + left, by0 + bottom, bx1 - right, by1 - top];
  const [x0, y0, x1, y1] = frame;

  const size = num(settings.size, 5) * PT_PER_MM;
  const gap = num(settings.margin, 10) * PT_PER_MM;

  const spec = [
    [x1, y0, 1, -1],
    [x1, y1, 1, 1],
  ];
  if (points >= 3) spec.push([x0, y0, -1, -1]);
  if (points >= 4) spec.push([x0, y1, -1, 1]);

  // «Отступ» меряем до внешнего края метки: у типа 1 плечи смотрят к краю листа,
  // поэтому вершина отодвигается ещё на размер — край остаётся на отступе.
  const inset = gap + (armsOut ? size : 0);

  // Каждая метка — группа линий: маска печати строится на всю метку целиком.
  const groups = spec.map(([cx, cy, sx, sy]) => {
    const vx = cx - sx * inset;
    const vy = cy - sy * inset;
    const dx = armsOut ? sx : -sx;
    const dy = armsOut ? sy : -sy;
    return [
      [
        [vx + dx * size, vy],
        [vx, vy],
        [vx, vy + dy * size],
      ],
    ];
  });

  // Шаг ровно делит расстояние между угловыми метками: метки встают равномерно.
  // «Площадь сегмента XY» — метки сразу в обоих направлениях.
  let stepActual = null;
  let spanLength = null;
  if (segment) {
    const xy = String(settings.type || "").includes("XY");
    const vertical = !String(settings.directionX || "Вертикальный").startsWith("Г");
    const step = Math.max(1, num(settings.stepX, 100)) * PT_PER_MM;
    const out = armsOut ? 1 : -1;
    const place = (alongY) => {
      const start = alongY ? y0 + inset : x0 + inset;
      const end = alongY ? y1 - inset : x1 - inset;
      const length = Math.max(0, end - start);
      if (length <= 0) return;
      const count = Math.max(1, Math.min(200, Math.round(length / step)));
      const actual = length / count;
      if (stepActual == null) stepActual = actual;
      spanLength = spanLength == null ? length : Math.min(spanLength, length);
      for (let i = 1; i < count; i += 1) {
        const position = start + actual * i;
        // Т-метка как крестик без одной линии: все три плеча от центра равны size.
        if (alongY) {
          groups.push([
            [[x0 + inset, position - size], [x0 + inset, position + size]],
            [[x0 + inset, position], [x0 + inset - out * size, position]],
          ]);
          groups.push([
            [[x1 - inset, position - size], [x1 - inset, position + size]],
            [[x1 - inset, position], [x1 - inset + out * size, position]],
          ]);
        } else {
          groups.push([
            [[position - size, y0 + inset], [position + size, y0 + inset]],
            [[position, y0 + inset], [position, y0 + inset - out * size]],
          ]);
          groups.push([
            [[position - size, y1 - inset], [position + size, y1 - inset]],
            [[position, y1 - inset], [position, y1 - inset + out * size]],
          ]);
        }
      }
    };
    if (xy || vertical) place(true);
    if (xy || !vertical) place(false);
  }
  const trims = [];
  if (settings.trimMarks) {
    const trimGap = num(settings.trimDistance, 0) * PT_PER_MM;
    const len = num(settings.trimLength, 20) * PT_PER_MM;
    const regX = num(settings.trimRegX, 0) * PT_PER_MM;
    const regY = num(settings.trimRegY, 0) * PT_PER_MM;
    if (len > 0) {
      const corners = [
        [x0 + regX, y0 + regY, -1, -1],
        [x1 + regX, y0 + regY, 1, -1],
        [x0 + regX, y1 + regY, -1, 1],
        [x1 + regX, y1 + regY, 1, 1],
      ];
      for (const [cx, cy, sx, sy] of corners) {
        trims.push([
          [cx + sx * (trimGap + len), cy + sy * trimGap],
          [cx + sx * trimGap, cy + sy * trimGap],
        ]);
        trims.push([
          [cx + sx * trimGap, cy + sy * (trimGap + len)],
          [cx + sx * trimGap, cy + sy * trimGap],
        ]);
      }
    }
  }

  // Метки — плоский список линий для отрисовки.
  const marks = groups.flat();

  // Маска печати — по одной рамке на каждую метку (все линии группы вместе).
  const masks = [];
  if (settings.maskEnabled) {
    const width = num(settings.maskWidth, 6) * PT_PER_MM;
    for (const group of groups) {
      const points = group.flat();
      const xs = points.map(([x]) => x);
      const ys = points.map(([, y]) => y);
      masks.push([
        [Math.min(...xs) - width, Math.min(...ys) - width],
        [Math.max(...xs) + width, Math.min(...ys) - width],
        [Math.max(...xs) + width, Math.max(...ys) + width],
        [Math.min(...xs) - width, Math.max(...ys) + width],
      ]);
    }
  }

  return { marks, trims, masks, frame, stepActual, spanLength, bounds: [bx0, by0, bx1, by1] };
}

/** Габарит всей картинки, чтобы вписать её в предпросмотр. */
export function marksBounds(result) {
  if (!result) return null;
  const points = [];
  for (const shape of result.marks) points.push(...shape);
  for (const line of result.trims) points.push(...line);
  for (const shape of result.masks) points.push(...shape);
  if (!points.length) return null;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// Code 128: последовательности ширины штрихов и пробелов (в модулях), 0…106.
const CODE128 = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

const BARCODE_MODULE_MM = 0.25;

/** Штрих-код Code 128 (набор B): возвращает залитые прямоугольники в пунктах. */
export function buildBarcode(rect, settings = {}) {
  if (!settings?.barcode) return [];
  if (!Array.isArray(rect) || rect.length !== 4) return [];

  const text = (String(settings.barcodeNote || "").trim() || "VECTORCUT").slice(0, 35);
  const values = [104];
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code < 32 || code > 126) continue;
    values.push(code - 32);
  }
  let checksum = values[0];
  for (let i = 1; i < values.length; i += 1) checksum += values[i] * i;
  values.push(checksum % 103, 106);

  const moduleWidth = BARCODE_MODULE_MM * PT_PER_MM;
  const height = Math.max(2, num(settings.barcodeLength, 8)) * PT_PER_MM;
  const inset = num(settings.margin, 10) * PT_PER_MM;
  const shiftY = num(settings.barcodeY, 0) * PT_PER_MM;

  const patterns = values.map((value) => CODE128[value] || CODE128[0]);
  const width = patterns.reduce(
    (total, pattern) => total + pattern.split("").reduce((sum, digit) => sum + Number(digit), 0) * moduleWidth,
    0,
  );

  // Штрихи прижаты к нижнему краю листа (y в документе растёт вниз).
  const bottom = rect[3] - inset - shiftY;
  const left = rect[0] + inset;
  const right = rect[2] - inset;

  const boxes = [];
  const draw = (startX) => {
    let x = startX;
    for (const pattern of patterns) {
      for (let i = 0; i < pattern.length; i += 1) {
        const barWidth = Number(pattern[i]) * moduleWidth;
        if (i % 2 === 0 && barWidth > 0) {
          boxes.push([
            [x, bottom - height],
            [x + barWidth, bottom - height],
            [x + barWidth, bottom],
            [x, bottom],
          ]);
        }
        x += barWidth;
      }
    }
  };

  const placement = String(settings.barcodePlacement || "Оба края");
  if (placement === "Слева" || placement === "Оба края") {
    if (left + width <= right) draw(left);
  }
  if (placement === "Справа" || placement === "Оба края") {
    draw(right - width);
  }
  return boxes;
}