(function () {
  'use strict';
  const util = window.ART.util;
  const styles = window.ART.styles;

  const STYLE_DEFAULTS = {
    lineArt: { strokeColor: '#e2622c', bgColor: '#f3ecdc' },
    comic: { outlineColor: '#161311' },
    particle: { bgColor: '#faf6ee' },
  };
  const STYLE_ROWS = {
    lineArt: ['strokeColor', 'bgColor'],
    comic: ['outlineColor'],
    particle: ['bgColor'],
  };

  const state = {
    style: 'lineArt',
    abstraction: 0.35,
    strokeColor: '#e2622c',
    bgColor: '#f3ecdc',
    outlineColor: '#161311',
    seed: 20260701,
    srcImageData: null,
  };

  const $ = (sel) => document.querySelector(sel);
  const outputCanvas = $('#output');
  const outputCtx = outputCanvas.getContext('2d');
  const canvasWrap = $('#canvas-wrap');
  const dropzone = $('#dropzone');
  const fileInput = $('#file-input');
  const abstractionInput = $('#abstraction');
  const abstractionValue = $('#abstraction-value');
  const downloadBtn = $('#download-btn');
  const regenerateBtn = $('#regenerate-btn');
  const renderingBadge = $('#rendering-badge');

  function updateColorRowVisibility() {
    const visible = new Set(STYLE_ROWS[state.style]);
    ['strokeColor', 'bgColor', 'outlineColor'].forEach((key) => {
      $(`#row-${key}`).style.display = visible.has(key) ? 'flex' : 'none';
    });
  }

  function selectStyle(styleKey) {
    state.style = styleKey;
    Object.assign(state, STYLE_DEFAULTS[styleKey]);
    document.querySelectorAll('.style-option').forEach((el) => {
      el.classList.toggle('active', el.dataset.style === styleKey);
    });
    updateColorRowVisibility();
    ['strokeColor', 'bgColor', 'outlineColor'].forEach((key) => {
      const el = $(`#${key}`);
      if (el && state[key]) el.value = state[key];
    });
    regenerateBtn.disabled = styleKey !== 'particle';
    render();
  }

  document.querySelectorAll('.style-option').forEach((el) => {
    el.addEventListener('click', () => selectStyle(el.dataset.style));
  });

  abstractionInput.addEventListener('input', () => {
    state.abstraction = parseFloat(abstractionInput.value);
    abstractionValue.textContent = state.abstraction.toFixed(2);
    debouncedRender();
  });

  ['strokeColor', 'bgColor', 'outlineColor'].forEach((key) => {
    $(`#${key}`).addEventListener('input', (e) => {
      state[key] = e.target.value;
      debouncedRender();
    });
  });

  regenerateBtn.addEventListener('click', () => {
    state.seed = Math.floor(Math.random() * 1e9);
    render();
  });

  downloadBtn.addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = `art-${state.style}-${Date.now()}.png`;
    link.href = outputCanvas.toDataURL('image/png');
    link.click();
  });

  let debounceTimer = null;
  function debouncedRender() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(render, 90);
  }

  function render() {
    if (!state.srcImageData) return;
    renderingBadge.classList.add('visible');
    // Yield a frame so the "Rendering…" badge paints before the
    // synchronous, CPU-heavy pipeline (Canny + contour tracing) runs.
    setTimeout(() => {
      styles[state.style](outputCtx, outputCanvas, state.srcImageData, state);
      renderingBadge.classList.remove('visible');
      downloadBtn.disabled = false;
    }, 20);
  }

  async function handleFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    const img = await util.loadImageFile(file);
    const canvas = util.imageToCanvas(img, 900);
    outputCanvas.width = canvas.width;
    outputCanvas.height = canvas.height;
    const ctx = canvas.getContext('2d');
    state.srcImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    canvasWrap.classList.add('has-image');
    render();
  }

  dropzone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => handleFile(fileInput.files[0]));

  ['dragenter', 'dragover'].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
    });
  });
  dropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer.files[0];
    handleFile(file);
  });

  updateColorRowVisibility();
  regenerateBtn.disabled = true;
})();
