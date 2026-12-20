import type { scenes } from "./edition";
export type Painting = (typeof scenes)[number];
type Ink = CanvasRenderingContext2D;
type Scene = Painting["id"];

const { sin, cos, PI } = Math;
const turn = 2 * PI;
const sat = (x: number) => Math.min(1, Math.max(0, x));
const cycle = (t: number) => t - Math.floor(t);
const fade = (t: number) => sat(t * 8) * sat((1 - t) * 5);

// Paths use local coordinates. Each wing pivots separately around the thorax.
const wing = new Path2D(
  "M0 2 Q3 -9 17 -14 C24 -17 16 -3 11 0 Q17 5 10 10 L9 9 Q4 13 0 2Z",
);
const amber = new Path2D(
  "M1 0 Q7 -10 16 -11 L13 -6 15 -7 10 -1 3 1 10 1 Q14 6 8 8 L4 6Z",
);
const vein = new Path2D("M1 2 10 -5 5 0 12 -2 2 2 9 5 3 4 6 8Z");
const leaf = new Path2D("M-11 1Q-3 -10 13 -3 Q4 7 -11 1");
const fishBody = new Path2D(
  "M20 0 Q10 -10 -12 -1 L-23 -6 Q-18 0 -23 7 L-12 2 Q8 10 20 0",
);
const silver = new Path2D("M18 0 Q10 -4 -8 -1 L-15 0 Q2 5 18 0");
const flight = new Path2D("M4 1 Q6 -13 -12 -23 Q-4 -12 -8 -6 L-5 -7 -4 2Z");
const feather = new Path2D("M1 1 Q3 -10 -9 -19 Q-4 -9 -3 1Z");
const bird = new Path2D(
  "M-2 -1 Q3 -5 8 -1 L13 0 7 1 Q5 5 -1 3 L-16 8 -8 1 -17 -3Z",
);
const silk = new Path2D(
  "M-10 13 Q-18 -6 -14 -17 Q0 -22 14 -17 Q18 -6 10 13 L6 16 H-6Z",
);

function dab(c: Ink, path: Path2D, fill: string | CanvasGradient) {
  c.fillStyle = fill;
  c.fill(path);
}

function glow(c: Ink, x: number, y: number, r: number, color: string) {
  const wash = c.createRadialGradient(x, y, 0, x, y, r);
  wash.addColorStop(0, color);
  wash.addColorStop(1, color.slice(0, 7) + "00");
  c.fillStyle = wash;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

function oval(c: Ink, x: number, y: number, w: number, h: number, ink: string) {
  c.fillStyle = ink;
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, turn);
  c.fill();
}

function butterfly(c: Ink, phase: number) {
  c.rotate(0.32 * sin(phase * 0.27));
  for (const side of [-1, 1]) {
    c.save();
    const beat = sin(phase + 0.19 * side);
    c.transform(
      side * (0.65 + 0.36 * beat),
      0.26 * cos(phase) * side,
      0.09,
      1,
      0,
      0,
    );
    dab(c, wing, "#85230a");
    dab(c, amber, "#ff8513");
    dab(c, vein, "#e74505");
    oval(c, 16, -11, 1.6, 0.85, "#fff5aa");
    oval(c, 11, -8, 1, 0.6, "#ffdd86");
    oval(c, 10, 5, 1.3, 1, "#ffe157");
    oval(c, 7, 7, 1, 0.6, "#fffac5");
    c.restore();
  }
  oval(c, 0, 1, 1.2, 6, "#421b12");
  c.lineWidth = 0.7;
  c.strokeStyle = "#471a09";
  c.beginPath();
  c.moveTo(-4, -9);
  c.quadraticCurveTo(0, -7, 0, -3);
  c.quadraticCurveTo(0, -7, 4, -9);
  c.stroke();
}

