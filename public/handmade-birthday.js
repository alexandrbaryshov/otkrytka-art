const titleWords = ['С', 'днём', 'рождения'];
const musicUrl = '/assets/cards/birthday/handmade/handmade-birthday-music.mp3';
const musicDelay = 1450;
const letterDelay = 5000;
const musicLeadIn = .72;
const letters = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ru', { granularity: 'grapheme' }) : null;
const balloons = [
  [49, 36, -8, .94, 'teal'], [33, 46, -22, 1.02, 'blue'], [66, 42, 16, 1.04, 'red'],
  [57, 50, 9, 1.06, 'gold'], [24, 58, -24, .9, 'gold'], [43, 52, -13, .98, 'red'],
  [55, 64, 15, 1.13, 'teal'], [76, 57, 23, .93, 'blue'], [34, 71, -18, 1.03, 'coral'],
  [66, 70, 15, 1.08, 'red'], [48, 77, -5, 1.13, 'yellow'],
];
const colors = ['red', 'teal', 'gold', 'blue', 'coral', 'yellow'];

function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

function paperTitle(tag, className) {
  const title = node(tag, className);
  title.setAttribute('aria-hidden', 'true');
  for (const word of titleWords) {
    const row = node('span', 'handmade-title-word');
    for (const character of word) row.append(node('span', 'handmade-title-letter', character));
    title.append(row);
  }
  return title;
}

function bouquet() {
  const bunch = node('div', 'handmade-bouquet');
  for (const [x, y, angle, size, color] of balloons) {
    const stem = node('span', 'handmade-stem');
    stem.style.cssText = `--x:${x}%;--y:${y}%;--tilt:${angle}deg;--size:${size};--stagger:${((x + y) % 7) * 16}ms`;
    const balloon = node('span', 'handmade-balloon paper-' + color);
    const fold = node('span', 'handmade-balloon-cutout');
    fold.append(node('span', 'handmade-balloon-face'), node('span', 'handmade-balloon-face'));
    balloon.append(fold);
    stem.append(balloon);
    bunch.append(stem);
  }
  return bunch;
}

function confetti() {
  const burst = node('div', 'handmade-burst');
  burst.setAttribute('aria-hidden', 'true');
  for (const [side, paletteOffset] of [['left', 0], ['right', 3]]) {
    const emitter = node('div', 'handmade-burst-side handmade-burst-side--' + side);
    for (let i = 0; i < 15; i++) {
      const piece = node('span', 'handmade-burst-piece paper-' + colors[(i + paletteOffset) % colors.length]);
      piece.style.cssText = `--flight-out:${9 + (i * 7) % 21}cqw;--flight-up:${-14 - (i * 13) % 30}cqw;`
        + `--flight-down:${5 + (i * 11) % 18}cqw;--flight-spin:${138 + i * 37}deg;`
        + `--flight-duration:${750 + (i * 97) % 240}ms`;
      emitter.append(piece);
    }
    const ribbonColors = side === 'left' ? ['red', 'gold', 'teal'] : ['blue', 'coral', 'gold'];
    for (const [index, color] of ribbonColors.entries()) {
      const streamer = node('span', 'handmade-streamer paper-' + color);
      streamer.style.cssText = `--flight-out:${16 + index * 5}cqw;--flight-up:${-34 + index * 10}cqw;`
        + `--flight-down:${6 + index * 6}cqw;--flight-spin:${128 + index * 48}deg;`
        + `--flight-duration:${1360 + index * 160}ms;--ribbon-angle:${-26 + index * 45}deg`;
      emitter.append(streamer);
    }
    burst.append(emitter);
  }
  return burst;
}

