// Frame stylizer engine. Every style is a pure function
//   render(ctx, src, p)
// where `src` is the current frame's ImageData at processing resolution
// and `p` holds the live control values. Styles draw the full styled
// frame onto ctx (same size as src). Runs per-frame on video, so pixel
// loops stay simple and allocation-free where possible.
window.HALF = window.HALF || {};

(function (HALF) {
  'use strict';

  // ---- shared scratch buffers (reallocated only when size changes) ----
  const scratch = { w: 0, h: 0, lum: null, noise: null, edge: null };

  function ensureScratch(w, h) {
    if (scratch.w === w && scratch.h === h) return;
    scratch.w = w; scratch.h = h;
    scratch.lum = new Float32Array(w * h);
    scratch.edge = new Float32Array(w * h);
    // Static per-pixel noise: stable across frames so rough edges don't
    // "boil" while a video plays.
    scratch.noise = new Float32Array(w * h);
    let seed = 1234567;
    for (let i = 0; i < w * h; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      scratch.noise[i] = (seed >>> 8) / 16777216;
    }
  }

  function computeLum(src, contrast) {
    const { data } = src;
    const lum = scratch.lum;
    const c = contrast;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      let l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      l = (l - 128) * c + 128;
      lum[p] = l < 0 ? 0 : l > 255 ? 255 : l;
    }
    return lum;
  }

  // Cheap 3x3 sobel magnitude on the luminance buffer.
  function computeEdges(lum, w, h) {
    const e = scratch.edge;
    e.fill(0);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const gx = -lum[p - w - 1] - 2 * lum[p - 1] - lum[p + w - 1]
                 + lum[p - w + 1] + 2 * lum[p + 1] + lum[p + w + 1];
        const gy = -lum[p - w - 1] - 2 * lum[p - w] - lum[p - w + 1]
                 + lum[p + w - 1] + 2 * lum[p + w] + lum[p + w + 1];
        e[p] = Math.hypot(gx, gy);
      }
    }
    return e;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mix(a, b, t) { return a + (b - a) * t; }

  // ---- Ink Sketch (the reference look: rough black brush on red) -----
  // Noise-perturbed threshold gives torn, hand-inked region borders;
  // strong edges are always inked so features stay crisp.
  function inkSketch(ctx, src, p) {
    const { width: w, height: h } = src;
    ensureScratch(w, h);
    const lum = computeLum(src, p.contrast);
    const edges = computeEdges(lum, w, h);
    const noise = scratch.noise;

    const [fr, fg2, fb] = hexToRgb(p.fg);
    const [br, bg2, bb] = hexToRgb(p.bg);
    const out = ctx.createImageData(w, h);
    const d = out.data;

    const thresh = p.threshold * 255;
    const rough = p.roughness * 120;
    const edgeT = mix(400, 120, p.edge); // lower cut → more edges inked

    for (let i = 0, q = 0; q < w * h; q++, i += 4) {
      const wobble = (noise[q] - 0.5) * rough;
      let ink = lum[q] < thresh + wobble;
      if (edges[q] > edgeT) ink = true;
      if (p.invert) ink = !ink;
      if (ink) { d[i] = fr; d[i + 1] = fg2; d[i + 2] = fb; }
      else { d[i] = br; d[i + 1] = bg2; d[i + 2] = bb; }
      d[i + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
  }

  // ---- Halftone: classic print dot grid --------------------------------
  function halftone(ctx, src, p) {
    const { width: w, height: h } = src;
    ensureScratch(w, h);
    const lum = computeLum(src, p.contrast);

    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = p.fg;

    const cell = Math.max(3, Math.round(mix(16, 5, p.dotScale)));
    const maxR = (cell / 2) * 1.15;
    for (let cy = cell / 2; cy < h; cy += cell) {
      for (let cx = cell / 2; cx < w; cx += cell) {
        // average luminance over the cell center region
        const l = lum[(cy | 0) * w + (cx | 0)] / 255;
        let dark = p.invert ? l : 1 - l;
        // threshold acts as dot gain
        dark = Math.pow(dark, mix(1.8, 0.6, p.threshold));
        const r = maxR * dark;
        if (r < 0.35) continue;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // ---- Posterize: duotone luminance ramp in N hard steps ---------------
  function posterize(ctx, src, p) {
    const { width: w, height: h } = src;
    ensureScratch(w, h);
    const lum = computeLum(src, p.contrast);

    const levels = Math.max(2, Math.round(mix(2, 8, p.dotScale)));
    const fgc = hexToRgb(p.fg), bgc = hexToRgb(p.bg);
    const out = ctx.createImageData(w, h);
    const d = out.data;

    for (let i = 0, q = 0; q < w * h; q++, i += 4) {
      let t = lum[q] / 255;
      if (p.invert) t = 1 - t;
      t = Math.round(t * (levels - 1)) / (levels - 1);
      d[i] = mix(fgc[0], bgc[0], t);
      d[i + 1] = mix(fgc[1], bgc[1], t);
      d[i + 2] = mix(fgc[2], bgc[2], t);
      d[i + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
  }

  // ---- Vectorize: contour ink strokes (reuses the ART line-art core) ---
  function vectorize(ctx, src, p) {
    const { width: w, height: h } = src;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, w, h);

    const gray = ART.util.toGrayscale(src);
    // threshold slider drives detail here (like the art app's abstraction)
    const detail = p.threshold;
    const edges = ART.util.cannyEdges(gray, w, h, detail);
    const strokes = ART.trace.buildStrokes(edges, w, h, detail);

    const diag = Math.hypot(w, h);
    const baseW = mix(diag * 0.01, diag * 0.003, detail) * mix(0.6, 1.8, p.dotScale);
    ctx.fillStyle = p.fg;
    strokes.forEach((s, i) => {
      const rand = ART.util.rng(i * 131 + 7);
      ART.trace.drawBrushStroke(ctx, s, baseW * (0.85 + rand() * 0.3), rand);
    });
  }

  // ---- Warhol: 2x2 pop-art grid, each cell its own duotone -------------
  const WARHOL_PALETTES = [
    ['#111111', '#e8332a'], // ink on red (the house preset)
    ['#26308c', '#ffd21f'], // navy on yellow
    ['#d81b60', '#7ee8fa'], // magenta on cyan
    ['#0d7a3f', '#ffb6d9'], // green on pink
  ];

  function warhol(ctx, src, p) {
    const { width: w, height: h } = src;
    ensureScratch(w, h);
    const lum = computeLum(src, p.contrast);
    const out = ctx.createImageData(w, h);
    const d = out.data;
    const hw = w / 2, hh = h / 2;
    const thresh = p.threshold * 255;
    const levels = 3;

    const pals = WARHOL_PALETTES.map(([f, b], idx) =>
      idx === 0 ? [hexToRgb(p.fg), hexToRgb(p.bg)] : [hexToRgb(f), hexToRgb(b)]);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // sample the source at 2x so each quadrant shows the full frame
        const sx = (x % hw) * 2, sy = (y % hh) * 2;
        const q = Math.min(h - 1, sy | 0) * w + Math.min(w - 1, sx | 0);
        const cellIdx = (y < hh ? 0 : 2) + (x < hw ? 0 : 1);
        const [fgc, bgc] = pals[cellIdx];
        let t = lum[q] / 255;
        if (p.invert) t = 1 - t;
        // bias by threshold then quantize
        t = t < thresh / 255 ? t * 0.55 : t;
        t = Math.round(t * (levels - 1)) / (levels - 1);
        const i = (y * w + x) * 4;
        d[i] = mix(fgc[0], bgc[0], t);
        d[i + 1] = mix(fgc[1], bgc[1], t);
        d[i + 2] = mix(fgc[2], bgc[2], t);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(out, 0, 0);
  }

  // ---- Comic: flat posterized color + halftone shade + inked edges -----
  function comic(ctx, src, p) {
    const { width: w, height: h } = src;
    ensureScratch(w, h);
    const lum = computeLum(src, p.contrast);
    const edges = computeEdges(lum, w, h);

    // flat color: posterize the actual RGB toward a printy look
    const out = ctx.createImageData(w, h);
    const d = out.data;
    const sd = src.data;
    const step = 255 / 3;
    for (let i = 0; i < sd.length; i += 4) {
      d[i] = Math.round(Math.round(sd[i] / step) * step);
      d[i + 1] = Math.round(Math.round(sd[i + 1] / step) * step);
      d[i + 2] = Math.round(Math.round(sd[i + 2] / step) * step);
      d[i + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);

    // halftone shading in the dark zones
    ctx.fillStyle = '#14100e';
    const cell = Math.max(4, Math.round(mix(14, 6, p.dotScale)));
    for (let cy = cell / 2; cy < h; cy += cell) {
      for (let cx = cell / 2; cx < w; cx += cell) {
        const dark = 1 - lum[(cy | 0) * w + (cx | 0)] / 255;
        if (dark < 0.4) continue;
        const r = (cell / 2) * (dark - 0.35) * 1.4;
        if (r < 0.4) continue;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // ink the edges
    const edgeT = mix(500, 150, p.edge);
    const img = ctx.getImageData(0, 0, w, h);
    const dd = img.data;
    for (let q = 0, i = 0; q < w * h; q++, i += 4) {
      if (edges[q] > edgeT) { dd[i] = 20; dd[i + 1] = 16; dd[i + 2] = 14; }
    }
    ctx.putImageData(img, 0, 0);
  }

  HALF.styles = {
    ink: { name: 'Ink Sketch', render: inkSketch },
    halftone: { name: 'Halftone', render: halftone },
    posterize: { name: 'Posterize', render: posterize },
    vectorize: { name: 'Vectorize', render: vectorize },
    warhol: { name: 'Warhol Pop', render: warhol },
    comic: { name: 'Comic Print', render: comic },
  };
})(window.HALF);
