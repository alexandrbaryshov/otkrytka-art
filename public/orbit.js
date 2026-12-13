// The preview shell and the player share the same time origin across lazy loading.
const starts = new WeakMap();
const icons = [
  'M12 2 6 10h3l-6 8h18l-6-8h3ZM12 18v4',
  'M12 16C4 13 4 2 12 2s8 11 0 14Zm0 0q4 3 0 6',
  'M3 10h18v11H3zM3 14q3 4 6 0 3 4 6 0 3 4 6 0M12 10V6m0-3v1',
  'M3 21 8 8l8 8zM6 14l5 5M13 8q4-1 2-6M17 11q2-4 5-2M19 5h1',
  'M12 2v6m0 8v6M2 12h6m8 0h6M5 5l4 4m6 6 4 4M5 19l4-4m6-6 4-4',
  'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 9v1m8-1v1M8 14q4 6 8 0',
  'M2 8h20v4H2zM4 12v9h16v-9M12 21V8C1 8 8-4 12 8c4-12 11 0 0 0',
  'M12 21 3 12C-2 4 8 0 12 7c4-7 14-3 9 5Z',
];

export function createOrbit(host, preview = false) {
  const dialog = host.closest('dialog');
  const now = performance.now();
  if (preview && dialog) starts.set(dialog, now);
  const start = starts.get(dialog) ?? now;
  if (!preview) starts.delete(dialog);
  const orbit = document.createElement('div');
  orbit.className = 'loading-orbit';
  orbit.setAttribute('aria-hidden', 'true');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const items = Array.from({length:3}, () => {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(icon.namespaceURI, 'path');
    icon.append(path);
    const trail = Array.from({length:6}, () => document.createElement('i'));
    orbit.append(...trail, icon);
    return {icon, path, trail};
  });

  function place(node, angle, size, alpha) {
    const depth = (1 + Math.cos(angle)) / 2;
    const x = 48 * Math.sin(angle);
    const y = 9 * Math.cos(angle) - x * .18;
    node.style.transform = `translate(-50%, -50%) translate(${x}px,${y}px) scale(${size * (.56 + .44 * depth)})`;
    node.style.opacity = String(alpha * (.32 + .68 * depth));
    node.style.zIndex = String(Math.round(depth * 100));
  }

  function draw(time) {
    const elapsed = Math.max(0, time - start);
    orbit.style.opacity = String(reduced ? 1 : Math.min(1, elapsed / 200));
    items.forEach(({icon, path, trail}, i) => {
      const turns = elapsed / 3000 + i / 3;
      const angle = 2 * Math.PI * turns;
      // At 5/12 of a turn the rear icon passes behind its neighbour.
      const crossing = turns - 5 / 12;
      const visibility = Math.min(1, Math.abs(crossing - Math.round(crossing)) * 19);
      const index = (6 + i + Math.ceil(crossing) * 3) % icons.length;
      if (path.getAttribute('d') !== icons[index]) path.setAttribute('d', icons[index]);
      place(icon, angle, 1, visibility);
      trail.forEach((dot, j) => place(dot, angle - .46 - j * .13, 1 - j * .12, .92 - j * .12));
    });
  }
  draw(now);
  let last = now;
  function tick(time) {
    if (!orbit.isConnected) return;
    if (time - last >= 30) {
      draw(time);
      last = time;
    }
    requestAnimationFrame(tick);
  }
  if (!reduced) requestAnimationFrame(tick);
  return orbit;
}
