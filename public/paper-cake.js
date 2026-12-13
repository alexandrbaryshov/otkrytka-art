const css = document.createElement('style');
css.textContent =
  '@font-face{font-family:Hand;src:url(/assets/fonts/greetings/caveat.woff2)}\n@font-face{font-family:Round;src:url(/assets/fonts/mplusrounded1c-800-cyrillic.woff2)}\n@font-face{font-family:Soft;src:url(/assets/fonts/greetings/comfortaa.woff2)}\n';
document.head.append(css);
const fontsReady = Promise.all(
  ['Hand', 'Round', 'Soft'].map((f) => document.fonts.load('30px ' + f, 'День')),
);
function painter(canvas) {
  const c = canvas,
    g = c.getContext('2d'),
    { sin, cos, PI } = Math,
    cream = '#ffeed1',
    skin = '#ffdfa8',
    red = '#f35130',
    blue = '#0aa4ac',
    ink = '#392638',
    purple = '#54368b',
    white = '#fffaf1',
    mint = '#a4e4ed',
    yellow = '#ffcf38',
    colors = [red, blue, purple, yellow, mint, white];
  let seed = 3;
  function rnd() {
    return (seed = (seed * 16807) % 2147483647) / 2147483647;
  }
  const paper = document.createElement('canvas');
  paper.width = paper.height = 512;
  let p = paper.getContext('2d'),
    im = p.createImageData(512, 512);
  for (let i = 0; i < im.data.length; i += 4) {
    let v = rnd() * 255;
    im.data.set([v, v, v, 255], i);
  }
  p.putImageData(im, 0, 0);
  for (let i = 0; i < 12000; i++) {
    p.fillStyle = rnd() < 0.5 ? '#fff4' : '#0003';
    p.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 6, 1);
  }
  for (let i = 0; i < 7300; i++) {
    let x = rnd() * 512,
      y = rnd() * 512,
      a = rnd() * PI;
    p.beginPath();
    p.moveTo(x, y);
    p.lineTo(x + cos(a) * 9, y + sin(a) * 9);
    p.strokeStyle = rnd() < 0.5 ? '#fff6' : '#0005';
    p.lineWidth = 0.85;
    p.stroke();
  }
  let grain = g.createPattern(paper, 'repeat');
  function group(x, y, a, s, f) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.scale(s, s);
    f();
    g.restore();
  }
  function paint(path, color, d) {
    g.shadowColor = '#35102280';
    g.shadowBlur = d * 2;
    g.shadowOffsetX = d;
    g.shadowOffsetY = d * 1.6;
    g.fillStyle = color;
    g.fill(path);
    g.shadowBlur = g.shadowOffsetX = g.shadowOffsetY = 0;
    if (d) {
      g.save();
      g.clip(path);
      let grainScale = Math.min(0.65, 1.65 / g.getTransform().a);
      g.globalAlpha *= 0.093;
      g.scale(grainScale, grainScale);
      g.fillStyle = grain;
      g.fillRect(-900, -900, 1800, 1800);
      g.restore();
      g.strokeStyle = '#fff4';
      g.lineWidth = 0.44;
      g.stroke(path);
    }
  }
  function cut(path, color, d = 4) {
    paint(new Path2D(path), color, d);
  }
  function oval(x, y, w, h, color, d = 0) {
    let a = new Path2D();
    a.ellipse(x, y, w, h, 0, 0, PI * 2);
    paint(a, color, d);
  }
  function line(path, col, w) {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.stroke(new Path2D(path));
  }
  function ease(t) {
    let u = Math.max(0, Math.min(1, t));
    return u * u * (3 - 2 * u);
  }
  function draw(t, card) {
    g.setTransform(2, 0, 0, 2, 0, 0);
    let bg = g.createRadialGradient(226, 490, 80, 270, 480, 590);
    bg.addColorStop(0, '#ffab50');
    bg.addColorStop(1, '#ef7122');
    g.fillStyle = bg;
    g.fillRect(0, 0, 540, 960);
    let lower = ease((t - 2.26) / 0.94),
      r = ease((t - 2.5) / 1.35),
      z = ease((t - 3.6) / 3.7),
      k = ease((t - 5.4) / 1.95),
      a = t * PI * 2,
      walk = 1 - ease((t - 5.5) / 0.8),
      b = walk * sin(a),
      bob = walk * 7 * cos(2 * a),
      s = 1 + 1.18 * z;
    group(270 + 5 * b, 480 + bob - 43 * z, 0, s, () => {
      for (let [x, y, col] of [
        [-78, -313, '#ffe4ee'],
        [-32, -394, purple],
        [63, -369, blue],
        [39, -318, mint],
        [-57, -281, yellow],
        [-4, -309, red],
      ]) {
        x += 14 * sin(t * 2 + y / 200) + 123 * r;
        y += 6 * cos(t * 3 + x);
        line('M-38 34 Q' + x + ' -145 ' + x + ' ' + y, ink, 2.6);
        group(x, y, x / 680, 1, () => {
          cut('M0 70 C-110 27 -61 -68 0 -63 C69 -62 95 23 0 70', col, 9);
          cut('M-45 -10 Q-42 -49 -23 -37 Q-20 -33 -45 -10', white, 0);
        });
      }
      group(51 * (1 - r), 0, 0, 1, () => {
        for (let j of [1, -1])
          group(j * 41, 208, j * (0.55 * b * (1 - r) - 0.06 * r), 1, () => {
            let lift = walk * Math.max(0, j * cos(a)) * 29 + 22 * r * j * b;
            g.scale(1, 1 - lift / 210);
            group(0, 185, 0, 1, () => {
              g.scale(1 - 0.15 * r, 1);
              cut('M-37 -6 L33 -5 L39 37 L-54 37 Q-55 8 -37 -6', mint);
              cut('M-54 31 Q-51 13 -31 10 L-29 31 L39 30 L39 38 L-54 38Z', white, 1);
            });
            cut('M-49 -37 L48 -37 Q67 86 35 193 Q0 207 -39 190 L-53 65Z', purple);
          });
        line('M36 223 L42 260 Q11 252 1 232', '#39215c', 1.7);
        cut('M-44 14 Q-115 87 -109 217 Q-37 248 107 224 Q103 43 41 8Z', blue, 8);
        cut('M-41 9 L39 9 L42 37 Q0 56 -42 35Z', skin, 3);
        for (let i = -8; i <= 8; i++)
          group(i * 5, 44 - i * i * 0.14, -i * 0.055, 1, () => {
            g.fillStyle = i % 2 ? '#02778f' : mint;
            g.fillRect(-2.5, -5, 5, 10);
          });
        for (let i = -4; i <= 4; i++)
          group(i * 17, 88 + 3 * cos(i), 0.05 * i, 1, () => {
            cut('M-7 8L0 -6L7 8Z', i % 2 ? purple : white, 1);
            cut('M-6 -14 Q-3 -23 0 -18 Q5 -23 7 -14Z', i % 2 ? white : red, 1);
            g.fillStyle = i % 2 ? yellow : mint;
            g.fillRect(-2, 11, 4, 8);
          });
        group(0, -67, 0.05 * b, 1, () => {
          const side = 1 - r,
            center = -16 * side;
          // One paper silhouette, with the hair colour clipped to its outer edge.
          function pose(profile, front) {
            const values = front.match(/-?[0-9]+/g);
            let n = 0;
            return profile.replace(/-?[0-9]+/g, (v) => Number(v) * side + Number(values[n++]) * r);
          }
          const head = new Path2D(
            pose(
              'M-16 -47 Q7 -108 36 -55 Q68 -63 67 -14 Q93 18 67 33 Q62 73 24 67 Q-10 92 -76 57 L-67 20 L-86 9 Q-57 -27 -16 -47Z',
              'M-59 -32 Q-41 -91 1 -66 Q50 -80 63 -26 Q77 2 59 27 Q54 57 34 65 Q0 84 -39 63 L-55 39 L-59 10 Q-63 -14 -59 -32Z',
            ),
          );
          paint(head, skin, 8);
          g.save();
          g.clip(head);
          g.fillStyle = '#352a32';
          g.fill(
            new Path2D(
              pose(
                'M-16 -47 Q-10 -41 -5 -40 Q-1 -13 21 -7 L21 9 Q52 16 30 42 Q20 58 2 68 L36 84 L119 79 L112 -113 L-116 -115Z',
                'M-59 -32 Q-52 -21 -22 -32 Q-3 -23 14 -42 L23 -32 Q49 -22 58 9 Q61 18 61 30 L74 84 L119 79 L112 -113 L-116 -115Z',
              ),
            ),
          );
          g.globalAlpha = 0.12;
          g.fillStyle = grain;
          g.fillRect(-100, -100, 200, 200);
          g.restore();
          oval(56 - 21 * side, 23, 15, 14, skin);
          if (r > 0.4) oval(-55, 20, 15 * ease((r - 0.4) / 0.6), 14, skin);
          let nose = -74 * side,
            near = 28 - 69 * side,
            visible = ease((r - 0.13) / 0.87);
          let edge = center - 59,
            far = edge + 31 * visible;
          line('M' + near + ' 6 L' + (56 - 21 * side) + ' 12', red, 5);
          function lens(x, w) {
            group(x, 7, 0, 1, () => {
              g.scale(w, 1);
              oval(0, 0, 23, 23, red, 2);
              oval(0, 0, 18.7, 18.7, skin);
              line('M-7 -4 Q-11 8 -1 7 Q4 7 6 2', ink, 2.5);
              line('M-13 -8 Q-11 -13 -6 -14', white, 2);
              cut('M-10 -30 Q-9 -42 8 -27 Q-3 -30 -10 -26', ink, 1);
            });
          }
          if (visible > 0) {
            line('M' + far + ' 6 Q' + (far + near) / 2 + ' 0 ' + near + ' 6', red, 4);
            lens(far, visible);
          }
          if (r > 0.01) group(nose, 14, 0, ease(r * 3), () => cut('M6 -12 L-12 5 Q-9 10 7 10', skin, 1));
          lens(near, 1);

          group(-54 * side, 40, 0, 1, () => line('M-7 0 Q0 10 10 -3', ink, 2.4));
        });
        for (let j of [-1, 1]) {
          g.save();
          g.globalAlpha = 1 - ease(k * 6);
          let x = -165 * (1 - r) + j * 85,
            y = 99 + 159 * lower;
          let arm = 'M' + j * 64 + ' 95 Q' + j * 118 + ' ' + (y + 65) + ' ' + x + ' ' + y;
          g.lineCap = 'round';
          line(arm, '#15445080', 54);
          line(arm, blue, 51);
          g.lineCap = 'butt';
          group(x, y, -1.3 * (1 - r) + j * 0.32, 1, () => {
            for (let i = 0; i < 4; i++) {
              g.fillStyle = [white, yellow, white, red][i];
              g.fillRect(-25, -31 + i * 6, 50, 5);
            }
          });
          g.restore();
        }
      });
    });
    let cx = 270 - 114 * (1 - r) + 4 * b,
      cy = 480 - 24 * k + (-102 + 159 * lower) * (1 - k) + bob;
    group(cx, cy, 0.045 * b, 1 + 1.05 * z + 2.81 * k, () => {
      let h = 0.14 + 0.77 * k,
        depth = Math.sqrt(1 - h * h);
      // Follow the lower silhouette as the supporting tier changes.
      const zoom = 1 + 1.05 * z + 2.81 * k,
        gripX = Math.min(85 - 46 * k, 212 / zoom),
        reach = ease(k * 6);
      let gripY = 0;
      for (let i = 0; i < 4; i++) {
        const perspective = 1 + (0.22 + 0.12 * k) * k * i,
          radius = (70 + i * 9) / perspective;
        if (radius >= gripX)
          gripY = Math.max(
            gripY,
            ((49 * i + 50) * depth) / perspective + h * Math.sqrt(radius ** 2 - gripX ** 2),
          );
      }
      const support = 201 + (Math.min(gripY + 3, (873 - cy) / zoom) - 201) * reach;
      function hand(j, fn) {
        group(j * gripX, support, -j * 0.57 * k, 1 - 0.23 * k, () => {
          g.scale(j, 1);
          fn();
        });
      }
      for (let j of [-1, 1])
        hand(j, () => {
          if (reach) {
            g.save();
            g.globalAlpha = reach;
            cut('M-16 9 L17 8 Q23 36 14 89 L-29 89 Q-12 51 -16 9', blue, 5);
            for (let i = 0; i < 4; i++) {
              g.fillStyle = [red, white, yellow, white][i];
              g.fillRect(-16, 10 + i * 3, 34, 3);
            }
            g.restore();
          }
          if (reach < 1) {
            g.globalAlpha = 1 - reach;
            oval(0, 0, 29 - 12 * k, 17 - 8 * reach, skin, 4);
          }
        });
      for (let i = 3; i >= 0; i--) {
        // Perspective makes the tiers behind the tilted top recede.
        let w = (70 + i * 9) / (1 + (0.22 + 0.12 * k) * k * i),
          y = (i * 49 * depth) / (1 + (0.22 + 0.12 * k) * k * i),
          l = (50 * depth) / (1 + (0.22 + 0.12 * k) * k * i);
        group(0, y, 0, 1, () => {
          let wall = new Path2D();
          wall.moveTo(-w, 0);
          wall.lineTo(-w, l);
          wall.ellipse(0, l, w, w * h, 0, PI, 0, true);
          wall.lineTo(w, 0);
          wall.closePath();
          paint(wall, i % 2 ? '#f4dcbc' : white, 3);
          g.save();
          g.clip(wall);
          let ribbon = new Path2D();
          ribbon.ellipse(0, l * 0.48, w, w * h, 0, 0, PI);
          g.strokeStyle = [blue, ink, red, red][i];
          g.lineWidth = 6 * depth;
          if (i !== 2) g.stroke(ribbon);
          if (i === 2)
            for (let n = -8; n <= 8; n++)
              group(
                n * 9,
                l * 0.5 + 8 * cos(n * 5) + h * Math.sqrt(Math.max(0, w * w - n * n * 81)),
                n,
                1,
                () => {
                  g.fillStyle = colors[(n + 12) % 5];
                  g.fillRect(-2, -6, 4, 12);
                },
              );
          for (let n = -4; n <= 4; n++) {
            let x = (n * w) / 5;
            oval(x, h * Math.sqrt(w * w - x * x), w / 9, (n % 3 ? 9 : 16) * depth, i ? white : mint, 1);
          }
          g.restore();
          oval(0, 0, w, w * h, i ? white : mint, 3);
          if (!i) oval(0, 0, 64, 64 * h, cream, 1);
        });
      }
      let candles = 1 - ease((k - 0.05) / 0.34);
      if (candles > 0)
        for (let j = -1; j <= 1; j++)
          group(j * 16, -52 * h, j * 0.08, 1, () => {
            g.globalAlpha = candles;
            g.fillStyle = white;
            g.fillRect(-4, -38, 8, 39);
            for (let m = 0; m < 5; m++) line('M-4 ' + (-31 + m * 7) + 'l8 -5', j ? blue : red, 4);
            group(0, -40, 0.19 * sin(17 * t + j), 1, () => {
              cut('M0 0 Q-10 -2 1 -21 Q11 -4 0 0', red, 1);
              oval(0, -6, 3, 6, yellow);
            });
          });
      g.save();
      g.scale(1, h);
      g.globalAlpha = ease((k - 0.08) * 4);
      for (let i = 0; i < 42; i++)
        group(67 * cos((i * PI) / 21), 67 * sin((i * PI) / 21), i, 1, () =>
          oval(0, 0, 2.9, 2.9, i % 3 ? white : red, 1),
        );
      g.textAlign = 'center';
      const letters = Array.from('С днём рождения!');
      g.font = '10px Round';
      const widths = letters.map((v) => g.measureText(v).width + 0.8);
      let arc = widths.reduce((a, b) => a + b) / 50,
        angle = -arc / 2;
      letters.forEach((v, i) => {
        let step = widths[i] / 50;
        angle += step / 2;
        group(50 * sin(angle), 2 - 50 * cos(angle), angle, 1, () => {
          g.fillStyle = '#bd3725';
          g.fillText(v, 0, 0.5);
          g.fillStyle = '#ef522a';
          g.fillText(v, 0, 0);
        });
        angle += step / 2;
      });

      g.fillStyle = purple;
      g.font = 'bold 24px Hand';
      const widest = Math.max(
        1,
        ...card.names.map((v) => {
          const m = g.measureText(v.trim());
          return Math.max(m.width, m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
        }),
      );
      const nameHeight = Math.min(24, (24 * 62) / widest, 31 / Math.max(1, card.names.length));
      g.font = 'bold ' + nameHeight + 'px Hand';
      card.names.forEach((v, i) =>
        g.fillText(v.trim(), 0, -8 + nameHeight * 0.3 + (i - (card.names.length - 1) / 2) * nameHeight, 62),
      );
      for (let j of [-1, 1])
        group(j * 40, -7, j * 0.24, 1, () =>
          cut('M0 3 Q-8 -3 -3 -4 Q-1 -5 0 -2 Q3 -6 5 -3 Q6 0 0 3', red, 0.5),
        );
      g.fillStyle = ink;
      g.font = 'bold 7px Soft';
      card.rows.forEach((v, i) => g.fillText(v.trim(), 0, 13 + 7 * i, i === card.rows.length - 1 ? 74 : 90));
      g.fillStyle = purple;
      g.font = 'bold 9px Hand';
      card.signature.forEach((v, i) =>
        g.fillText(
          v.trim(),
          0,
          51 - 8 * (card.signature.length - 1 - i),
          i === card.signature.length - 1 ? 55 : 66,
        ),
      );

      g.restore();
      if (reach)
        for (let j of [-1, 1])
          hand(j, () => {
            g.globalAlpha = reach;
            cut(
              'M-17 3 Q-21 -2 -16 -9 L-10 -16 Q-5 -20 -2 -15 Q4 -21 8 -14 Q16 -17 17 -8 L18 1 Q15 16 2 16 Q-11 16 -17 3',
              skin,
              2,
            );
            line('M-2 -15 L-6 -7 M8 -14 L5 -6', '#d99867', 0.65);
          });
    });
    for (let i = 0; i < 65; i++) {
      let y = (t - 6.7) * 390 - i * 13;
      if (y > 0)
        group(
          270 + (y > 175 && y < 760 ? (i % 2 ? 1 : -1) * (247 + 18 * sin(i * 71)) : 247 * sin(i * 71)),
          y,
          t * 5 + i,
          1,
          () => {
            g.fillStyle = colors[i % 6];
            g.fillRect(-5, -9, 10 * cos(t * 6 + i), 18);
          },
        );
    }
    g.globalAlpha = 0.077;
    g.fillStyle = grain;
    g.fillRect(0, 0, 540, 960);
    g.globalAlpha = 1;
  }

  return draw;
}
function mix() {
  const { PI, sin } = Math;
  let rate = 44100,
    out = new Float32Array(rate * 15);
  function note(t, f, d, v, type = 0) {
    let prev = 0;
    for (let i = 0; i < rate * d; i++) {
      let u = i / rate,
        a = 2 * PI * f * u,
        n = Math.random() * 2 - 1;
      let value =
        type === 1
          ? n - prev
          : type === 2
            ? sin(a * (1 - u * 2)) + n * 0.2
            : sin(a) + 0.32 * sin(2.01 * a) + 0.13 * sin(3 * a);
      prev = n;
      out[Math.round(rate * t) + i] += v * value * Math.min(1, u * 200) * Math.exp((-5 * u) / d);
    }
  }
  [
    0, 4, 7, 12, 9, 7, 4, 2, 5, 9, 12, 14, 12, 9, 5, 4, 2, 7, 11, 14, 16, 14, 11, 7, 9, 12, 16, 19, 17, 16,
    14, 12, 7, 9, 11, 14, 12, 16, 19, 24, 16, 12, 7, 12, 17, 14, 9, 14, 19, 16, 12, 16, 14, 11, 7, 11, 12, 16,
    19, 24,
  ].forEach((m, i) => {
    note(i / 4, 392 * 2 ** (m / 12), 0.63, 0.119);
    if (i % 2 === 0)
      note(
        i / 4,
        98 *
          2 **
            (((i < 40 ? [0, 5, 7, 5, 7][Math.floor(i / 8)] : [0, 5, 0, 7, 0][Math.floor((i - 40) / 4)]) +
              (i % 4 ? 7 : 0)) /
              12),
        0.49,
        0.16,
      );
    if (i % 2 === 1 && i < 25) {
      note(i / 4, 155, 0.14, 0.17, 2);
      note(i / 4 - 0.06, 0, 0.22, 0.041, 1);
    }
  });
  for (let i = 0; i < 38; i++) note(6.71 + i * 0.033, 0, 0.055, 0.055, 1);
  note(5.65, 0, 1, 0.024, 1);
  const fade = 2 * rate;
  for (let i = 0; i < fade; i++) {
    const x = i / (fade - 1);
    out[out.length - 1 - i] *= x * x * (3 - 2 * x);
  }
  return out;
}

