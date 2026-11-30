/* Start muted turntables when their cards are visible. The scene viewer stays interactive. */
(() => {
  'use strict';
  const videos = [...document.querySelectorAll('#gallery video[data-auto-turntable]')];
  if (!videos.length || typeof IntersectionObserver !== 'function') return;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const viewer = document.getElementById('room-viewer');
  const entries = new Map();

  function updateButton({video, button}) {
    const action = video.paused ? 'Play rotation' : 'Pause rotation';
    button.textContent = action;
    button.setAttribute('aria-label', action + ': ' + video.dataset.autoTurntable);
  }

  function sync(state) {
    const {video, visible, intent} = state;
    const mayPlay = visible && !document.hidden && !viewer?.open &&
      (intent ?? !reducedMotion.matches);
    if (!mayPlay) {
      if (!video.paused) video.pause();
    } else if (video.paused) {
      video.play().catch(() => updateButton(state));
    }
    updateButton(state);
  }

  const observer = new IntersectionObserver(changes => {
    for (const change of changes) {
      const state = entries.get(change.target);
      state.visible = change.isIntersecting && change.intersectionRatio >= .35;
      sync(state);
    }
  }, {threshold: [.35]});

  for (const video of videos) {
    const button = video.closest('figure').querySelector('.turntable-toggle');
    if (!button) continue;
    const state = {video, button, visible: false, intent: null};
    entries.set(video, state);
    video.muted = true;
    video.controls = false;
    button.hidden = false;
    button.addEventListener('click', () => {
      state.intent = video.paused;
      sync(state);
    });
    video.addEventListener('play', () => updateButton(state));
    video.addEventListener('pause', () => updateButton(state));
    updateButton(state);
    observer.observe(video);
  }

  const syncAll = () => entries.forEach(sync);
  document.addEventListener('visibilitychange', syncAll);
  reducedMotion.addEventListener?.('change', syncAll);
  if (viewer && typeof MutationObserver === 'function') {
    new MutationObserver(syncAll).observe(viewer, {attributes: true, attributeFilter: ['open']});
  }
})();
