import { createOrbit } from './orbit.js';

// Drive the final dissolve from the media clock so it also follows buffering and playback speed.
export function playLetterFilm(surface, video, source, finished, soundtrack) {
  const events = new AbortController();
  const { signal } = events;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let previousTime = 0;
  let lastProgress = performance.now();
  let complete = false;
  const audio = soundtrack !== video ? soundtrack : null;
  const loader = soundtrack ? createLoader(video) : null;
  let buffering = Boolean(loader);
  let held = false;
  let readyAt = 0;
  let slowStart = false;
  const preloadDeadline = performance.now() + 1800;
  let prepared = false;
  let silent = !audio;
  function loading() {
    if (!loader || loader.parentNode) return;
    if (loader.classList.contains('resuming')) loader.querySelector('.loading-orbit').replaceWith(createOrbit(video));
    video.parentNode.append(loader);
  }
  function resume() {
    if (complete || video.ended || (!silent && audio.readyState < 3)) return;
    if (buffering) {
      const now = performance.now();
      // Some mobile browsers only fetch metadata until play() is called.
      if (video.readyState < 3 && now < preloadDeadline) return;
      if (video.readyState >= 3) {
        readyAt ||= now;
        const ranges = video.buffered;
        // A slow first chunk can leave less than a second buffered even after the initial wait.
        const target = Math.min(slowStart || now - readyAt < 1000 ? 3 : 1.5, video.duration);
        if (now - readyAt < 4000 && (!ranges.length || ranges.start(0) > .05 || ranges.end(0) < target)) {
          // Chrome may suspend preload after a small initial range. Let it
          // continue fetching with the playback clock held at zero.
          if (!held && video.networkState === HTMLMediaElement.NETWORK_IDLE) {
            slowStart = ranges.length && ranges.end(0) < .7;
            try { video.playbackRate = 0; }
            catch { buffering = false; resume(); return; }
            held = true;
            video.play().catch(close);
          }
          return;
        }
      }
      buffering = false;
      if (held) {
        video.playbackRate = 1;
        if (!video.paused && video.readyState >= 3) playing();
      }
    }
    if (video.paused) video.play().catch(error => {
      if (error.name !== 'AbortError') close();
    });
  }
  function withoutMusic() {
    silent = true;
    resume();
  }
  function canSeekMusic() {
    const ranges = audio.seekable;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= video.currentTime && video.currentTime <= ranges.end(i)) return true;
    }
    return false;
  }
  function playing() {
    if (video.paused || buffering) return;
    loader?.querySelector("img")?.remove();
    loader?.remove();
    loader?.classList.add("resuming");
    if (!prepared && surface.message) {
      prepared = true;
      // Load the greeting fonts before the first visible frame.
      for (const node of surface.message.querySelectorAll('.postcard-name, .postcard-words, .postcard-sign')) {
        const style = getComputedStyle(node);
        const font = style.fontStyle + ' ' + style.fontWeight + ' 16px ' + style.fontFamily;
        document.fonts.load(font, node.textContent).catch(() => {});
      }
      surface.ending?.decode().catch(() => {});
    }
    if (!silent && audio.paused && !audio.ended) {
      if (Math.abs(audio.currentTime - video.currentTime) > .05 && canSeekMusic()) audio.currentTime = video.currentTime;
      audio.play().catch(error => {
        if (error.name !== 'AbortError') withoutMusic();
      });
    }
  }
  function close() {
    if (complete) return;
    complete = true;
    events.abort();
    loader?.remove();
    if (audio) {
      if (video.playbackRate !== 1) video.playbackRate = 1;
      if (!video.ended && (video.error || document.hidden)) audio.pause();
    }
    cancelAnimationFrame(frame);
    video.pause();
    if (held) video.playbackRate = 1;
    finished();
    // Abort the remaining download when a viewer skips the film.
    if (!video.ended && video.hasAttribute("src")) {
      video.removeAttribute("src");
      video.load();
    }
    surface.style.removeProperty("--film-reveal");
  }
  function update(now) {
    if (buffering) resume();
    if (video.currentTime !== previousTime) {
      previousTime = video.currentTime;
      lastProgress = now;
    }
    if (video.ended || video.error || now - lastProgress > (loader ? 30000 : 6500)) {
      close();
      return;
    }
    if (!silent && !audio.paused && !video.paused && !audio.seeking && !audio.ended) {
      const drift = audio.currentTime - video.currentTime;
      // Keep the soundtrack continuous. Correct the picture with hysteresis for noisy clocks.
      const rate = video.playbackRate;
      if (rate === 1 || rate === .97 || rate === 1.03) {
        let next = rate;
        if (drift > .06) next = 1.03;
        else if (drift < -.06) next = .97;
        else if (Math.abs(drift) < .02 || (rate - 1) * drift < 0) next = 1;
        if (rate !== next) video.playbackRate = next;
      }
    }
    const remaining = video.duration - video.currentTime;
    const ratio = Number.isFinite(remaining) ? Math.min(1, Math.max(0, 1 - remaining)) : 0;
    const reveal = ratio * ratio * (3 - 2 * ratio);
    if (!soundtrack || surface.inscription) surface.style.setProperty("--film-reveal", String(reveal));
    frame = requestAnimationFrame(update);
  }
  video.addEventListener("ended", close, { signal });
  video.addEventListener("error", close, { signal });
  motion.addEventListener("change", () => { if (motion.matches) close(); }, {signal});
  document.addEventListener("visibilitychange", () => { if (document.hidden) close(); }, {signal});
  if (loader) video.preload = "auto";
  if (video.getAttribute("src") !== source) video.src = source;
  else video.currentTime = 0;
  loading();
  video.addEventListener('playing', playing, {signal});
  video.addEventListener('waiting', () => {
    if (video.ended || video.readyState >= 3) return;
    loading();
    audio?.pause();
  }, {signal});
  if (audio) {
    audio.preload = 'auto';
    // Prime the element during the tap, without letting its clock run ahead.
    audio.play().catch(() => {});
    audio.pause();
    audio.addEventListener('canplay', resume, {signal});
    audio.addEventListener('error', withoutMusic, {signal});
    audio.addEventListener('waiting', () => {
      if (audio.paused || audio.readyState >= 3 || video.ended) return;
      loading();
      video.pause();
      audio.pause();
    }, {signal});
    if (audio.error) silent = true;
  }
  resume();
  frame = requestAnimationFrame(update);
  return close;
}

function createLoader(video) {
  const layer = document.createElement('div');
  layer.className = 'film-loading';
  layer.setAttribute('role', 'status');
  layer.setAttribute('aria-label', 'Открываем открытку');
  const hint = document.createElement('small');
  hint.textContent = 'Ждём загрузки…';
  layer.append(createOrbit(video), hint);
  if (video.poster) {
    const image = new Image();
    image.alt = '';
    image.src = video.poster;
    image.style.objectFit = getComputedStyle(video).objectFit;
    layer.prepend(image);
  }
  return layer;
}