function textLine(tag, className, text, stagger, animate) {
  const line = node(tag, className);
  if (!animate || !text) {
    line.textContent = text || '';
    return line;
  }
  const spoken = node('span', 'handmade-accessible', text);
  const visual = node('span', 'handmade-letter-run');
  visual.setAttribute('aria-hidden', 'true');
  const characters = letters ? Array.from(letters.segment(text), item => item.segment) : Array.from(text);
  for (const segment of characters) {
    if (/^\s+$/u.test(segment)) {
      visual.append(segment);
    } else {
      const letter = node('span', 'handmade-ink', segment);
      letter.style.animationDelay = `${Math.round(380 + stagger.index * stagger.step)}ms`;
      visual.append(letter);
      stagger.index++;
    }
  }
  line.append(spoken, visual);
  return line;
}

class BirthdayPostcard extends HTMLElement {
  setup(card, { beforeOpen, afterReveal, open = false }) {
    this.className = 'handmade-birthday';
    this.setAttribute('role', 'article');
    this.setAttribute('aria-label', 'Подарок «С днём рождения»');
    this.stage = node('div', 'handmade-stage');
    this.stage.tabIndex = -1;
    this.stage.setAttribute('role', 'group');
    this.stage.setAttribute('aria-label', 'Подарок');
    const gift = node('div', 'handmade-gift');
    gift.setAttribute('aria-hidden', 'true');
    const boxBody = node('div', 'handmade-box-body');
    boxBody.append(node('span', 'handmade-box-ribbon'), node('span', 'handmade-box-tag'));
    const lid = node('div', 'handmade-box-lid');
    lid.append(node('span', 'handmade-box-bow'));
    gift.append(boxBody, lid);
    const popUp = node('div', 'handmade-pop-up');
    popUp.setAttribute('aria-hidden', 'true');
    popUp.append(bouquet());
    const letter = node('div', 'handmade-letter');
    this.page = node('div', 'handmade-message-page');
    this.page.tabIndex = 0;
    this.page.inert = !open;
    this.page.setAttribute('role', 'region');
    this.page.setAttribute('aria-label', 'Поздравление');
    letter.append(this.page);
    this.opener = node('button', 'handmade-open');
    this.opener.type = 'button';
    this.opener.hidden = open;
    this.opener.append(node('span', 'handmade-open-label', 'Открыть подарок'));
    this.opener.addEventListener('click', () => this.openCard(beforeOpen, afterReveal));
    this.musicButton = node('button', 'handmade-music', '♬');
    this.musicButton.type = 'button';
    this.musicButton.hidden = !open;
    this.musicButton.setAttribute('aria-label', 'Музыка');
    this.musicButton.setAttribute('aria-pressed', 'false');
    this.musicButton.addEventListener('click', () => {
      if (this.audioContext) this.stopMusic();
      else this.playMusic();
    });
    const title = paperTitle('div', 'handmade-headline');
    this.stage.append(title, gift, popUp, letter, this.opener, confetti(), this.musicButton);
    this.append(this.stage);
    if (open) {
      this.dataset.open = '';
      this.dataset.letter = '';
    }
    this.updateCard(card);
  }

  updateCard(card, animate = false) {
    this.card = card;
    const name = card.name || '';
    const message = card.message || '';
    const signature = card.signature || '';
    const stagger = { index: 0, step: Math.min(39, 1170 / Math.max(1, name.length + message.length + signature.length)) };
    const body = node('div', 'handmade-message');
    if (name) body.append(textLine('h2', 'postcard-name', name, stagger, animate));
    if (message) body.append(textLine('p', 'postcard-words', message, stagger, animate));
    if (card.photoUrl) {
      const photo = node('img', 'handmade-photo');
      photo.src = card.photoUrl;
      photo.alt = 'Фотография к поздравлению';
      photo.loading = 'lazy';
      photo.decoding = 'async';
      body.append(photo);
    }
    if (signature) body.append(textLine('p', 'handmade-signature', signature, stagger, animate));
    for (const wish of card.wishes || []) {
      const entry = node('div', 'handmade-wish');
      if (wish.message) entry.append(node('p', 'postcard-words', wish.message));
      if (wish.signature) entry.append(node('p', 'handmade-signature', wish.signature));
      body.append(entry);
    }
    this.page.replaceChildren(body);
  }

