import { playLetterFilm } from './film.js';
import { fillPostcardMessage } from './postcard-message.js';
import { birthdayMusic, birthdaySceneFor, templateFor } from './templates.js';

const scenes = {
  anime: {
    label: 'В стиле аниме',
    opening: '/assets/cards/birthday/anime/anime-birthday-opening.webp',
    ending: '/assets/cards/birthday/anime/anime-birthday-ending.webp',
    video: '/assets/cards/birthday/anime/anime-birthday.mp4',
    music: birthdayMusic.anime,
    endingDescription: 'с днем рождения',
  },
  soviet: {
    label: 'В стиле советской открытки',
    opening: '/assets/cards/birthday/soviet/soviet-birthday-opening.webp',
    ending: '/assets/cards/birthday/soviet/soviet-birthday-ending.webp',
    video: '/assets/cards/birthday/soviet/soviet-birthday.mp4',
    music: birthdayMusic.soviet,
    endingDescription: 'Полевые цветы заполняют открытку',
  },
  handmade: {
    label: 'В стиле бумажной аппликации',
    opening: '/assets/cards/birthday/paper/paper-birthday-opening.webp',
    ending: '/assets/cards/birthday/paper/paper-birthday-cake.webp',
    video: '/assets/cards/birthday/paper/paper-birthday.mp4',
    music: birthdayMusic.handmade,
    endingDescription: 'Торт с посыпкой, вид сверху',
    title: 'С днем рождения!',
    duration: 20_000,
  },
  hero: {
    label: 'В стиле Гэтсби',
    opening: '/assets/cards/birthday/gatsby/gatsby-birthday-cover.webp',
    ending: '/assets/cards/birthday/gatsby/gatsby-birthday-ending.webp',
    video: '/assets/cards/birthday/gatsby/gatsby-birthday.mp4',
    music: birthdayMusic.hero,
    endingDescription: 'Тост Гэтсби и золотая надпись «С днем рождения!»',
    stopMusicOnReveal: true,
  },
  funny: {
    label: 'В стиле Universal',
    ending: '/assets/cards/birthday/orbit/cover.webp',
    video: '/assets/cards/birthday/orbit/orbit.mp4',
    music: birthdayMusic.funny,
    endingDescription: 'Земля, салют и золотая надпись «С днём рождения!»',
  },
};
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let titleCount = 0;

function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(text, className, onClick) {
  const control = node('button', className, text);
  control.type = 'button';
  control.addEventListener('click', onClick);
  return control;
}

function cakeTitle(title) {
  const ns = 'http://www.w3.org/2000/svg';
  const heading = node('h2', 'birthday-cake-title');
  heading.setAttribute('aria-label', title);
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 540 225');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.id = 'birthday-cake-arc-' + ++titleCount;
  path.setAttribute('d', 'M 49 171 Q 270 -61 491 171');
  path.setAttribute('fill', 'none');
  const text = document.createElementNS(ns, 'text');
  text.setAttribute('text-anchor', 'middle');
  const line = document.createElementNS(ns, 'textPath');
  line.setAttribute('href', '#' + path.id);
  line.setAttribute('startOffset', '50%');
  const icing = ['#d14a60', '#bc481e', '#aa6e03', '#007e75', '#2e729d', '#744da2'];
  Array.from(title).forEach((letter, index) => {
    const piped = document.createElementNS(ns, 'tspan');
    piped.setAttribute('color', icing[index % icing.length]);
    piped.textContent = letter;
    line.append(piped);
  });
  text.append(line);
  svg.append(path, text);
  heading.append(svg);
  return heading;
}