function swim(c: Ink, phase: number, gold: boolean) {
  c.transform(1, 0.06 * sin(phase), 0, 1 + 0.21 * cos(phase), 0, 0);
  dab(c, fishBody, gold ? "#ffbf32" : "#bdf6ff");
  dab(c, silver, "#fffbe6");
  oval(c, 14, -0.6, 1, 1, "#195077");
}
function swallow(c: Ink, phase: number) {
  const flap = sin(phase);
  for (const side of [-1, 1]) {
    c.save();
    c.transform(1, 0, side * 0.22, side * 0.34 + flap * 0.85, 0, 0);
    dab(c, flight, "#fff2c2");
    dab(c, feather, "#ffc269");
    c.restore();
  }
  dab(c, bird, "#fff9e0");
}
function lantern(c: Ink, phase: number) {
  c.rotate(0.11 * sin(phase));
  glow(c, 0, 0, 42, "#ff9e2ccc");
  const paper = c.createLinearGradient(0, -20, 0, 16);
  paper.addColorStop(0, "#ff6636");
  paper.addColorStop(0.6, "#ffb630");
  paper.addColorStop(1, "#fff6a6");
  dab(c, silk, paper);
  c.strokeStyle = "#a839155e";
  c.lineWidth = 0.8;
  for (const k of [-1, 1]) {
    c.beginPath();
    c.moveTo(k * 8, -18);
    c.quadraticCurveTo(k * 10, -4, k * 5, 16);
    c.stroke();
  }
  oval(c, 0, 15, 7, 1.6, "#8d4214");
  oval(c, 0, 9, 3, 4 + sin(phase * 3), "#fffddd");
}

function motif(
  c: Ink,
  scene: Scene,
  x: number,
  y: number,
  angle: number,
  scale: number,
  phase: number,
  gold = false,
) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scale, scale);
  if (scene === "summer") butterfly(c, phase * 18);
  if (scene === "sea") swim(c, phase * 9, gold);
  if (scene === "sunset") swallow(c, phase * 8);
  if (scene === "night") lantern(c, phase * 2);
  c.restore();
}

// Layer of light in front of the painted window or the surface of the water.
function light(c: Ink, sea: boolean, t: number, w: number, h: number) {
  const x = w * (0.81 + 0.05 * sin(0.42 * t));
  c.save();
  c.globalCompositeOperation = "lighter";
  for (let i = 0; i < 6; i++) {
    c.save();
    c.translate(x + w * (i - 2) * 0.051, 0);
    c.rotate(0.18 + i * 0.093 + 0.07 * sin(t * 0.72 + i));
    const width = w * (0.018 + 0.01 * cos(i * 5));
    const ray = c.createLinearGradient(0, 0, 0, h * 0.91);
    ray.addColorStop(0, sea ? "#93ebff" : "#fff6a2");
    ray.addColorStop(1, sea ? "#93ebff00" : "#fff6a200");
    c.globalAlpha = (sea ? 0.17 : 0.1) + 0.055 * sin(i + t * 1.5);
    c.fillStyle = ray;
    c.beginPath();
    c.moveTo(-width, 0);
    c.lineTo(width, 0);
    c.lineTo(width * 2, h);
    c.lineTo(-width * 2, h);
    c.fill();
    c.restore();
  }
  c.globalAlpha = 0.21 + 0.09 * sin(t * 1.7);
  glow(c, x, h * 0.18, Math.min(w, h) * 0.42, sea ? "#bcffff" : "#fff98c");
  c.restore();
}

// Anchors use fractions of the original painting. Recover its visible crop
// from object-fit:cover on resize, not from viewport width on every frame.
type Crop = { left: number; top: number; width: number; height: number };
function firelight(c: Ink, t: number, crop: Crop) {
  // Mirror the cottage window in short, wind-blown strokes on the water.
  const scale = crop.height / 9,
    x = crop.left + crop.width * 0.73;
  const horizon = crop.top + crop.height * 0.55;
  c.save();
  c.globalCompositeOperation = "lighter";
  c.globalAlpha = 0.54 + 0.22 * sin(t * 2.4);
  glow(c, x, crop.top + crop.height * 0.453, scale * 1.2, "#ffc136");
  glow(
    c,
    crop.left + crop.width * 0.957,
    crop.top + crop.height * 0.37,
    scale * (1.4 + 0.15 * sin(t * 5)),
    "#ffb330",
  );
  for (let i = 0; i < 45; i++) {
    const p = cycle(i * 0.618 + t * 0.023),
      f = t * 2.6 + i * 17.6;
    c.globalAlpha = (0.49 + 0.44 * sin(f)) * fade(p);
    oval(
      c,
      x + scale * (0.26 + p * 0.98) * sin(i * 43 + 0.34 * t),
      horizon + 3.25 * p * scale,
      scale * (0.03 + 0.21 * p) * (0.93 + 0.3 * cos(f)),
      0.6 + 1.32 * p,
      "#ffc755",
    );
  }
  c.restore();
}

