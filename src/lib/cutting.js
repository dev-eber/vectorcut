/**
 * VectorCut — расчёт задания резки.
 *
 * Внутри всё в миллиметрах: разбор HP-GL (0.025 мм на единицу), раскладка,
 * тайлинг, сборка потока GP-GL/HP-GL для плоттера.
 */

export const HU_PER_MM = 40; // HP-GL: 40 единиц на миллиметр
export const PT_PER_MM = 2.834645669;

/** Шаг команды FC (смещение ножа): приходит в 0.025 мм на единицу. */
const FC_UNIT_MM = 0.025;

/** «Начало» → оси: vx = left|center|right, vy = bottom|center|top. */
export function anchorAxes(origin) {
  const a = String(origin || "");
  const vx = /прав/i.test(a) ? "right" : /лев/i.test(a) ? "left" : "center";
  const vy = /верх/i.test(a) ? "top" : /нижн/i.test(a) ? "bottom" : "center";
  return { vx, vy };
}

/** Обратное к anchorAxes: оси → строка «Начало». */
export function anchorFromAxes(vx, vy) {
  if (vx === "center" && vy === "center") return "Центр";
  const v = vy === "top" ? "Верхний" : vy === "bottom" ? "Нижний" : "Центр";
  const h = vx === "right" ? "правый" : vx === "left" ? "левый" : "центр";
  return `${v} ${h}`;
}

/** Смещение в мм → значение параметра FC. */
function fcUnits(offsetMm) {
  return Math.round(Number(offsetMm) / FC_UNIT_MM);
}

/** Разбор HP-GL от экспортёра VectorCraft. Координаты — в миллиметрах. */
export function parseHpgl(text) {
  const pens = {};
  const order = [];
  let pen = 1;
  let cur = null;
  let pos = [0, 0];

  for (const chunk of text.split(";")) {
    const c = chunk.trim();
    if (!c) continue;
    const m = /^([A-Za-z]+)(.*)$/.exec(c);
    if (!m) continue;
    const cmd = m[1].toUpperCase();
    const nums = m[2]
      ? m[2].split(",").map((s) => parseFloat(s)).filter((n) => !Number.isNaN(n))
      : [];

    if (cmd === "SP") {
      pen = nums.length ? Math.round(nums[0]) : 1;
      if (!pens[pen]) {
        pens[pen] = [];
        order.push(pen);
      }
      continue;
    }
    if (cmd === "PU" || cmd === "PA") {
      if (nums.length >= 2) {
        pos = [nums[0] / HU_PER_MM, nums[1] / HU_PER_MM];
        cur = [pos];
        if (!pens[pen]) {
          pens[pen] = [];
          order.push(pen);
        }
        pens[pen].push(cur);
      } else {
        cur = null;
      }
      continue;
    }
    if (cmd === "PD") {
      if (nums.length >= 2) {
        if (!pens[pen]) {
          pens[pen] = [];
          order.push(pen);
        }
        if (!cur) {
          cur = [pos];
          pens[pen].push(cur);
        }
        for (let k = 0; k + 1 < nums.length; k += 2) {
          pos = [nums[k] / HU_PER_MM, nums[k + 1] / HU_PER_MM];
          cur.push(pos);
        }
      }
    }
  }
  return { pens, order };
}

