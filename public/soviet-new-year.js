import { fillPostcardMessage } from './postcard-message.js';

const steps = [0.8, 1.6, 2.4, 3.2, 4];
const midnight = steps.at(-1);
const frostTime = midnight + 10;
const duration = 15;
const lights = [[72,205],[86,166],[165,85],[209,78],[251,51],[296,49],[333,73],[372,78],[417,114],[455,139],[495,177],[482,231],[491,296],[475,363],[95,363],[84,290],[240,334],[173,405],[412,420],[243,497],[137,548],[205,633],[337,605],[402,683],[479,628],[132,683]];

function bell(audio, time, pitch, volume, length, partials) {
  for (const [ratio, weight, decay = 1] of partials) {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const end = time + length * decay;
    tone.frequency.value = pitch * ratio;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume * weight, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(gain).connect(audio.destination);
    tone.start(time);
    tone.stop(end);
  }
}

function playSound(audio, start, music, towerChimes) {
  if (towerChimes) {
    // Close pairs give the bronze a slow beat. The high overtones die away first.
    const bronze = [
      [.5,.55,1.15], [1,1], [1.004,.34,.92], [1.19,.6,.87], [1.51,.22,.68],
      [2,.63,.75], [2.008,.24,.63], [2.7,.3,.43], [3.76,.23,.28],
      [4.06,.15,.19], [5.43,.13,.12], [6.8,.08,.08],
    ];
    const notes = [392, 293.66, 329.63, 246.94, 196];
    for (const [index, step] of steps.entries()) {
      const final = step === midnight;
      bell(audio, start + step, notes[index], final ? .092 : .082, final ? 3.2 : 2.6, bronze);
    }
  } else {
    const chime = [[1,1],[2.76,.25],[5.4,.12]];
    for (const [index, step] of steps.entries()) {
      bell(audio, start + step, index === 4 ? 147 : 185, .15, index === 4 ? 1.25 : .32, chime);
    }
  }
  if (!music) return;
  const track = audio.createBufferSource();
  const gain = audio.createGain();
  track.buffer = music;
  gain.gain.setValueAtTime(.66, start + midnight);
  gain.gain.setValueAtTime(.66, start + frostTime);
  gain.gain.linearRampToValueAtTime(0, start + duration);
  track.connect(gain).connect(audio.destination);
  track.start(start + midnight);
}

