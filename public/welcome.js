// @ts-check
// Welcome page: gold flakes rain onto the photo and settle, like the foil on the thank-you card.

const GOLD = ["#c9a13b", "#e8c65a", "#f6dc8a", "#b8862d", "#fff1b8", "#d9b44a"];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const hasError = new URLSearchParams(location.search).has("error");
const ASSET_TIMEOUT_MS = 5000;

/** Positions (x, y, startY) are fractions of the canvas size; size and sway are in CSS pixels.
 * @typedef {{ x: number, y: number, startY: number, delay: number, duration: number,
 *   size: number, angle: number, spin: number, sway: number, color: string,
 *   points: number[], twinkle: number }} Flake */

/** Random number in [min, max). @param {number} min @param {number} max */
const rand = (min, max) => min + Math.random() * (max - min);

/** Irregular blob outline, as radius factors around the centre. */
function blobPoints() {
  const count = 5 + Math.floor(Math.random() * 4);
  return Array.from({ length: count }, () => rand(0.55, 1));
}

/** Resting height (fraction): dense at the top, thinning out downwards (like the card). */
function restingY() {
  return Math.pow(Math.random(), 2.2) * 0.85;
}

/** @param {number} area canvas area in CSS pixels */
function createFlakes(area) {
  const count = Math.min(Math.round(area / 900), 1500);
  return Array.from({ length: count }, () => {
    const y = restingY();
    const big = Math.random() < 0.12;
    return {
      x: Math.random(),
      y,
      startY: y - rand(0.4, 1.1),
      delay: rand(0, 1600),
      duration: rand(1400, 2600),
      size: big ? rand(2.5, 5) : rand(0.6, 2.2),
      angle: rand(0, Math.PI * 2),
      spin: rand(-3, 3),
      sway: rand(-25, 25),
      color: GOLD[Math.floor(Math.random() * GOLD.length)],
      points: blobPoints(),
      twinkle: rand(0, Math.PI * 2),
    };
  });
}

/** Decelerating curve so flakes land softly. @param {number} t */
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Flake} f
 * @param {number} x @param {number} y @param {number} angle @param {number} alpha
 */
function drawFlake(ctx, f, x, y, angle, alpha) {
  const step = (Math.PI * 2) / f.points.length;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = f.color;
  ctx.beginPath();
  f.points.forEach((r, i) => {
    const px = Math.cos(i * step) * r * f.size;
    const py = Math.sin(i * step) * r * f.size;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** @param {HTMLCanvasElement} canvas */
function startGoldRain(canvas) {
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  const start = performance.now();
  let width = 0;
  let height = 0;
  /** @type {Flake[]} */
  let flakes = [];

  // Keep the drawing buffer the same size as the displayed canvas, so flakes are never stretched,
  // even if the layout settles after the animation started.
  function resize() {
    const box = canvas.getBoundingClientRect();
    if (box.width === width && box.height === height) return;
    width = box.width;
    height = box.height;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (flakes.length === 0 && width > 0) flakes = createFlakes(width * height);
  }

  /** @param {number} now */
  function frame(now) {
    resize();
    const elapsed = reducedMotion || hasError ? Infinity : now - start;
    ctx.clearRect(0, 0, width, height);
    for (const f of flakes) {
      const t = Math.min(Math.max((elapsed - f.delay) / f.duration, 0), 1);
      if (t === 0) continue;
      const e = easeOut(t);
      const y = (f.startY + (f.y - f.startY) * e) * height;
      const x = f.x * width + f.sway * (1 - e) * Math.sin(t * Math.PI * 2);
      const angle = f.angle + f.spin * (1 - e);
      // Once landed, flakes catch the light now and then.
      const shimmer = t === 1 ? 0.75 + 0.25 * Math.sin(now / 700 + f.twinkle) : 1;
      drawFlake(ctx, f, x, y, angle, Math.min(t * 3, 1) * shimmer);
    }
    if (!reducedMotion) requestAnimationFrame(frame);
  }

  // Animated frames resize themselves; a static (reduced motion) drawing redraws on resize.
  if (reducedMotion) new ResizeObserver(() => frame(performance.now())).observe(canvas);
  requestAnimationFrame(frame);
}

function init() {
  if (hasError) {
    document.body.classList.add("no-intro");
    /** @type {HTMLElement} */ (document.getElementById("error")).hidden = false;
  }
  const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector(".gold-rain"));
  const photo = /** @type {HTMLImageElement} */ (document.querySelector(".card-photo"));
  // Start only once the photo is decoded and the "Merci" font is loaded, so nothing pops in
  // mid-animation. Never wait more than ASSET_TIMEOUT_MS on a slow connection.
  const ready = Promise.allSettled([
    photo.decode(),
    document.fonts.load('200px "Great Vibes"', "Merci"),
  ]);
  const timeout = new Promise((resolve) => setTimeout(resolve, ASSET_TIMEOUT_MS));
  Promise.race([ready, timeout]).then(() => {
    document.body.classList.add("intro");
    startGoldRain(canvas);
  });
  setUpLogin();
}

/**
 * Logs in without leaving the page, then replaces it with the gallery in the history,
 * so "back" from the gallery leaves the site instead of returning here.
 * Without JavaScript the form still posts normally.
 */
function setUpLogin() {
  const form = /** @type {HTMLFormElement} */ (document.querySelector(".welcome-panel form"));
  const error = /** @type {HTMLElement} */ (document.getElementById("error"));
  const button = /** @type {HTMLButtonElement} */ (form.querySelector("button"));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    error.hidden = true;
    try {
      const response = await fetch(form.action, { method: "POST", body: new FormData(form) });
      // The server answers with a redirect: to "/" on success, back to this page on failure.
      if (new URL(response.url).pathname === "/") {
        location.replace("/");
        return;
      }
      error.hidden = false;
    } catch {
      form.submit();
    } finally {
      button.disabled = false;
    }
  });
}

init();