export function preloadBirthdayVideo(theme) {
  const video = node('video', 'birthday-film-video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = scenes[theme].video;
  return video;
}

class BirthdayFilm extends HTMLElement {
  setup(card, { beforeOpen, afterReveal, demo, media, open = !beforeOpen } = {}) {
    this.scene = scenes[card.theme];
    const birthday = birthdaySceneFor(templateFor(card.theme, card.templateVersion), card.holiday);
    this.confetti = birthday?.confetti;
    const opening = this.scene.opening || birthday.coverImage;
    this.setAttribute('role', 'article');
    this.setAttribute('aria-label', this.scene.label);
    this.beforeOpen = beforeOpen;
    this.afterReveal = afterReveal;

    const stage = this.stage = node('div', 'birthday-film-stage');
    this.cover = node('img', 'birthday-film-still');
    this.cover.src = opening;
    this.cover.alt = '';
    this.ending = node('img', 'birthday-film-still');
    this.ending.src = this.scene.ending;
    this.ending.alt = this.scene.endingDescription;
    this.video = media?.birthdayVideo || node('video', 'birthday-film-video');
    this.video.poster = opening;
    this.video.muted = true;
    this.video.playsInline = true;
    if (!media?.birthdayVideo) this.video.preload = 'none';
    this.video.setAttribute('aria-hidden', 'true');
    this.message = node('div', 'birthday-film-message');
    this.message.tabIndex = 0;
    this.message.setAttribute('role', 'region');
    this.message.setAttribute('aria-label', 'Поздравление');
    stage.append(this.cover, this.video, this.ending);
    if (this.scene.title) {
      this.inscription = cakeTitle(this.scene.title);
      stage.append(this.inscription);
    }
    stage.append(this.message);

    const controls = this.controls = node('div', 'birthday-film-controls');
    this.play = button('Открыть открытку', 'primary', () => this.open());
    this.skip = button('К поздравлению', 'secondary', () => this.skipFilm());
    this.sound = button('Включить музыку', 'secondary', () => this.toggleMusic());
    this.sound.hidden = true;
    this.demo = demo;
    controls.append(this.play);
    if (!demo) controls.append(this.skip, this.sound);
    this.audio = media || new Audio();
    this.audio.preload = 'none';
    if (!media) this.audio.src = this.scene.music;
    this.audio.addEventListener('playing', () => this.updateMusic());
    this.audio.addEventListener('pause', () => this.updateMusic());
    this.audio.addEventListener('ended', () => { this.sound.hidden = true; });
    this.audio.addEventListener('error', () => { this.sound.hidden = true; });

    this.append(stage, controls);
    if (this.scene.title && !demo) this.setupDialog();
    this.updateCard(card);
    this.setPhase(open ? 'message' : 'cover');
  }

  setupDialog() {
    this.dialog = node('dialog', 'birthday-film-dialog');
    this.dialog.setAttribute('aria-label', this.scene.label);
    this.dismiss = button('Закрыть показ', 'secondary birthday-film-dismiss', () => this.closeDialog());
    this.dismiss.hidden = true;
    this.controls.prepend(this.dismiss);
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.closeDialog();
    });
    this.append(this.dialog);
  }

  closeDialog() {
    if (this.closeFilm || this.revealTimer) this.skipFilm();
    this.dialog.close();
    this.dismiss.hidden = true;
    this.insertBefore(this.stage, this.dialog);
    this.insertBefore(this.controls, this.dialog);
    this.message.focus({preventScroll:true});
  }

  updateCard(card) {
    this.card = card;
    this.message.replaceChildren();
    fillPostcardMessage(this.message, card);
  }

  setPhase(phase) {
    this.dataset.phase = phase;
    this.cover.hidden = phase !== 'cover';
    this.video.hidden = phase !== 'playing';
    const hasEnding = phase === 'message' || phase === 'title';
    this.ending.hidden = !hasEnding && !(this.inscription && phase === 'playing');
    if (this.inscription) this.inscription.hidden = !hasEnding;
    this.message.hidden = phase !== 'message';
    this.play.hidden = phase === 'playing' || phase === 'title' || (phase === 'message' && motion.matches);
    this.skip.hidden = phase !== 'playing' && phase !== 'title';
    this.play.textContent = phase === 'cover' ? 'Открыть открытку' :
      this.demo ? 'Включить заново' : this.played ? 'Смотреть снова' : 'Смотреть анимацию';
  }

  async open() {
    if (this.play.disabled) return;
    const focused = document.activeElement === this.play;
    this.play.disabled = true;
    if (!motion.matches) {
      this.audio.currentTime = 0;
      this.sound.hidden = false;
      this.audio.preload = 'none';
      if (this.beforeOpen) this.audio.play().catch(() => {});
      this.audio.pause();
      this.updateMusic();
    }

    try {
      if (this.beforeOpen) {
        const card = await this.beforeOpen();
        if (!card || !this.isConnected) {
          this.audio.pause();
          this.sound.hidden = true;
          return;
        }
        this.updateCard(card);
        this.beforeOpen = null;
      }
      if (motion.matches) {
        this.showMessage(focused);
        return;
      }

      this.setPhase('playing');
      const started = performance.now();
      if (this.dialog && !this.dialog.open) {
        this.dialog.append(this.stage, this.controls);
        this.dismiss.hidden = false;
        this.dialog.showModal();
      }
      if (focused && [this.play, document.body].includes(document.activeElement)) {
        this.skip.focus({preventScroll:true});
      }
      let stopConfetti;
      const close = this.closeFilm = playLetterFilm(this, this.video, this.scene.video, () => {
        stopConfetti?.();
        this.closeFilm = null;
        if (!this.isConnected) return;
        if (!this.scene.duration || !this.video.ended || this.skipping || motion.matches || document.hidden) {
          this.showMessage(document.activeElement === this.skip);
          return;
        }
        this.setPhase('title');
        const elapsed = this.audio.currentTime * 1000 || performance.now() - started;
        const delay = Math.max(1400, this.scene.duration - elapsed);
        this.revealTimer = setTimeout(() => this.showMessage(document.activeElement === this.skip), delay);
      }, this.audio);
      if (this.confetti) {
        import('./gatsby-confetti.js').then(({ startConfetti }) => {
          if (this.closeFilm === close) stopConfetti = startConfetti(this.video);
        }).catch(() => {}); // The film can play without the extra bursts.
      }
      this.updateMusic();
    } finally {
      this.play.disabled = false;
    }
  }

  skipFilm() {
    if (this.closeFilm) {
      this.skipping = true;
      this.closeFilm();
      this.skipping = false;
    } else if (this.revealTimer) {
      this.showMessage(document.activeElement === this.skip);
    }
  }

  showMessage(focus) {
    clearTimeout(this.revealTimer);
    this.revealTimer = null;
    this.played = true;
    if (this.scene.stopMusicOnReveal) {
      this.audio.pause();
      this.sound.hidden = true;
    }
    this.setPhase('message');
    if (focus && this.message.hasChildNodes()) this.message.focus({preventScroll:true});
    this.afterReveal?.();
    this.afterReveal = null;
  }

  updateMusic() {
    this.sound.textContent = (this.audio.paused && !this.closeFilm) || this.audio.muted ? 'Включить музыку' : 'Выключить музыку';
  }

  toggleMusic() {
    if (this.audio.paused && !this.closeFilm) {
      this.audio.muted = false;
      this.audio.play().catch(() => this.updateMusic());
    } else {
      this.audio.muted = !this.audio.muted;
    }
    this.updateMusic();
  }

  disconnectedCallback() {
    this.closeFilm?.();
    clearTimeout(this.revealTimer);
    this.audio.pause();
  }
}

customElements.define('anime-birthday', class extends BirthdayFilm {});
customElements.define('soviet-birthday', class extends BirthdayFilm {});
customElements.define('handmade-birthday-film', class extends BirthdayFilm {});
customElements.define('hero-birthday', class extends BirthdayFilm {});
customElements.define('funny-birthday', class extends BirthdayFilm {});

export function renderBirthdayFilm(target, card, options) {
  const current = target.firstElementChild;
  if (!options && current instanceof BirthdayFilm && current.card.theme === card.theme && current.card.id === card.id) {
    current.updateCard(card);
    return;
  }
  const scene = document.createElement(card.theme === 'handmade' ? 'handmade-birthday-film' : card.theme + '-birthday');
  scene.setup(card, options);
  target.replaceChildren(scene);
  if (options?.playOnMount) scene.open();
}
