// UI glue + render loop for the halftone studio.
(function () {
  'use strict';
  const { styles, media } = window.HALF;

  const PROCESS_MAX = 720; // longest processed side; keeps video real-time

  const PALETTES = [
    { name: 'Poster Red', fg: '#111111', bg: '#e8332a' },
    { name: 'Red on Black', fg: '#e8332a', bg: '#111111' },
    { name: 'Zine', fg: '#1a1a1a', bg: '#f2ead8' },
    { name: 'Blueprint', fg: '#eaf2ff', bg: '#12327a' },
    { name: 'Neon', fg: '#39ff88', bg: '#0d0d17' },
    { name: 'Riso Pink', fg: '#2b2b6b', bg: '#ff8ac2' },
  ];

  const params = {
    style: 'ink',
    fg: '#111111',
    bg: '#e8332a',
    threshold: 0.5,
    contrast: 1.15,
    roughness: 0.55,
    dotScale: 0.5,
    edge: 0.45,
    invert: false,
  };

  let source = null;

  const $ = (s) => document.querySelector(s);
  const stage = $('#stage');
  const stageCtx = stage.getContext('2d');
  const work = document.createElement('canvas');
  const workCtx = work.getContext('2d', { willReadFrequently: true });
  const statusEl = $('#status');
  const playBtn = $('#ctl-play');

  function setStatus(msg, isError) {
    statusEl.textContent = msg || '';
    statusEl.classList.toggle('error', !!isError);
  }

  // ---- source loading --------------------------------------------------
  async function setSource(promise, label) {
    setStatus(`Loading ${label}…`);
    try {
      const next = await promise;
      if (source) source.destroy();
      source = next;
      const scale = Math.min(1, PROCESS_MAX / Math.max(source.width, source.height));
      work.width = Math.max(2, Math.round(source.width * scale));
      work.height = Math.max(2, Math.round(source.height * scale));
      stage.width = work.width;
      stage.height = work.height;
      document.body.classList.add('has-media');
      playBtn.textContent = source.playing ? '⏸ Pause' : '▶ Play';
      playBtn.disabled = source.kind === 'image';
      setStatus(`${label} — ${source.width}×${source.height}${source.kind === 'image' ? '' : ' (playing)'}`);
    } catch (err) {
      setStatus(err.message, true);
    }
  }

  $('#file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) setSource(media.fromFile(file), file.name);
  });

  const dropzone = $('#dropzone');
  dropzone.addEventListener('click', (e) => {
    if (e.target.tagName !== 'INPUT') $('#file-input').click();
  });
  ['dragenter', 'dragover'].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add('drag-over'); }));
  ['dragleave', 'drop'].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove('drag-over'); }));
  dropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer.files[0];
    if (file) setSource(media.fromFile(file), file.name);
  });

  $('#url-go').addEventListener('click', () => {
    const url = $('#url-input').value;
    if (url) setSource(media.fromUrl(url), 'URL');
  });
  $('#url-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#url-go').click();
  });

  // ---- controls --------------------------------------------------------
  const stylePicker = $('#style-picker');
  Object.entries(styles).forEach(([key, s], i) => {
    const btn = document.createElement('button');
    btn.className = 'style-option' + (key === params.style ? ' active' : '');
    btn.textContent = s.name;
    btn.dataset.style = key;
    btn.addEventListener('click', () => {
      params.style = key;
      stylePicker.querySelectorAll('.style-option').forEach((el) =>
        el.classList.toggle('active', el === btn));
    });
    stylePicker.appendChild(btn);
  });

  const paletteRow = $('#palette-row');
  PALETTES.forEach((pal) => {
    const chip = document.createElement('button');
    chip.className = 'pal-chip';
    chip.title = pal.name;
    chip.style.background = `linear-gradient(135deg, ${pal.fg} 50%, ${pal.bg} 50%)`;
    chip.addEventListener('click', () => {
      params.fg = pal.fg; params.bg = pal.bg;
      $('#ctl-fg').value = pal.fg;
      $('#ctl-bg').value = pal.bg;
    });
    paletteRow.appendChild(chip);
  });

  $('#ctl-fg').addEventListener('input', (e) => { params.fg = e.target.value; });
  $('#ctl-bg').addEventListener('input', (e) => { params.bg = e.target.value; });
  $('#ctl-invert').addEventListener('change', (e) => { params.invert = e.target.checked; });

  function bindSlider(id, key, min, max) {
    const el = $(`#${id}`);
    const label = $(`#${id}-value`);
    const update = () => {
      const t = parseFloat(el.value);
      params[key] = min + (max - min) * t;
      label.textContent = t.toFixed(2);
    };
    el.addEventListener('input', update);
    update();
  }
  bindSlider('ctl-threshold', 'threshold', 0, 1);
  bindSlider('ctl-contrast', 'contrast', 0.5, 2.2);
  bindSlider('ctl-roughness', 'roughness', 0, 1);
  bindSlider('ctl-dot', 'dotScale', 0, 1);
  bindSlider('ctl-edge', 'edge', 0, 1);

  playBtn.addEventListener('click', () => {
    if (!source) return;
    const playing = source.toggle();
    playBtn.textContent = playing ? '⏸ Pause' : '▶ Play';
  });

  // ---- export ----------------------------------------------------------
  $('#ctl-frame').addEventListener('click', () => {
    if (!source) return;
    const link = document.createElement('a');
    link.download = `halftone-${params.style}-${Date.now()}.png`;
    link.href = stage.toDataURL('image/png');
    link.click();
  });

  let recorder = null, chunks = [];
  const recBtn = $('#ctl-record');
  recBtn.addEventListener('click', () => {
    if (!source) return;
    if (recorder) {
      recorder.stop();
      return;
    }
    chunks = [];
    const stream = stage.captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9' : 'video/webm';
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const link = document.createElement('a');
      link.download = `halftone-${params.style}-${Date.now()}.webm`;
      link.href = URL.createObjectURL(blob);
      link.click();
      recorder = null;
      recBtn.textContent = '⏺ Record WebM';
      recBtn.classList.remove('recording');
      setStatus('Recording saved.');
    };
    recorder.start();
    recBtn.textContent = '⏹ Stop & Save';
    recBtn.classList.add('recording');
    setStatus('Recording… press Stop & Save when done.');
  });

  // ---- render loop -----------------------------------------------------
  function tick() {
    if (source) {
      try {
        source.drawFrame(workCtx, work.width, work.height);
        const frame = workCtx.getImageData(0, 0, work.width, work.height);
        styles[params.style].render(stageCtx, frame, params);
      } catch (err) {
        // Most common cause: CORS-tainted canvas from a remote URL that
        // doesn't send Access-Control-Allow-Origin. Drop the source so we
        // don't error every frame.
        source.destroy();
        source = null;
        const cors = err.name === 'SecurityError';
        setStatus(cors
          ? 'That remote file blocks canvas access (no CORS headers). Download it and upload the file instead.'
          : err.message, true);
      }
    }
    requestAnimationFrame(tick);
  }
  tick();
})();
