// The first burst is part of the film. Overlap its falling pieces with the next launch.
const firstLaunch = 4;
const interval = 1.65;
const foil = ['#ffda79', '#ffeaba', '#dca449', '#fff6db', '#bf4852', '#ed9390'];

export function startConfetti(video) {
  const layer = document.createElement('canvas');
  layer.className = 'gatsby-confetti';
  layer.setAttribute('aria-hidden', 'true');
  layer.width = 768;
  layer.height = 1024;
  const ctx = layer.getContext('2d');
  if (!ctx) return;
  ctx.scale(2, 2);
  video.after(layer);

  // Two overlapping volleys per side, in the 384 × 512 coordinate space of the cover.
  const pieces = Array.from({ length: 160 }, (_, i) => ({
    side: i % 2 ? 1 : -1,
    delay: (i < 80 ? 0 : interval) + Math.random() ** 2 * 1.15,
    reach: 30 + Math.random() * 117,
    lift: 100 + Math.random() * 73,
    peak: .75 + Math.random() * .42,
    spin: 5 + Math.random() * 8,
    size: 2 + Math.random() * 3,
    color: foil[i % foil.length],
  }));

  function draw(time) {
    ctx.clearRect(0, 0, 384, 512);
    for (const p of pieces) {
      const age = (time - firstLaunch - p.delay) % (2 * interval);
      if (age < 0) continue;
      const angle = p.spin * age;
      const fall = age / p.peak - 1;
      const y = 316 + p.lift * (fall * fall - 1);
      if (y > 518) continue;
      const drift = p.reach * (1 - Math.exp(-age * 1.4)) + 7 * Math.sin(angle * .5);
      const x = 192 + p.side * (196 - drift);
      const flip = Math.cos(angle);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle * .6);
      ctx.scale(1, flip);
      ctx.fillStyle = flip > .92 ? '#fffcec' : p.color;
      ctx.fillRect(-p.size / 2, -p.size * .32, p.size, p.size * .64);
      ctx.restore();
    }
  }

  let frame;
  let previous = -1;
  function update() {
    const time = video.currentTime;
    if (time !== previous) {
      if (time >= firstLaunch || previous >= firstLaunch) draw(time);
      previous = time;
    }
    frame = requestAnimationFrame(update);
  }
  update();
  return () => {
    cancelAnimationFrame(frame);
    layer.remove();
  };
}
