/* Pre-rendered viewpoints: fetch frames only for the room currently open. */
(() => {
  'use strict';
  const dialog = document.getElementById('room-viewer');
  const canvas = document.getElementById('room-canvas');
  if (typeof dialog?.showModal !== 'function' || !canvas) return;
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) return;

  const title = document.getElementById('room-viewer-title');
  const status = document.getElementById('room-status');
  const elevation = document.getElementById('room-elevation');
  const retry = document.getElementById('room-retry');
  const zoomControls = document.getElementById('room-zoom-controls');
  const zoomOut = document.getElementById('room-zoom-out');
  const zoomIn = document.getElementById('room-zoom-in');
  const zoomLevel = document.getElementById('room-zoom-level');
  const zoomHelp = document.getElementById('room-zoom-help');
  const rooms = {
    'living-room': {title: 'Living Room I', directory: '2172_seed0_gpu_views'},
    'living-room-ii': {title: 'Living Room II', directory: 'living-room-ii-views'},
    'dining-room': {title: 'Dining Room', directory: '2291_seed0_gpu_views'},
    'bedroom-study': {title: 'Bedroom', directory: 'bedroom-study-views', zoom: true},
    'living-dining-room': {title: 'Living & Dining Room', directory: 'living-dining-room-r2-views', zoom: true},
    '2244': {title: 'Living & dining I', directory: '2244_seed0_views', zoom: true},
    '2246': {title: 'Living & dining II', directory: '2246_seed0_views', zoom: true},
    '2335': {title: 'Six-seat dining', directory: '2335_seed0_views', zoom: true},
    '2173': {title: 'Living & dining III', directory: '2173_seed0_views', zoom: true},
  };
  const cache = new Map();
  const maxFrames = 8;
  const zoomSteps = [1, 1.25, 1.5, 1.75, 2];
  let room = null, opener = null, drag = null, request = null;
  let az = 0, el = 2, zoom = 0, desired = '', displayed = '', currentFrame = null;

  function render() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!currentFrame) return;
    const sourceWidth = currentFrame.naturalWidth || currentFrame.width;
    const sourceHeight = currentFrame.naturalHeight || currentFrame.height;
    const scale = Math.min(canvas.width / sourceWidth, canvas.height / sourceHeight) * zoomSteps[zoom];
    const width = sourceWidth * scale, height = sourceHeight * scale;
    ctx.drawImage(currentFrame, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  }

  function requestFrame() {
    if (!dialog.open || !desired || desired === displayed) return;
    if (cache.has(desired)) {
      const bitmap = cache.get(desired);
      cache.delete(desired);
      cache.set(desired, bitmap);
      showFrame(desired, bitmap);
      return;
    }
    // One outstanding frame at a time. Pointer movement coalesces to the latest angle.
    if (request) return;
    const task = {key: desired, controller: new AbortController()};
    request = task;
    status.textContent = 'Loading view…';
    retry.hidden = true;
    loadFrame(task);
  }

  function showFrame(key, bitmap) {
    currentFrame = bitmap;
    displayed = key;
    status.textContent = '';
    retry.hidden = true;
    render();
    canvas.dataset.frame = key;
  }

  async function decodeFrame(blob) {
    if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
    const src = URL.createObjectURL(blob);
    try {
      const picture = new Image();
      const loaded = new Promise((resolve, reject) => {
        picture.onload = resolve;
        picture.onerror = reject;
      });
      picture.src = src;
      await loaded;
      return picture;
    } finally {
      URL.revokeObjectURL(src);
    }
  }

  async function loadFrame(task) {
    try {
      const response = await fetch(task.key, {signal: task.controller.signal});
      if (!response.ok) throw new Error('View unavailable');
      const bitmap = await decodeFrame(await response.blob());
      if (request !== task || !dialog.open) {
        bitmap.close?.();
        return;
      }
      cache.set(task.key, bitmap);
      if (task.key === desired) showFrame(task.key, bitmap);
      if (cache.size > maxFrames) {
        const oldest = [...cache.keys()].find(key => key !== displayed);
        cache.get(oldest).close?.();
        cache.delete(oldest);
      }
    } catch {
      if (request === task && dialog.open && task.key === desired) {
        status.textContent = 'View unavailable. Retry or choose another angle.';
        retry.hidden = false;
      }
    } finally {
      if (request === task) {
        request = null;
        if (task.key !== desired) requestFrame();
      }
    }
  }

  function clearFrames() {
    request?.controller.abort();
    request = null;
    for (const bitmap of cache.values()) bitmap.close?.();
    cache.clear();
    desired = displayed = '';
    delete canvas.dataset.frame;
    currentFrame = null;
    drag = null;
  }

  function navigate(angle, level) {
    if (!room || !dialog.open) return;
    const nextAz = ((Math.round(angle) % 48) + 48) % 48;
    const nextEl = Math.max(0, Math.min(4, Math.round(level)));
    const key = `assets/rooms/${room.directory}/e${nextEl}_a${String(nextAz).padStart(2, '0')}.webp`;
    if (key === desired) return;
    az = nextAz;
    el = nextEl;
    elevation.value = String(el);
    desired = key;
    if (desired === displayed) {
      status.textContent = '';
      retry.hidden = true;
    } else {
      status.textContent = 'Loading view…';
      retry.hidden = true;
    }
    requestFrame();
  }

  function setZoom(next) {
    zoom = room?.zoom ? Math.max(0, Math.min(zoomSteps.length - 1, next)) : 0;
    zoomLevel.textContent = `${zoomSteps[zoom] * 100}%`;
    zoomOut.disabled = zoom === 0;
    zoomIn.disabled = zoom === zoomSteps.length - 1;
    render();
  }

  function openViewer(trigger) {
    const selected = rooms[trigger.dataset.room];
    if (!selected) return;
    clearFrames();
    room = selected;
    opener = trigger;
    title.textContent = room.title;
    zoomControls.hidden = zoomHelp.hidden = !room.zoom;
    canvas.setAttribute('aria-label', `${room.title} pre-rendered view. Arrow keys rotate and change elevation.`);
    const poster = trigger.closest('.complex-scene-card')?.querySelector('img');
    if (poster?.complete && poster.naturalWidth) currentFrame = poster;
    setZoom(0);
    document.querySelectorAll('.room-card video').forEach(video => video.pause());
    dialog.showModal();
    navigate(0, 2);
    canvas.focus();
  }

  document.querySelectorAll('[data-room]').forEach(trigger => {
    if (!Object.hasOwn(rooms, trigger.dataset.room)) return;
    if (trigger.classList.contains('orbit-open-button')) trigger.hidden = false;
    trigger.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || dialog.open) return;
      event.preventDefault();
      openViewer(trigger);
    });
  });

  document.getElementById('room-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    clearFrames();
    room = null;
    canvas.style.cursor = '';
    opener?.focus();
    opener = null;
  });
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => navigate(az + (button.dataset.view === 'left' ? -1 : 1), el)));
  elevation.addEventListener('change', () => navigate(az, Number(elevation.value)));
  retry.addEventListener('click', requestFrame);
  zoomOut.addEventListener('click', () => setZoom(zoom - 1));
  zoomIn.addEventListener('click', () => setZoom(zoom + 1));
  document.getElementById('room-reset').addEventListener('click', () => {
    setZoom(0);
    if (az === 0 && el === 2) requestFrame();
    else navigate(0, 2);
  });

  canvas.addEventListener('keydown', event => {
    const keys = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]};
    if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      navigate(az + keys[event.key][0], el + keys[event.key][1]);
    } else if (room?.zoom && ['+', '=', '-', '0'].includes(event.key)) {
      event.preventDefault();
      setZoom(event.key === '0' ? 0 : zoom + (event.key === '-' ? -1 : 1));
    }
  });
  canvas.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0) return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, az, el};
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const xStep = room?.zoom ? Math.max(5, canvas.clientWidth / 48) : 10;
    const yStep = room?.zoom ? Math.max(24, canvas.clientHeight / 5) : 55;
    navigate(drag.az + (event.clientX - drag.x) / xStep, drag.el - (event.clientY - drag.y) / yStep);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, event => {
      if (drag?.id !== event.pointerId) return;
      drag = null;
      canvas.style.cursor = '';
    });
  }
  window.addEventListener('pagehide', () => {
    if (dialog.open) dialog.close();
    clearFrames();
  });
})();
