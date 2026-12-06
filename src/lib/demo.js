/** Демо-геометрия (HP-GL, единицы 0.025 мм), пока не подключён VectorCraft. */

const HU = 40; // единиц на мм

function star(cx, cy, r1, r2, points) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function circle(cx, cy, r, steps = 72) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI * 2 * i) / steps;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function toHpgl(pts) {
  return pts.map(([x, y]) => `${Math.round(x * HU)},${Math.round(y * HU)}`).join(",");
}

function poly(pts, closed = true) {
  const list = closed ? [...pts, pts[0]] : pts;
  return `PU${toHpgl([list[0]])};PD${toHpgl(list.slice(1))};PU;`;
}

const s = star(50, 40, 30, 12, 5);
const c = circle(115, 40, 22);
const ring = circle(50, 100, 26);
const square = [
  [100, 78],
  [140, 78],
  [140, 118],
  [100, 118],
];

export const DEMO_HPGL =
  "IN;" +
  "SP1;" +
  poly(s) +
  poly(c) +
  poly(ring) +
  poly(square) +
  "SP0;";

export const DEMO_INFO = { width: 160, height: 130 };