export function boundsOf(paths) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const path of paths) {
    for (const [x, y] of path.pts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, w: 0, h: 0 };
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function rotatePoint([x, y], rot) {
  if (rot === 90) return [-y, x];
  if (rot === 180) return [-x, -y];
  if (rot === 270) return [y, -x];
  return [x, y];
}

function condOf(pen, conditions) {
  return conditions && conditions[pen - 1] ? conditions[pen - 1] : null;
}

/** Раскладка: масштаб, поворот, зеркало, привязка к точке старта. */
export function layoutPaths(parsed, cfg) {
  const all = [];
  for (const pen of parsed.order) {
    for (const pts of parsed.pens[pen]) all.push({ pen, pts });
  }
  const b = boundsOf(all);
  if (!all.length) return { paths: [], w: 0, h: 0, bounds: b };

  let scale = cfg.scale / 100;
  if (cfg.scaleMode === "Вписать") {
    const sx = ((cfg.mediaWidth - 10) / (b.w || 1)) * 100 / 100;
    const sy = ((cfg.mediaLength - 10) / (b.h || 1)) * 100 / 100;
    scale = Math.min(sx, sy);
  }

  const rot = ((cfg.rotate % 360) + 360) % 360;
  const out = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for (const item of all) {
    const pts = item.pts.map(([x, y]) => {
      let p = rotatePoint([(x - b.minX) * scale, (y - b.minY) * scale], rot);
      if (cfg.mirror) p = [-p[0], p[1]];
      if (cfg.mirrorV) p = [p[0], -p[1]];
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
      return p;
    });
    out.push({ pen: item.pen, cond: condOf(item.pen, cfg.penConds), pts });
  }

  // Начало: независимо по вертикали (Снизу/Центр/Сверху) и горизонтали
  // (Слева/Центр/Справа). Строка вида «Нижний правый», «Центр», «Верхний центр».
  const { vx, vy } = anchorAxes(cfg.origin);
  const tx0 = vx === "right" ? -maxX : vx === "left" ? -minX : -(minX + maxX) / 2;
  const ty0 = vy === "top" ? -maxY : vy === "bottom" ? -minY : -(minY + maxY) / 2;
  const tx = tx0 + cfg.posX;
  const ty = ty0 + cfg.posY;

  for (const path of out) {
    path.pts = path.pts.map(([x, y]) => [x + tx, y + ty]);
  }

  const res = { paths: out, w: maxX - minX, h: maxY - minY };
  if (cfg.overcutStart > 0 || cfg.overcutEnd > 0) {
    overcutPaths(res.paths, cfg.overcutStart || 0, cfg.overcutEnd || 0);
  }
  return res;
}

/**
 * Перерез в начале и в конце, как `FF a,b` у плоттера (0…9 по 0.1 мм).
 * Работает по замкнутому контуру: начало и конец у него — одна точка (шов).
 * «Конец» продлевает рез за шов по последнему сегменту, «начало» добавляет
 * такой же заход перед швом по первому сегменту.
 */
function overcutPaths(paths, start, end) {
  for (const path of paths) {
    const pts = path.pts;
    if (pts.length < 3) continue;
    const a = pts[0];
    const b = pts[pts.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.03) continue; // не замкнут

    if (end > 0) {
      const p0 = pts[pts.length - 2];
      const ux = b[0] - p0[0];
      const uy = b[1] - p0[1];
      const len = Math.hypot(ux, uy) || 1;
      pts.push([b[0] + (ux / len) * end, b[1] + (uy / len) * end]);
    }

    if (start > 0) {
      const p1 = pts[1];
      const ux = p1[0] - a[0];
      const uy = p1[1] - a[1];
      const len = Math.hypot(ux, uy) || 1;
      pts.unshift([a[0] - (ux / len) * start, a[1] - (uy / len) * start]);
    }
  }
}

/**
 * Выбраковка: рамка вокруг группы копий, линии между панелями и разделители
 * внутри панелей. Считаем по габаритам уже расставленных копий.
 */
function addWeedGrid(paths, cfg) {
  if (!paths.length) return;
  const b = boundsOf(paths);
  const m = Number(cfg.weedMargin) || 0;
  const pen = paths[0].pen;
  const cond = paths[0].cond;
  const push = (pts) => paths.push({ pen, cond, pts });

  const cx = Math.max(1, Math.round(cfg.copiesX));
  const cy = Math.max(1, Math.round(cfg.copiesY));
  const gapX = Number(cfg.gapX) || 0;
  const gapY = Number(cfg.gapY) || 0;

  const l = b.minX - m;
  const r = b.maxX + m;
  const bo = b.minY - m;
  const to = b.maxY + m;

  if (cfg.weedBorder) {
    push([[l, bo], [r, bo], [r, to], [l, to], [l, bo]]);
  }

  const cellW = (b.maxX - b.minX - (cx - 1) * gapX) / cx;
  const cellH = (b.maxY - b.minY - (cy - 1) * gapY) / cy;

  if (cfg.weedLinesH) {
    for (let i = 1; i < cy; i += 1) {
      const y = b.minY + i * (cellH + gapY) - gapY / 2;
      push([[l, y], [r, y]]);
    }
  }
  if (cfg.weedLinesV) {
    for (let i = 1; i < cx; i += 1) {
      const x = b.minX + i * (cellW + gapX) - gapX / 2;
      push([[x, bo], [x, to]]);
    }
  }
  if (cfg.weedSepsH) {
    for (let j = 0; j < cy; j += 1) {
      const y = b.minY + j * (cellH + gapY) + cellH / 2;
      push([[l, y], [r, y]]);
    }
  }
  if (cfg.weedSepsV) {
    for (let i = 0; i < cx; i += 1) {
      const x = b.minX + i * (cellW + gapX) + cellW / 2;
      push([[x, bo], [x, to]]);
    }
  }
}

/**
 * Копии по сетке. Растут внутрь материала от выбранного «Начала»: при начале
 * справа копии уходят влево, при начале сверху — вниз, при центре — симметрично
 * в обе стороны, чтобы группа осталась на листе.
 */
export function placeCopies(laid, cfg) {
  const cx = Math.max(1, Math.round(cfg.copiesX));
  const cy = Math.max(1, Math.round(cfg.copiesY));
  const { vx, vy } = anchorAxes(cfg.origin);
  const stepX = laid.w + (Number(cfg.gapX) || 0);
  const stepY = laid.h + (Number(cfg.gapY) || 0);

  const offset = (i, count, step, dir) => {
    if (dir === "negative") return -i * step;
    if (dir === "center") return (i - (count - 1) / 2) * step;
    return i * step;
  };

  const dirX = vx === "right" ? "negative" : vx === "center" ? "center" : "positive";
  const dirY = vy === "top" ? "negative" : vy === "center" ? "center" : "positive";

  const out = [];
  for (let y = 0; y < cy; y++) {
    for (let x = 0; x < cx; x++) {
      const dx = offset(x, cx, stepX, dirX);
      const dy = offset(y, cy, stepY, dirY);
      for (const path of laid.paths) {
        out.push({
          pen: path.pen,
          cond: path.cond,
          pts: path.pts.map(([px, py]) => [px + dx, py + dy]),
        });
      }
    }
  }
  return out;
}

function clipSegment(x0, y0, x1, y1, r) {
  const dx = x1 - x0, dy = y1 - y0;
  let t0 = 0, t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x0 - r[0], r[2] - x0, y0 - r[1], r[3] - y0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return null;
      continue;
    }
    const t = q[i] / p[i];
    if (p[i] < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy, t0, t1];
}