  async openCard(beforeOpen, afterReveal) {
    if (this.opener.disabled || this.opener.hidden) return;
    const focusPage = document.activeElement === this.opener;
    this.opener.disabled = true;
    const audio = this.prepareMusic();
    try {
      const card = beforeOpen ? await beforeOpen() : this.card;
      if (!card || !this.isConnected) {
        this.stopMusic();
        return;
      }
      this.card = card;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.dataset.open = '';
      if (!reduced) this.dataset.animate = '';
      this.opener.hidden = true;
      if (focusPage && [this.opener, document.body].includes(document.activeElement)) {
        this.stage.focus({ preventScroll: true });
      }
      const reveal = () => this.revealLetter(!reduced, afterReveal);
      this.musicTimer = window.setTimeout(async () => {
        this.musicButton.hidden = false;
        const playing = await this.playMusic(audio, !reduced);
        if (playing && this.isConnected && !this.hasAttribute('data-letter')) {
          clearTimeout(this.letterTimer);
          this.letterTimer = window.setTimeout(reveal, letterDelay);
        }
      }, musicDelay);
      if (reduced) reveal();
      else this.letterTimer = window.setTimeout(reveal, musicDelay + letterDelay);
    } catch {
      this.stopMusic();
    } finally {
      this.opener.disabled = false;
    }
  }

  revealLetter(animate, afterReveal) {
    this.updateCard(this.card, animate);
    this.dataset.letter = '';
    this.page.inert = false;
    if (document.activeElement === this.stage) this.page.focus({ preventScroll: true });
    afterReveal?.();
  }

  prepareMusic() {
    if (!window.AudioContext) return null;
    let context;
    try { context = new AudioContext(); }
    catch { return null; }
    this.audioContext = context;
    // Reserve audio playback from the opening gesture while a published card loads.
    const buffer = Promise.all([
      context.resume(),
      fetch(musicUrl).then(response => {
        if (!response.ok) throw new Error('Music unavailable');
        return response.arrayBuffer();
      }),
    ]).then(([, bytes]) => context.state !== 'closed' && context.decodeAudioData(bytes)).catch(() => null);
    return { context, buffer };
  }

  async playMusic(music = this.prepareMusic(), beforeLetter = false) {
    if (!music) return false;
    const { context, buffer } = music;
    const track = await buffer;
    if (this.audioContext !== context) return false;
    if (!track || (beforeLetter && this.hasAttribute('data-letter'))) {
      this.stopMusic();
      return false;
    }
    const sound = context.createBufferSource();
    sound.buffer = track;
    sound.connect(context.destination);
    sound.onended = () => {
      if (this.audioContext === context) this.stopMusic();
    };
    sound.start(0, musicLeadIn);
    this.musicButton.setAttribute('aria-pressed', 'true');
    return true;
  }

  stopMusic() {
    clearTimeout(this.musicTimer);
    if (this.dataset.open && this.musicButton) this.musicButton.hidden = false;
    const context = this.audioContext;
    this.audioContext = null;
    this.musicButton?.setAttribute('aria-pressed', 'false');
    if (context && context.state !== 'closed') context.close().catch(() => {});
  }

  disconnectedCallback() {
    clearTimeout(this.letterTimer);
    this.stopMusic();
  }
}

customElements.define('birthday-postcard', BirthdayPostcard);

export function renderBirthdayCard(target, card, options) {
  const current = target.firstElementChild;
  if (!options && current instanceof BirthdayPostcard && current.card.id === card.id) {
    current.updateCard(card);
    return;
  }
  const scene = document.createElement('birthday-postcard');
  scene.setup(card, options || {});
  target.replaceChildren(scene);
  if (options?.playOnMount) scene.opener.click();
}
