// The three art styles. Each render(ctx, canvas, srcImageData, opts) draws
// straight onto ctx and reads opts.abstraction (0 = loose/abstract, 1 = accurate/detailed).
window.ART = window.ART || {};

(function (ART) {
  'use strict';
  const { util, trace } = ART;

  // --- Line Art -------------------------------------------------------
  // Continuous ink-brush contours in a single accent color, in the spirit
  // of a minimalist single-line portrait sketch.
  function renderLineArt(ctx, canvas, srcImageData, opts) {
    const { width, height } = canvas;
    const diag = Math.hypot(width, height);
    const abstraction = opts.abstraction;

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = opts.bgColor;
    ctx.fillRect(0, 0, width, height);

    const gray = util.toGrayscale(srcImageData);
    const edges = util.cannyEdges(gray, width, height, abstraction);
    const strokes = trace.buildStrokes(edges, width, height, abstraction);

    const baseWidth = util.lerp(diag * 0.014, diag * 0.0035, abstraction);
    ctx.fillStyle = opts.strokeColor;
    ctx.globalAlpha = 0.94;
    ctx.globalCompositeOperation = 'multiply';
    strokes.forEach((stroke, i) => {
      const rand = util.rng(i * 97 + 13);
      const jitteredWidth = baseWidth * (0.85 + rand() * 0.3);
      trace.drawBrushStroke(ctx, stroke, jitteredWidth, rand);
    });
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // --- Comic Book -------------------------------------------------------
  // Flat posterized color fields + bold black ink outlines + halftone
  // shading dots, like classic four-color print comics.
  function renderComic(ctx, canvas, srcImageData, opts) {
    const { width, height } = canvas;
    const diag = Math.hypot(width, height);
    const abstraction = opts.abstraction;

    const blurRadius = Math.round(util.lerp(3, 0, abstraction));
    const blurred = util.blurColor(srcImageData, width, height, blurRadius);
    const levels = Math.round(util.lerp(3, 7, abstraction));
    const posterized = util.posterize(blurred, levels);
    ctx.putImageData(posterized, 0, 0);

    // Halftone shading: dot grid in darker regions, classic zip-a-tone look.
    const gray = util.toGrayscale(srcImageData);
    const cell = Math.max(3, Math.round(util.lerp(14, 6, abstraction)));
    ctx.fillStyle = opts.outlineColor;
    ctx.globalCompositeOperation = 'multiply';
    for (let y = cell / 2; y < height; y += cell) {
      for (let x = cell / 2; x < width; x += cell) {
        const lum = gray[Math.floor(y) * width + Math.floor(x)];
        const dark = 1 - lum / 255;
        if (dark < 0.35) continue;
        const r = (cell / 2) * Math.min(1, (dark - 0.35) / 0.5) * 0.9;
        if (r < 0.4) continue;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // Bold uniform-width ink outlines on top.
    const edgeAbstraction = Math.max(abstraction, 0.4);
    const edges = util.cannyEdges(gray, width, height, edgeAbstraction);
    const strokes = trace.buildStrokes(edges, width, height, edgeAbstraction);
    ctx.strokeStyle = opts.outlineColor;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = util.lerp(diag * 0.008, diag * 0.003, abstraction);
    strokes.forEach((s) => trace.drawSmoothStroke(ctx, s, ctx.lineWidth));
  }

  // --- Particle (Painterly Pointillism) --------------------------------
  // Importance-sampled dabs oriented along local edge direction: dense and
  // fine-grained near detail, sparse and abstract in flat regions.
  function renderParticle(ctx, canvas, srcImageData, opts) {
    const { width, height } = canvas;
    const diag = Math.hypot(width, height);
    const abstraction = opts.abstraction;

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = opts.bgColor;
    ctx.fillRect(0, 0, width, height);

    const gray = util.toGrayscale(srcImageData);
    const smoothed = util.boxBlur(gray, width, height, 1);
    const { mag, dir } = util.sobel(smoothed, width, height);

    const n = width * height;
    const importance = new Float32Array(n);
    let total = 0;
    for (let i = 0; i < n; i++) {
      const v = mag[i] * 0.85 + 12;
      importance[i] = v;
      total += v;
    }
    const cumulative = new Float32Array(n);
    let running = 0;
    for (let i = 0; i < n; i++) { running += importance[i]; cumulative[i] = running; }

    const count = Math.round(util.lerp(500, 8000, abstraction));
    const baseRadius = util.lerp(diag * 0.012, diag * 0.0028, abstraction);
    const rand = util.rng(opts.seed || 20260701);
    const { data } = srcImageData;

    ctx.lineCap = 'round';
    for (let k = 0; k < count; k++) {
      const target = rand() * total;
      const idx = binarySearch(cumulative, target);
      const px = idx % width, py = (idx / width) | 0;
      const jx = px + (rand() - 0.5) * 2;
      const jy = py + (rand() - 0.5) * 2;

      const sx = util.clamp(Math.round(jx), 0, width - 1);
      const sy = util.clamp(Math.round(jy), 0, height - 1);
      const sIdx = (sy * width + sx) * 4;
      const r = data[sIdx], g = data[sIdx + 1], b = data[sIdx + 2];

      const edgeStrength = Math.min(1, mag[idx] / 120);
      const angle = edgeStrength > 0.15
        ? dir[idx] + Math.PI / 2
        : rand() * Math.PI;
      const radius = baseRadius * (0.6 + rand() * 0.8);
      const len = radius * (1.6 + edgeStrength * 0.8);

      ctx.save();
      ctx.translate(jx, jy);
      ctx.rotate(angle);
      ctx.strokeStyle = `rgba(${r},${g},${b},0.85)`;
      ctx.lineWidth = radius * 0.9;
      ctx.beginPath();
      ctx.moveTo(-len / 2, 0);
      ctx.lineTo(len / 2, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  function binarySearch(cumulative, target) {
    let lo = 0, hi = cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  ART.styles = {
    lineArt: renderLineArt,
    comic: renderComic,
    particle: renderParticle,
  };
})(window.ART);