// A tapered stroke sketches the path of a breeze from the spine of the book.
// The moving interval along the curve gives it a leading edge and a thin tail.
function breeze(c: Ink, t: number, crop: Crop) {
  const progress = cycle(t / 8 + 0.045) * 1.65;
  if (progress > 1.34) return;
  c.save();
  c.translate(crop.left, crop.top);
  c.scale(crop.width / 1600, crop.height / 900);
  c.globalCompositeOperation = "lighter";
  const sweep = (u: number, j: number) => {
    const angle = turn * u;
    return [
      980 + 370 * u - 154 * sin(angle),
      668 -
        620 * u +
        74 * sin(angle + 1.75) * sin(PI * u) +
        15 * sin(8 * u + j) * j +
        11 * cos(3 * t + angle),
    ];
  };
  for (let i = 0; i < 3; i++) {
    const end = progress - 0.027 * i;
    const length = 0.35 - 0.042 * i;
    for (let j = 0; j < 34; j++) {
      const u = end - (length * j) / 34;
      if (u < 0 || u > 1) continue;
      const [x, y] = sweep(u, i),
        [px, py] = sweep(u - length / 32, i);
      c.globalAlpha = fade(u) * (0.74 - i * 0.18) * sin((PI * j) / 34);
      c.lineWidth = 1 + (1 - j / 34) * 1.6;
      c.strokeStyle = "#ffe5a5";
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(px, py);
      c.stroke();
      if ((j + i) % 5 === 0)
        oval(c, x + 13 * cos(j * 7 + i), y + 26 * sin(j + i), 2, 1, "#fff6bc");
    }
  }
  if (progress < 1) {
    const [x, y] = sweep(progress, 0);
    c.globalAlpha = fade(progress);
    glow(c, x, y, 26, "#ffd665");
  }
  c.restore();
}

function air(c: Ink, scene: Scene, t: number, w: number, h: number) {
  c.save();
  for (let i = 0; i < (w < 600 ? 38 : 76); i++) {
    const phase = i * 19.73,
      tick = t * (0.023 + 0.029 * cycle(phase));
    const v = cycle(i * 0.751 - tick),
      u = cycle(i * 0.618 + tick * (scene === "sea" ? 0.12 : -0.37));
    const x = w * u + 13 * sin(1.6 * t + phase),
      y = h * v + 9 * sin(t + phase);
    const size = 1 + 1.35 * cos(phase) ** 4;
    c.globalAlpha =
      fade(v) * (0.48 + 0.4 * sin(phase + 1.7 * t)) * sat((u - 0.18) * 4);
    if (scene === "sea" && i % 3 === 0) {
      const r = 1.9 * size;
      c.strokeStyle = "#d1fbffab";
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(x, y, r, 0, turn);
      c.stroke();
      oval(c, x - r * 0.37, y - r * 0.45, r * 0.33, r * 0.21, "#f5fffe");
    } else {
      if (i % 4 === 0)
        glow(c, x, y, size * 5, scene === "sea" ? "#8cfffa92" : "#ffd336cf");
      oval(
        c,
        x,
        y,
        size * 0.8,
        size * 0.9,
        scene === "sea" ? "#c5f7ff" : "#fff6ae",
      );
    }
  }
  c.restore();
}

function foliage(c: Ink, t: number, w: number, h: number) {
  for (let i = 0; i < 7; ++i) {
    const v = cycle(t * (0.059 + i * 0.003) + i * 0.33),
      a = sin(t * 1.7 + i * 3);
    c.save();
    c.translate(w * (0.99 - i * 0.061 - 0.25 * v) + 39 * a, h * v * 0.78);
    c.rotate(0.7 * a + 0.5 * sin(i + t * 2));
    const s = 0.56 + (i % 3) * 0.32;
    c.scale(s, s * (0.1 + 0.9 * cos(t * 2 + i)));
    c.globalAlpha = 0.9 * fade(v);
    dab(c, leaf, i % 2 ? "#b9cf29" : "#fff068");
    c.strokeStyle = "#66782193";
    c.lineWidth = 0.6;
    c.beginPath();
    c.moveTo(-11, 1);
    c.lineTo(9, -2);
    c.stroke();
    c.restore();
  }
}