class CakeView extends HTMLElement {
  disconnectedCallback() {
    this.stop?.();
  }
}
customElements.define('paper-cake', CakeView);

export async function mount(slot, card, options, fill) {
  const view = document.createElement('paper-cake');
  view.style.cssText = 'display:block;position:relative;width:min(100%,var(--stage, 78svh) * .5625);margin:auto;color:#392638';
  view.innerHTML =
    '<canvas width="1080" height="1920" style="width:100%;display:block;border-radius:14px"></canvas><div style="position:absolute;inset:auto 0 2%;display:flex;justify-content:center;gap:6px"><button type="button">Смотреть</button></div>';
  const canvas = view.querySelector('canvas');
  const play = view.querySelector('button');
  play.style.cssText =
    'background:#fff6df;color:#472457;border-radius:24px;border:none;font:bold 14px system-ui;padding:9px 13px;cursor:pointer';
  slot.replaceChildren(view);
  // Keep words together where possible, including on later pages.
  const chunks = (s, n) =>
    s
      .replace(/\s+/gu, ' ')
      .trim()
      .match(new RegExp('.{1,' + n + '}(?:\\s|$)|.{1,' + n + '}', 'gu')) || [];
  const draw = painter(canvas);
  const next = play.cloneNode();
  next.setAttribute('aria-label', 'Следующая страница поздравления');
  play.after(next);
  const controls = play.parentElement;
  controls.style.flexWrap = 'wrap';
  for (const btn of controls.children) btn.style.cssText += ';font-size:13px;padding:8px';
  let pages,
    page,
    text,
    frame,
    audio,
    playing = false,
    revealed = false,
    redraw;
  function showPage(index) {
    page = index;
    text.rows = pages[page];
    next.textContent = page + 1 + '/' + pages.length + ' ›';
  }
  view.update = (data) => {
    const lines = chunks(data.message || '', 19);
    pages = [];
    for (let i = 0; i < Math.max(1, lines.length); i += 4) pages.push(lines.slice(i, i + 4));
    text = { names: chunks(data.name || '', 16), signature: chunks(data.signature || '', 16) };
    showPage(0);
    next.hidden = pages.length === 1;
    canvas.setAttribute('aria-label', [data.name, data.message, data.signature].filter(Boolean).join(' — '));
    slot.querySelector('article')?.remove();
    if (data.photoUrl || data.wishes?.length) {
      const extras = document.createElement('article');
      extras.style.cssText = 'overflow-wrap:anywhere;background:#fff3dc;padding:12px';
      fill(extras, { photoUrl: data.photoUrl, wishes: data.wishes });
      for (const img of extras.querySelectorAll('img')) img.style.maxWidth = '100%';
      slot.append(extras);
    }
    cancelAnimationFrame(redraw);
    if (!playing && (!options.playOnMount || revealed)) redraw = requestAnimationFrame(() => draw(10, text));
  };
  view.update(card);
  next.onclick = () => {
    showPage((page + 1) % pages.length);
    draw(10, text);
  };
  function closeAudio() {
    if (audio) audio.close().catch(() => {});
    audio = null;
  }
  function stop() {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(redraw);
    closeAudio();
    playing = false;
    play.textContent = 'Смотреть';
  }
  view.stop = stop;
  function finish() {
    stop();
    draw(10, text);
    play.textContent = 'Повторить';
    if (!revealed) {
      revealed = true;
      options.afterReveal?.();
    }
  }
  let begin;
  function startMusic() {
    closeAudio();
    if (!window.AudioContext) return;
    const ctx = (audio = new AudioContext());
    ctx
      .resume()
      .then(() => {
        if (ctx !== audio || !playing) return;
        const offset = Math.max(0, (performance.now() - begin) / 1000);
        if (offset >= 15) return;
        const source = ctx.createBufferSource();
        const samples = mix();
        source.buffer = ctx.createBuffer(1, samples.length, 44100);
        source.buffer.copyToChannel(samples, 0);
        source.connect(ctx.destination);
        source.start(0, offset);
      })
      .catch((error) => {
        if (ctx === audio) {
          console.error(error);
          closeAudio();
        }
      });
  }
  function start() {
    if (playing) return finish();
    cancelAnimationFrame(redraw);
    showPage(0);
    playing = true;
    play.textContent = 'Пропустить';
    draw(0, text);
    begin = performance.now();
    startMusic();
    let last = 0;
    function tick(now) {
      if (!view.isConnected || !view.getClientRects().length || view.closest('dialog:not([open])'))
        return stop();
      const i = Math.max(0, Math.floor((now - begin) * 0.015));
      if (i >= 225) return finish();
      if (i !== last && i <= 150) {
        draw(i / 15, text);
        last = i;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  play.onclick = start;
  await fontsReady;
  if (!view.isConnected || playing) return;
  if (options.playOnMount && !matchMedia('(prefers-reduced-motion: reduce)').matches) start();
  else if (options.playOnMount) finish();
  else draw(10, text);
}
