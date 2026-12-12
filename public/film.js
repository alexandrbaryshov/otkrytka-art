// Drive the final dissolve from the media clock so it also follows buffering and playback speed.
export function playLetterFilm(surface, video, source, finished) {
  const events = new AbortController();
  const { signal } = events;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let previousTime = 0;
  let lastProgress = performance.now();
  let complete = false;
  function close() {
    if (complete) return;
    complete = true;
    events.abort();
    cancelAnimationFrame(frame);
    video.pause();
    finished();
    // Abort the remaining download when a viewer skips the film.
    if (!video.ended && video.hasAttribute("src")) {
      video.removeAttribute("src");
      video.load();
    }
    surface.style.removeProperty("--film-reveal");
  }
  function update(now) {
    if (video.currentTime !== previousTime) {
      previousTime = video.currentTime;
      lastProgress = now;
    }
    if (video.ended || video.error || now - lastProgress > 6500) {
      close();
      return;
    }
    const remaining = video.duration - video.currentTime;
    const ratio = Number.isFinite(remaining) ? Math.min(1, Math.max(0, 1 - remaining)) : 0;
    const reveal = ratio * ratio * (3 - 2 * ratio);
    surface.style.setProperty("--film-reveal", String(reveal));
    frame = requestAnimationFrame(update);
  }
  video.addEventListener("ended", close, { signal });
  video.addEventListener("error", close, { signal });
  motion.addEventListener("change", () => { if (motion.matches) close(); }, {signal});
  document.addEventListener("visibilitychange", () => { if (document.hidden) close(); }, {signal});
  if (video.getAttribute("src") !== source) video.src = source;
  else video.currentTime = 0;
  video.play().catch(close);
  frame = requestAnimationFrame(update);
  return close;
}