type Perch = { x: number; y: number; weight: number };
function drift(
  c: Ink,
  scene: Scene,
  t: number,
  w: number,
  h: number,
  perch: Perch,
) {
  if (scene === "summer") {
    foliage(c, t, w, h);
    const a = 0.7 * t;
    const x = w * (0.69 + 0.135 * sin(a) + 0.034 * cos(t * 2)),
      y = h * (0.4 + 0.16 * sin(a * 1.64) + 0.027 * cos(t * 3));
    const dx = (perch.x * w + 32 * cos(2 * t) - x) * perch.weight;
    const dy = (perch.y * h - 27 + 16 * sin(3.7 * t) - y) * perch.weight;
    motif(
      c,
      scene,
      x + dx,
      y + dy,
      0.75 * cos(a) - 0.45,
      0.99 + 0.23 * cos(a),
      t,
    );
    return;
  }
  for (let i = 0; i < (scene === "sea" ? 9 : 3); i++) {
    c.save();
    const p = cycle(
      t * 0.057 + (i % 3) * 0.047 + Math.floor(i / 3) * 0.33 + 0.31,
    );
    c.globalAlpha = fade(p) * 0.9;
    if (scene === "night") {
      motif(
        c,
        scene,
        w * (0.57 + 0.11 * i) + 28 * sin(i + t * 0.68),
        h * (0.56 - p * 0.5),
        0,
        0.4 - 0.27 * p,
        t + i,
      );
    } else {
      const y =
        h * (0.45 - 0.28 * p + 0.05 * sin(i * 22) + 0.035 * sin(p * 10)) +
        5 * cos(2 * t + i);
      motif(
        c,
        scene,
        w * (0.36 + 0.69 * p),
        y,
        -0.36 + 0.2 * cos(p * 10),
        0.48 + 0.14 * sin(i * 7),
        t + i * 0.18,
        i === 2,
      );
    }
    c.restore();
  }
}

// An encounter stays anchored to the tap even when the visitor scrolls.
type Encounter = { x: number; y: number; born: number; seed: number };
function encounter(
  c: Ink,
  scene: Scene,
  e: Encounter,
  t: number,
  w: number,
  h: number,
) {
  const age = t - e.born,
    x = w * e.x,
    y = h * e.y;
  const dir = e.x > 0.66 ? -1 : 1,
    up = e.y < 0.26 ? 1 : -1;
  const gold = scene === "night" || scene === "summer";
  c.save();
  const pulse = sat(age * 1.5);
  c.globalAlpha = (1 - pulse) ** 2;
  glow(c, x, y, 82, gold ? "#ffdf79" : "#eefbff");
  for (let j = 0; j < 18; j++) {
    const a = j * 2.4,
      r = (10 + pulse * 103) * (0.75 + 0.33 * sin(phaseOf(j)));
    oval(
      c,
      x + r * cos(a),
      y + r * sin(a) - 21 * pulse,
      1.8,
      2.6,
      gold ? "#ffe07a" : "#e6fffc",
    );
  }
  if (scene === "sea" && pulse < 1) {
    c.lineWidth = 1.4;
    c.strokeStyle = "#b9fbff";
    c.globalAlpha = 1 - pulse;
    c.beginPath();
    c.ellipse(x, y, 12 + 80 * pulse, 7 + 40 * pulse, -0.16, 0, turn);
    c.stroke();
  }
  const n = { summer: 3, sea: 7, sunset: 4, night: 1 }[scene];
  for (let i = 0; i < n; i++) {
    const p = (age - i * 0.086) / (scene === "night" ? 5.6 : 3.6);
    if (p < 0 || p >= 1) continue;
    const phase = phaseOf(i);
    const span = Math.min(620, w * 0.6) * (i % 2 === 0 ? 1 : 0.64);
    const distance = scene === "night" ? span * 0.23 : span;
    const pathX = (u: number) =>
      x + dir * (distance * u + 26 * sin(u * 11 + phase) * sat(u * 9));
    const pathY = (u: number) =>
      scene === "night"
        ? y - Math.min(y + 26, 410) * u
        : y +
          up * Math.min(360, h * 0.51) * u * (0.6 + 0.21 * (i % 4)) +
          sin(u * 10 + phase) * 37 * sat(u * 5);
    const cx = pathX(p),
      cy = pathY(p);
    if (i === 0) {
      for (let k = 1; k < 20; k++) {
        const q = p - k * 0.006;
        if (q < 0) break;
        const px = pathX(q),
          py = pathY(q);
        c.globalAlpha = 0.85 * (1 - k / 20) * fade(p);
        oval(
          c,
          px + 0.65 * k * sin(k * 81),
          py + 0.75 * k * cos(k * 14),
          2 - k * 0.07,
          1.3,
          scene === "sea" ? "#bdffff" : "#ffdf6a",
        );
      }
    }
    c.globalAlpha = sat(p * 24) * sat(4 * (1 - p));
    c.save();
    c.translate(cx, cy);
    c.scale(dir, 1);
    const s =
      (i === 0 ? 1.65 : 1.1 + 0.21 * sin(phase)) *
      sat(0.42 + p * 6) *
      (1 - 0.52 * p) *
      (w < 540 ? 0.81 : 1);
    const angle =
      scene === "night"
        ? 0
        : (scene === "summer" ? 0.9 : 0) +
          0.35 * cos(p * 9 + phase) +
          0.42 * up;
    motif(c, scene, 0, 0, angle, s, age + i * 0.31, i === 0 || i === 4);
    c.restore();
  }
  c.restore();
  function phaseOf(j: number) {
    return e.seed + j * 2.36;
  }
}