function clipPolyline(pts, rect) {
  const runs = [];
  let cur = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const seg = clipSegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], rect);
    if (!seg) {
      if (cur && cur.length > 1) runs.push(cur);
      cur = null;
      continue;
    }
    const a = [seg[0], seg[1]];
    const b = [seg[2], seg[3]];
    if (!cur) {
      cur = [a, b];
    } else {
      const last = cur[cur.length - 1];
      if (Math.hypot(last[0] - a[0], last[1] - a[1]) > 0.0001) {
        if (cur.length > 1) runs.push(cur);
        cur = [a, b];
      } else {
        cur.push(b);
      }
    }
    if (seg[5] < 1) {
      runs.push(cur);
      cur = null;
    }
  }
  if (cur && cur.length > 1) runs.push(cur);
  return runs;
}

/** Полосы: режем на всю ширину, между полосами подача материала. */
export function splitBands(paths, cfg) {
  if (!cfg.tiling) return [{ paths, dy: 0 }];
  const b = boundsOf(paths);
  const step = Math.max(1, cfg.tileH - cfg.tileOverlap);
  const rows = Math.max(1, Math.ceil((b.h - cfg.tileOverlap) / step));
  const bands = [];
  for (let r = 0; r < rows; r++) {
    const y0 = b.minY + r * step;
    const rect = [b.minX, y0, b.maxX, y0 + cfg.tileH];
    const out = [];
    for (const path of paths) {
      for (const run of clipPolyline(path.pts, rect)) {
        out.push({ pen: path.pen, cond: path.cond, pts: run });
      }
    }
    bands.push({ paths: out, dy: -y0, rect });
  }
  return bands;
}

