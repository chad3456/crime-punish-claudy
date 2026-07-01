// Core image-processing primitives shared by every art style.
window.ART = window.ART || {};

(function (ART) {
  'use strict';

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  // Draws `img` onto a fresh canvas, downscaled so its longest side is
  // at most maxDim (keeps Canny + contour tracing interactive).
  function imageToCanvas(img, maxDim) {
    let { width, height } = img;
    const longest = Math.max(width, height);
    if (longest > maxDim) {
      const scale = maxDim / longest;
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  }

  function toGrayscale(imageData) {
    const { data, width, height } = imageData;
    const gray = new Float32Array(width * height);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      // Rec. 601 luma
      gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    return gray;
  }

  // Fast O(n) box blur via sliding-window sums, run 3x to approximate Gaussian.
  function boxBlur(src, width, height, radius) {
    if (radius <= 0) return src.slice();
    let a = src;
    let b = new Float32Array(width * height);
    for (let pass = 0; pass < 3; pass++) {
      boxBlurH(a, b, width, height, radius);
      boxBlurV(b, a === src ? (a = new Float32Array(width * height)) : a, width, height, radius);
      const tmp = a; a = b; b = tmp;
    }
    return a;
  }

  function boxBlurH(src, dst, width, height, r) {
    const win = 2 * r + 1;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = 0;
      for (let x = -r; x <= r; x++) sum += src[row + clamp(x, 0, width - 1)];
      for (let x = 0; x < width; x++) {
        dst[row + x] = sum / win;
        const add = clamp(x + r + 1, 0, width - 1);
        const sub = clamp(x - r, 0, width - 1);
        sum += src[row + add] - src[row + sub];
      }
    }
  }

  function boxBlurV(src, dst, width, height, r) {
    const win = 2 * r + 1;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += src[clamp(y, 0, height - 1) * width + x];
      for (let y = 0; y < height; y++) {
        dst[y * width + x] = sum / win;
        const add = clamp(y + r + 1, 0, height - 1);
        const sub = clamp(y - r, 0, height - 1);
        sum += src[add * width + x] - src[sub * width + x];
      }
    }
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  const SOBEL_X = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
  const SOBEL_Y = [-1, -2, -1, 0, 0, 0, 1, 2, 1];

  function sobel(gray, width, height) {
    const mag = new Float32Array(width * height);
    const dir = new Float32Array(width * height);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        let gx = 0, gy = 0, k = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++, k++) {
            const v = gray[(y + dy) * width + (x + dx)];
            gx += v * SOBEL_X[k];
            gy += v * SOBEL_Y[k];
          }
        }
        const p = y * width + x;
        mag[p] = Math.hypot(gx, gy);
        dir[p] = Math.atan2(gy, gx);
      }
    }
    return { mag, dir };
  }

  // Thins edges by keeping only local maxima along the gradient direction.
  function nonMaxSuppression(mag, dir, width, height) {
    const out = new Float32Array(width * height);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x;
        let angle = dir[p] * 180 / Math.PI;
        if (angle < 0) angle += 180;
        let n1, n2;
        if (angle < 22.5 || angle >= 157.5) {
          n1 = mag[p - 1]; n2 = mag[p + 1];
        } else if (angle < 67.5) {
          n1 = mag[p - width + 1]; n2 = mag[p + width - 1];
        } else if (angle < 112.5) {
          n1 = mag[p - width]; n2 = mag[p + width];
        } else {
          n1 = mag[p - width - 1]; n2 = mag[p + width + 1];
        }
        out[p] = (mag[p] >= n1 && mag[p] >= n2) ? mag[p] : 0;
      }
    }
    return out;
  }

  // Double threshold + hysteresis linking -> binary 0/255 edge map.
  function hysteresis(nms, width, height, low, high) {
    const STRONG = 2, WEAK = 1, NONE = 0;
    const state = new Uint8Array(width * height);
    for (let i = 0; i < nms.length; i++) {
      if (nms[i] >= high) state[i] = STRONG;
      else if (nms[i] >= low) state[i] = WEAK;
    }
    const out = new Uint8Array(width * height);
    const stack = [];
    for (let i = 0; i < state.length; i++) {
      if (state[i] === STRONG) { out[i] = 255; stack.push(i); }
    }
    while (stack.length) {
      const p = stack.pop();
      const x = p % width, y = (p / width) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const np = ny * width + nx;
          if (state[np] === WEAK && !out[np]) {
            out[np] = 255;
            stack.push(np);
          }
        }
      }
    }
    return out;
  }

  // Full Canny pipeline tuned by `abstraction` (0 = few/strong edges only, 1 = fine detail).
  function cannyEdges(gray, width, height, abstraction) {
    const blurRadius = Math.round(lerp(4, 1, abstraction));
    const blurred = boxBlur(gray, width, height, blurRadius);
    const { mag, dir } = sobel(blurred, width, height);
    const nms = nonMaxSuppression(mag, dir, width, height);
    const high = lerp(90, 45, abstraction);
    const low = high * 0.4;
    return hysteresis(nms, width, height, low, high);
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

  // Reduces each channel to `levels` discrete steps.
  function posterize(imageData, levels) {
    const { data } = imageData;
    const step = 255 / (levels - 1);
    const out = new Uint8ClampedArray(data.length);
    for (let i = 0; i < data.length; i += 4) {
      out[i] = Math.round(Math.round(data[i] / step) * step);
      out[i + 1] = Math.round(Math.round(data[i + 1] / step) * step);
      out[i + 2] = Math.round(Math.round(data[i + 2] / step) * step);
      out[i + 3] = data[i + 3];
    }
    return new ImageData(out, imageData.width, imageData.height);
  }

  // Ramer-Douglas-Peucker polyline simplification.
  function simplifyPolyline(points, epsilon) {
    if (points.length < 3) return points;
    let maxDist = 0, index = 0;
    const [first, last] = [points[0], points[points.length - 1]];
    for (let i = 1; i < points.length - 1; i++) {
      const d = perpendicularDistance(points[i], first, last);
      if (d > maxDist) { maxDist = d; index = i; }
    }
    if (maxDist > epsilon) {
      const left = simplifyPolyline(points.slice(0, index + 1), epsilon);
      const right = simplifyPolyline(points.slice(index), epsilon);
      return left.slice(0, -1).concat(right);
    }
    return [first, last];
  }

  function perpendicularDistance(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y);
    return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
  }

  // Blurs the R/G/B channels of an ImageData independently (alpha untouched).
  function blurColor(imageData, width, height, radius) {
    if (radius <= 0) return imageData;
    const { data } = imageData;
    const n = width * height;
    const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      r[p] = data[i]; g[p] = data[i + 1]; b[p] = data[i + 2];
    }
    const br = boxBlur(r, width, height, radius);
    const bg = boxBlur(g, width, height, radius);
    const bb = boxBlur(b, width, height, radius);
    const out = new Uint8ClampedArray(data.length);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      out[i] = br[p]; out[i + 1] = bg[p]; out[i + 2] = bb[p]; out[i + 3] = data[i + 3];
    }
    return new ImageData(out, width, height);
  }

  // Deterministic seeded PRNG so re-rendering the same image is stable.
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  ART.util = {
    loadImageFile, imageToCanvas, toGrayscale, boxBlur, blurColor, sobel,
    nonMaxSuppression, hysteresis, cannyEdges, posterize,
    simplifyPolyline, lerp, clamp, rng,
  };
})(window.ART);