async function loadMusic(audio, signal) {
  if (!audio) return null;
  try {
    const response = await fetch('/assets/cards/new-year/soviet/soviet-new-year-music.mp3', {
      signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
    });
    return response.ok ? await audio.decodeAudioData(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

const clockHand = new Path2D('M0 -106 L-5 -89 L-2 -70 L-7 -61 L-4 -56 L-2 -47 L-2 6 L2 6 L2 -47 L4 -56 L7 -61 L2 -70 L5 -89 Z');

function drawClock(ctx, step) {
  ctx.save();
  ctx.translate(287, 199);
  ctx.fillStyle = '#a58b48';
  ctx.strokeStyle = '#d3b968';
  ctx.lineWidth = 1;
  ctx.save();
  ctx.scale(.8, .57);
  ctx.fill(clockHand);
  ctx.stroke(clockHand);
  ctx.restore();
  ctx.rotate((step - steps.length) * .165);
  ctx.scale(1, .8);
  ctx.fill(clockHand);
  ctx.stroke(clockHand);
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawFireworks(ctx, time) {
  const colors = ['#ffca29', '#ff4356', '#2efaff', '#ff5dcf', '#93ff4b', '#9a76ff'];
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let burst = 0; burst < 15; burst++) {
    const age = time - burst * .64;
    if (age < 0 || age >= 1.3) continue;
    const x = 55 + (burst * 157 % 447);
    const y = 55 + (burst * 91 % 265);
    ctx.globalAlpha = (1 - age / 1.3) * Math.min(1, age * 12);
    ctx.strokeStyle = colors[burst % colors.length];
    ctx.fillStyle = '#fff6d5';
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 11;
    for (let ray = 0; ray < 36; ray++) {
      const angle = ray * Math.PI * 2 / 36 + burst;
      const speed = 50 + (ray * 31 % 106);
      const radius = speed * age;
      const tail = Math.max(0, radius - 11);
      const fall = 30 * age ** 2;
      const tipX = x + Math.cos(angle) * radius;
      const tipY = y + Math.sin(angle) * radius + fall + 4 * age;
      ctx.lineWidth = ray % 3 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * tail, y + Math.sin(angle) * tail + fall);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      if (ray % 3 === 0) ctx.fillRect(tipX - 1, tipY - 1, 2, 2);
    }
  }
  ctx.restore();
}

function drawFrost(ctx, progress) {
  ctx.fillStyle = 'rgba(210,239,244,' + progress * .53 + ')';
  ctx.fillRect(0, 0, 557, 906);
  ctx.strokeStyle = '#efffff';
  for (let index = 0; index < 87; index++) {
    const edge = index % 4;
    const x = edge < 2 ? edge * 557 : index * 67 % 557;
    const y = edge < 2 ? index * 131 % 906 : (edge - 2) * 906;
    const angle = [0, Math.PI, Math.PI / 2, -Math.PI / 2][edge] + (index % 7 - 3) * .18;
    const length = (35 + index * 23 % 131) * progress;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = progress * (.26 + index % 5 * .12);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(length, 0);
    for (let twig = 1; twig <= 6; twig++) {
      const along = length * twig / 7;
      const size = (7 - twig) * length / 19;
      for (const side of [-1, 1]) {
        ctx.moveTo(along, 0);
        ctx.lineTo(along + size, size * side);
        ctx.moveTo(along + size * .5, size * side * .5);
        ctx.lineTo(along + size * .45, size * side * .95);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
}

class SovietNewYear extends HTMLElement {
  setup(card, scene) {
    this.innerHTML = '<div class="new-year-art"><img alt="Советская новогодняя открытка с елью и часами"><canvas width="557" height="906" hidden aria-hidden="true"></canvas></div><article class="new-year-message" hidden aria-label="Поздравление"></article><div class="new-year-controls"><button type="button">Оживить открытку</button><button type="button">Прочитать поздравление</button></div>';
    this.picture = this.querySelector('img');
    this.titleArt = new Image();
    this.titleArt.src = '/assets/cards/new-year/soviet/soviet-new-year-title.webp';
    this.picture.src = scene.coverImage;
    this.towerChimes = scene.towerChimes;
    this.canvas = this.querySelector('canvas');
    this.message = this.querySelector('article');
    [this.playButton, this.readButton] = this.querySelectorAll('button');
    if (this.demo) {
      this.playButton.textContent = 'Открыть открытку';
      this.readButton.remove();
    }
    this.playButton.onclick = () => this.play();
    this.readButton.onclick = () => this.finish();
    this.picture.decode().then(() => {
      if (!this.isConnected || !this.canvas.hidden) return;
      this.draw(0);
      this.canvas.hidden = false;
    }).catch(() => {});
    this.updateCard(card);
  }

  updateCard(card) {
    this.card = card;
    this.message.replaceChildren();
    fillPostcardMessage(this.message, card);
  }

  async play() {
    this.stop();
    this.playButton.disabled = true;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      this.finish();
      return;
    }
    const playback = this.playback = new AbortController();
    if (window.AudioContext) {
      this.audio = new AudioContext();
      this.audio.resume().catch(() => {});
    }
    try {
      const [, music] = await Promise.all([
        this.picture.decode(),
        loadMusic(this.audio, playback.signal),
        this.titleArt.decode(),
      ]);
      if (playback.signal.aborted) return;
      this.message.hidden = true;
      this.draw(0);
      this.canvas.hidden = false;
      const start = performance.now();
      if (this.audio) playSound(this.audio, this.audio.currentTime, music, this.towerChimes);
      const draw = now => {
        const time = Math.min(duration, (now - start) / 1000);
        this.draw(time);
        if (time < duration) this.frame = requestAnimationFrame(draw);
        else this.finish();
      };
      this.frame = requestAnimationFrame(draw);
    } catch {
      if (!playback.signal.aborted) this.finish();
    }
  }

  draw(time) {
    const ctx = this.canvas.getContext('2d');
    ctx.drawImage(this.picture, 0, 0, 557, 906);
    const step = steps.filter(at => at <= time).length;
    drawClock(ctx, step);
    for (const [index, [x, y]] of lights.entries()) {
      const wave = Math.sin(time * 3.7 + index * 1.6);
      const glow = ctx.createRadialGradient(x + 2 * wave, y, 0, x + 2 * wave, y, 17);
      glow.addColorStop(0, 'rgba(255,225,155,' + (.34 + .21 * wave) + ')');
      glow.addColorStop(1, 'rgba(255,211,125,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 20, y - 20, 40, 40);
    }
    if (time >= midnight) {
      const progress = Math.min(1, (time - midnight) / .75);
      const offset = 107 * (1 - progress) ** 2;
      ctx.drawImage(this.titleArt, 32, 799 + offset, 505, 49);
    }
    if (time >= midnight && time < frostTime) drawFireworks(ctx, time - midnight);
    if (time >= frostTime) drawFrost(ctx, Math.min(1, (time - frostTime) / (duration - frostTime)));
  }

  finish() {
    this.stop();
    this.message.hidden = false;
    this.playButton.disabled = false;
    this.playButton.textContent = this.demo ? 'Включить заново' : 'Посмотреть ещё раз';
    this.readButton.hidden = true;
    this.afterReveal?.();
    this.afterReveal = null;
  }

  stop() {
    this.playback?.abort();
    cancelAnimationFrame(this.frame);
    this.audio?.close().catch(() => {});
    this.audio = null;
  }

  disconnectedCallback() {
    this.stop();
  }
}

customElements.define('soviet-new-year', SovietNewYear);

export function renderNewYearCard(target, card, scene, options) {
  const current = target.firstElementChild;
  if (!options && current instanceof SovietNewYear && current.card.id === card.id) {
    current.updateCard(card);
    return;
  }
  const postcard = document.createElement('soviet-new-year');
  postcard.demo = options?.demo;
  postcard.afterReveal = options?.afterReveal;
  postcard.setup(card, scene);
  target.replaceChildren(postcard);
  if (options?.playOnMount) postcard.play();
}