/** Сборка потока команд. */
export function buildPayload(bands, cfg) {
  const isGpgl = cfg.protocol === "gpgl";
  const parts = [];
  if (!isGpgl) parts.push("IN;");

  if (cfg.advanceBefore > 0) {
    parts.push(isGpgl ? `F${Math.round(cfg.advanceBefore / cfg.stepMm)}` : `PG${Math.round(cfg.advanceBefore * HU_PER_MM)};`);
  }

  let started = false;
  bands.forEach((band, index) => {
    if (index > 0 && cfg.tileAdvance) {
      parts.push(isGpgl ? `F${Math.round(cfg.tileH / cfg.stepMm)}` : `PG${Math.round(cfg.tileH * HU_PER_MM)};`);
    }
    let lastPen = null;
    for (const path of band.paths) {
      const dx = 0, dy = band.dy || 0;
      if (path.pen !== lastPen) {
        const speed = path.cond ? path.cond.speed : cfg.speed;
        const force = path.cond ? path.cond.force : cfg.force;
        if (isGpgl) {
          if (!started) {
            parts.push("J1");
            started = true;
          }
          parts.push(`!${100 + Math.round(speed)}`);
          parts.push(`*${Math.round(cfg.accel)},${Math.round(force)}`);
          if (cfg.offset > 0) parts.push(`FC${fcUnits(cfg.offset)},0`);
        } else {
          parts.push(`SP${path.pen};`);
          parts.push(`VS${Math.round(speed)};`);
          parts.push(`FS${Math.round(force)};`);
          parts.push(`AS${Math.round(cfg.accel)};`);
          if (cfg.offset > 0) parts.push(`FC${fcUnits(cfg.offset)},0;`);
        }
        lastPen = path.pen;
      }
      const pts = path.pts;
      if (isGpgl) {
        const k = 1 / cfg.stepMm;
        parts.push(`M${Math.round(pts[0][0] * k)},${Math.round((pts[0][1] + dy) * k)}`);
        if (pts.length > 1) {
          const buf = [];
          for (let j = 1; j < pts.length; j++) {
            buf.push(`${Math.round(pts[j][0] * k)},${Math.round((pts[j][1] + dy) * k)}`);
          }
          parts.push("D" + buf.join(","));
        }
      } else {
        parts.push(`PU${pts[0][0].toFixed(2)},${(pts[0][1] + dy).toFixed(2)};`);
        if (pts.length > 1) {
          const buf = [];
          for (let j = 1; j < pts.length; j++) {
            buf.push(`${pts[j][0].toFixed(2)},${(pts[j][1] + dy).toFixed(2)}`);
          }
          parts.push("PD" + buf.join(",") + ";");
        }
        parts.push("PU;");
      }
    }
  });

  if (cfg.advanceAfter > 0) {
    parts.push(isGpgl ? `F${Math.round(cfg.advanceAfter / cfg.stepMm)}` : `PG${Math.round(cfg.advanceAfter * HU_PER_MM)};`);
  }

  const payload = isGpgl ? parts.join("") + "\x03" : parts.join("");
  return { payload, format: isGpgl ? "gpgl" : "hpgl" };
}

export function estimate(paths, cfg) {
  let lengthMm = 0;
  let points = 0;
  for (const path of paths) {
    points += path.pts.length;
    for (let i = 1; i < path.pts.length; i++) {
      lengthMm += Math.hypot(
        path.pts[i][0] - path.pts[i - 1][0],
        path.pts[i][1] - path.pts[i - 1][1],
      );
    }
  }
  const speeds = (cfg.penConds && cfg.penConds.length ? cfg.penConds.map((p) => p.speed) : [cfg.speed]);
  const slow = Math.min(...speeds.filter((s) => s > 0), cfg.speed || 1);
  const minutes = lengthMm / (slow * 600); // см/с -> мм/мин = speed*600
  return { lengthMm, points, minutes };
}

/** Полный расчёт: HP-GL текст -> задание. */
export function prepare(htmlText, cfg) {
  const parsed = parseHpgl(htmlText);
  const laid = layoutPaths(parsed, cfg);
  if (!laid.paths.length) throw new Error("в документе нет путей для резки");
  const placed = placeCopies(laid, cfg);
  if (cfg.weedBorder || cfg.weedLinesH || cfg.weedLinesV || cfg.weedSepsH || cfg.weedSepsV) {
    addWeedGrid(placed, cfg);
  }
  const bands = splitBands(placed, cfg);
  const { payload, format } = buildPayload(bands, cfg);
  const { lengthMm, points, minutes } = estimate(bands.flatMap((b) => b.paths), cfg);
  return { laid, placed, bands, payload, format, lengthMm, points, minutes,
           paths: placed.length, width: laid.w, height: laid.h };
}