export function paintScene(canvas: HTMLCanvasElement, scene: Scene) {
  const c = canvas.getContext("2d");
  if (!c) return;
  let w = 0,
    h = 0,
    elapsed = 0,
    last = 0,
    frame = 0,
    visible = false;
  let taps: Encounter[] = [];
  const perch = { x: 0.69, y: 0.4, weight: 0 };
  let pointer: { x: number; y: number } | undefined;
  let crop: Crop = { left: 0, top: 0, width: 0, height: 0 };
  const image = canvas.parentElement!.querySelector(".currentArt")!;
  const resize = new ResizeObserver(() => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    if (!w || !h) return;
    const [ox, oy] = getComputedStyle(image)
      .objectPosition.split(" ")
      .map((n) => parseFloat(n) / 100);
    const width = Math.max(w, (h * 16) / 9),
      height = (width * 9) / 16;
    crop = { width, height, left: (w - width) * ox, top: (h - height) * oy };
    const ratio = Math.min(
      1.5,
      devicePixelRatio,
      Math.sqrt(1_900_000 / (w * h)),
    );
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  });
  resize.observe(canvas);
  function draw(now: number) {
    frame = requestAnimationFrame(draw);
    if (!w || !h || !c || now - last < 15) return;
    const dt = last ? Math.min(0.07, (now - last) / 1000) : 0;
    elapsed += dt;
    last = now;
    const t = elapsed;
    c.clearRect(0, 0, w, h);
    if (scene === "summer" || scene === "sea")
      light(c, scene === "sea", t, w, h);
    if (scene === "night") firelight(c, t, crop);
    if (scene === "summer") breeze(c, t, crop);
    if (scene === "sunset") {
      c.globalAlpha = 0.4 + 0.12 * sin(t * 2);
      glow(c, w * 0.89, h * 0.21, Math.min(w, h) * 0.39, "#ffbf3c");
      c.globalAlpha = 1;
    }
    air(c, scene, t, w, h);
    if (pointer) {
      const follow = 1 - Math.exp(-dt * 5);
      perch.x += (pointer.x - perch.x) * follow;
      perch.y += (pointer.y - perch.y) * follow;
    }
    perch.weight +=
      ((pointer ? 1 : 0) - perch.weight) * (1 - Math.exp(-dt * 2.75));
    drift(c, scene, t, w, h, perch);
    if (taps.length && t - taps[0].born > 6) taps.shift();
    for (const tap of taps) encounter(c, scene, tap, t, w, h);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = 0;
    if (visible && !document.hidden) frame = requestAnimationFrame(draw);
  }
  const eye = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    canvas.parentElement?.classList.toggle("inView", visible);
    sync();
  });
  eye.observe(canvas);
  document.addEventListener("visibilitychange", sync);
  return {
    follow(point?: { x: number; y: number }) {
      pointer = point;
    },
    wake(x: number, y: number) {
      taps.push({ x, y, born: elapsed, seed: Math.random() * turn });
      if (taps.length > 5) taps.shift();
    },
    dispose() {
      cancelAnimationFrame(frame);
      eye.disconnect();
      resize.disconnect();
      document.removeEventListener("visibilitychange", sync);
      c.clearRect(0, 0, w, h);
    },
  };
}
