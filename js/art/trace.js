// Turns a binary Canny edge map into a set of smooth, drawable polylines.
window.ART = window.ART || {};

(function (ART) {
  'use strict';

  const NEIGHBORS = [
    [-1, -1], [0, -1], [1, -1],
    [-1, 0], [1, 0],
    [-1, 1], [0, 1], [1, 1],
  ];

  // Walks 8-connected chains of edge pixels into ordered point lists.
  function traceEdges(binary, width, height) {
    const visited = new Uint8Array(width * height);
    const lines = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const start = y * width + x;
        if (!binary[start] || visited[start]) continue;
        const line = walkChain(binary, visited, width, height, x, y);
        if (line.length > 1) lines.push(line);
      }
    }
    return lines;
  }

  // Raster scan finds an arbitrary pixel on a curve — frequently a
  // midpoint, not an endpoint. Walking only "forward" from there would
  // silently abandon the other half of the curve to become its own
  // (usually too-short-to-keep) fragment. So we walk outward in both
  // directions from the start pixel and stitch the results together.
  function walkChain(binary, visited, width, height, startX, startY) {
    visited[startY * width + startX] = 1;
    const forward = walkDirection(binary, visited, width, height, startX, startY);
    const backward = walkDirection(binary, visited, width, height, startX, startY);
    backward.reverse();
    return [...backward, { x: startX, y: startY }, ...forward];
  }

  // Extends a chain from (x, y) one step at a time, at each step
  // preferring the unvisited neighbor whose direction best continues the
  // previous heading. This keeps the walk on a smooth, consistent path
  // through corners and near-junctions instead of zigzagging into
  // whichever neighbor happens to be scanned first.
  function walkDirection(binary, visited, width, height, startX, startY) {
    const points = [];
    let x = startX, y = startY;
    let prevDir = null;

    for (;;) {
      let best = null, bestScore = -Infinity;
      for (const [dx, dy] of NEIGHBORS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const np = ny * width + nx;
        if (!binary[np] || visited[np]) continue;
        if (!prevDir) { best = [nx, ny, dx, dy]; break; }
        const score = (dx * prevDir[0] + dy * prevDir[1]) / Math.hypot(dx, dy);
        if (score > bestScore) { bestScore = score; best = [nx, ny, dx, dy]; }
      }
      if (!best) break;
      const [nx, ny, ndx, ndy] = best;
      visited[ny * width + nx] = 1;
      points.push({ x: nx, y: ny });
      prevDir = [ndx, ndy];
      x = nx; y = ny;
    }
    return points;
  }

  // Filters short/noisy contours and simplifies the rest, with thresholds
  // driven by `abstraction` (0 = only long, heavily simplified strokes,
  // 1 = keep fine detail close to the raw trace).
  function buildStrokes(binary, width, height, abstraction) {
    const raw = traceEdges(binary, width, height);
    const diag = Math.hypot(width, height);
    const minLength = ART.util.lerp(diag * 0.05, diag * 0.008, abstraction);
    const epsilon = ART.util.lerp(2.2, 0.4, abstraction);

    const strokes = [];
    for (const line of raw) {
      if (pathLength(line) < minLength) continue;
      strokes.push(simplifyChunked(line, epsilon));
    }
    return strokes;
  }

  // Douglas-Peucker assumes the first/last point of the array form a
  // meaningful baseline for the whole curve. Contour chains from
  // traceEdges are frequently near-closed loops (start and end pixels a
  // few px apart), which makes that baseline nearly zero-length and
  // causes catastrophic over-simplification. Chunking with overlap keeps
  // every baseline well-separated regardless of loop topology.
  function simplifyChunked(points, epsilon, maxChunk = 80) {
    if (points.length <= maxChunk) return ART.util.simplifyPolyline(points, epsilon);
    const out = [];
    for (let i = 0; i < points.length - 1; i += maxChunk - 1) {
      const chunk = points.slice(i, Math.min(points.length, i + maxChunk));
      if (chunk.length < 2) break;
      const simplified = ART.util.simplifyPolyline(chunk, epsilon);
      out.push(...(out.length ? simplified.slice(1) : simplified));
    }
    return out;
  }

  function pathLength(points) {
    let len = 0;
    for (let i = 1; i < points.length; i++) {
      len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return len;
  }

  // Draws a polyline as a single smooth brush stroke using quadratic
  // curves through midpoints, so the line reads as fluid ink rather than
  // a jagged pixel trace. Used for uniform-width outlines (e.g. comic ink).
  function drawSmoothStroke(ctx, points, width) {
    if (points.length < 2) return;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i].x + points[i + 1].x) / 2;
      const my = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }

  // Catmull-Rom interpolation through a polyline for a dense, silky curve.
  function catmullRom(points, segmentsPerSpan) {
    if (points.length < 3) return points.slice();
    const pad = [points[0], ...points, points[points.length - 1]];
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = pad[i], p1 = pad[i + 1], p2 = pad[i + 2], p3 = pad[i + 3];
      for (let s = 0; s < segmentsPerSpan; s++) {
        out.push(catmullPoint(p0, p1, p2, p3, s / segmentsPerSpan));
      }
    }
    out.push(points[points.length - 1]);
    return out;
  }

  function catmullPoint(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    const x = 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
    const y = 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
    return { x, y };
  }

  function smoothstep(t) { return t * t * (3 - 2 * t); }

  // Fills a tapered, organic ribbon along `points` — a hand-inked brush
  // stroke rather than a uniform-width line. `rand` (optional) adds a
  // subtle width wobble so strokes feel drawn, not vector-perfect.
  function drawBrushStroke(ctx, points, baseWidth, rand) {
    const dense = catmullRom(points, 8);
    const n = dense.length;
    if (n < 2) return;
    const taperLen = Math.max(2, baseWidth * 1.4);
    const left = [], right = [];
    for (let i = 0; i < n; i++) {
      const p = dense[i];
      const prev = dense[Math.max(0, i - 1)];
      const next = dense[Math.min(n - 1, i + 1)];
      let tx = next.x - prev.x, ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len; ty /= len;
      const nx = -ty, ny = tx;
      const edgeDist = Math.min(i, n - 1 - i);
      const taper = smoothstep(ART.util.clamp(edgeDist / taperLen, 0, 1));
      const wobble = rand ? 1 + (rand() - 0.5) * 0.12 : 1;
      const w = (baseWidth * taper * wobble) / 2;
      left.push({ x: p.x + nx * w, y: p.y + ny * w });
      right.push({ x: p.x - nx * w, y: p.y - ny * w });
    }
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath();
    ctx.fill();
  }

  ART.trace = { traceEdges, buildStrokes, pathLength, drawSmoothStroke, catmullRom, drawBrushStroke };
})(window.ART);
