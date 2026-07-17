// Media input layer. Normalizes every input kind into a single "source"
// object the render loop can pull frames from:
//   { kind, width, height, drawFrame(ctx2d, w, h), playing, toggle(), destroy() }
//
// Supported inputs:
//  - image files (png/jpg/webp/…): static frame
//  - animated GIF / animated WebP: decoded with the ImageDecoder API
//    (WebCodecs, Chromium); falls back to first frame elsewhere
//  - video files (mp4/webm/mov/… anything the browser can decode)
//  - direct media URLs (CORS permitting)
//  - YouTube / Twitter / Instagram links via the serve.py `/fetch`
//    endpoint (requires running `python3 serve.py` + yt-dlp installed)
window.HALF = window.HALF || {};

(function (HALF) {
  'use strict';

  function isSocialUrl(url) {
    return /(?:youtube\.com|youtu\.be|twitter\.com|x\.com|instagram\.com|tiktok\.com)/i.test(url);
  }

  // ---- video element source -------------------------------------------
  function videoSource(url, { loop = true } = {}) {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.muted = true;
      video.loop = loop;
      video.playsInline = true;
      video.src = url;
      video.addEventListener('error', () => reject(new Error('Could not load/decode this video.')), { once: true });
      video.addEventListener('loadeddata', () => {
        const src = {
          kind: 'video',
          width: video.videoWidth,
          height: video.videoHeight,
          playing: true,
          duration: video.duration,
          drawFrame(ctx, w, h) { ctx.drawImage(video, 0, 0, w, h); },
          toggle() {
            this.playing = !this.playing;
            if (this.playing) video.play(); else video.pause();
            return this.playing;
          },
          seekBy(sec) { try { video.currentTime = Math.max(0, video.currentTime + sec); } catch (e) {} },
          destroy() { video.pause(); video.removeAttribute('src'); video.load(); },
        };
        video.play().then(() => resolve(src)).catch(() => {
          // Autoplay refused (shouldn't happen when muted) — still usable paused.
          src.playing = false;
          resolve(src);
        });
      }, { once: true });
    });
  }

  // ---- animated image (GIF / animated WebP) via ImageDecoder ----------
  async function animatedImageSource(file) {
    const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    const frameCount = track.frameCount;

    const frames = [];
    for (let i = 0; i < frameCount; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      const bmp = await createImageBitmap(image);
      // duration is µs; default 100ms when the GIF says 0
      frames.push({ bmp, ms: (image.duration || 100000) / 1000 });
      image.close();
    }
    decoder.close();

    let idx = 0, acc = 0, last = performance.now();
    return {
      kind: 'gif',
      width: frames[0].bmp.width,
      height: frames[0].bmp.height,
      playing: frames.length > 1,
      drawFrame(ctx, w, h) {
        if (this.playing && frames.length > 1) {
          const now = performance.now();
          acc += now - last; last = now;
          while (acc > frames[idx].ms) { acc -= frames[idx].ms; idx = (idx + 1) % frames.length; }
        } else {
          last = performance.now();
        }
        ctx.drawImage(frames[idx].bmp, 0, 0, w, h);
      },
      toggle() { this.playing = !this.playing; last = performance.now(); return this.playing; },
      destroy() { frames.forEach((f) => f.bmp.close()); },
    };
  }

  // ---- static image ----------------------------------------------------
  function imageSource(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve({
        kind: 'image',
        width: img.naturalWidth,
        height: img.naturalHeight,
        playing: false,
        drawFrame(ctx, w, h) { ctx.drawImage(img, 0, 0, w, h); },
        toggle() { return false; },
        destroy() {},
      });
      img.onerror = () => reject(new Error('Could not load this image.'));
      img.src = url;
    });
  }

  // ---- public API ------------------------------------------------------
  async function fromFile(file) {
    if (file.type.startsWith('video/')) {
      return videoSource(URL.createObjectURL(file));
    }
    const maybeAnimated = file.type === 'image/gif' || file.type === 'image/webp';
    if (maybeAnimated && 'ImageDecoder' in window) {
      try { return await animatedImageSource(file); }
      catch (e) { /* fall through to static */ }
    }
    if (file.type.startsWith('image/')) {
      return imageSource(URL.createObjectURL(file));
    }
    throw new Error(`Unsupported file type: ${file.type || 'unknown'}`);
  }

  async function fromUrl(url) {
    url = url.trim();
    if (!url) throw new Error('Empty URL.');

    if (isSocialUrl(url)) {
      // Ask the local helper server to resolve+download via yt-dlp.
      const fetchUrl = `/fetch?url=${encodeURIComponent(url)}`;
      const head = await fetch(fetchUrl, { method: 'HEAD' }).catch(() => null);
      if (!head || head.status === 404) {
        throw new Error(
          'YouTube / social links need the helper server: run "python3 serve.py" ' +
          '(instead of python3 -m http.server) and install yt-dlp (pip install yt-dlp).'
        );
      }
      if (!head.ok) {
        throw new Error(`Helper server could not fetch that link (HTTP ${head.status}). ` +
          'Check that yt-dlp is installed and the link is public.');
      }
      return videoSource(fetchUrl);
    }

    // Direct media URL — try video first, then image.
    if (/\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(url)) return imageSource(url);
    try { return await videoSource(url); }
    catch (e) { return imageSource(url); }
  }

  HALF.media = { fromFile, fromUrl, isSocialUrl };
})(window.HALF);
