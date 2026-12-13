import { playLetterFilm } from './film.js';
import { fillPostcardMessage } from './postcard-message.js';

class OwlNewYear extends HTMLElement {
  setup(card, scene, { beforeOpen, afterReveal, demo, media, open = false } = {}) {
    this.beforeOpen = beforeOpen;
    this.afterReveal = afterReveal;
    this.className = 'owl-new-year';
    const verticalChristmas = ['christmas-fairy-tale', 'christmas-glass-angel', 'christmas-paper', 'christmas-oil-paint'].includes(scene.kind);
    this.classList.toggle('christmas-watercolor', scene.kind === 'christmas' || verticalChristmas);
    this.classList.toggle('christmas-vertical', verticalChristmas);
    this.classList.toggle('wedding-film', scene.kind?.startsWith('wedding-') ?? false);
    this.classList.toggle('wedding-floral', scene.kind === 'wedding-floral');
    this.classList.toggle('wedding-cats', scene.kind === 'wedding-cats');
    const gatsby = scene.kind === 'gatsby';
    const anime = scene.kind === 'anime';
    const paper = scene.kind === 'paper';
    this.classList.toggle('gatsby-new-year', gatsby);
    this.classList.toggle('anime-new-year', anime);
    this.classList.toggle('paper-new-year', paper);
    this.classList.toggle('nutcracker-new-year', scene.kind === 'nutcracker');
    this.setAttribute('role', 'article');
    this.setAttribute('aria-label', scene.label);

    const video = !scene.music && media ? media : media?.filmVideo || document.createElement('video');
    video.poster = scene.coverImage;
    video.playsInline = true;
    video.preload = 'none';
    video.muted = scene.mixedSoundtrack || gatsby || Boolean(demo && !paper && scene.music);
    video.setAttribute('aria-label', scene.label);
    this.audio = media || (scene.music ? new Audio(scene.music) : video);
    this.audio.preload = 'none';

    if (scene.mixedSoundtrack) {
      // Never seek the mix on timeupdate: a slow seek can trigger another seek.
      // Hold the first frame until the audio starts, then let both clocks run.
      video.addEventListener('playing', () => {
        if (!this.isConnected || video.paused || !this.audio.paused) return;
        const audio = this.audio;
        if (this.firstFrame && audio.readyState < 3) {
          this.firstFrame = false;
          video.pause();
          const resume = () => {
            if (this.resumeFilm !== resume) return;
            clearTimeout(this.startTimer);
            this.resumeFilm = null;
            if (this.isConnected && this.closeFilm) video.play().catch(this.closeFilm);
          };
          this.resumeFilm = resume;
          this.startTimer = setTimeout(resume, 2500);
          audio.play().then(resume, resume);
        } else {
          audio.play().catch(() => {});
        }
      });
      video.addEventListener('waiting', () => {
        if (!this.resumeFilm && !this.audio.paused) this.audio.pause();
      });
    }

    const stage = document.createElement('div');
    stage.className = 'owl-new-year-stage';
    this.message = document.createElement('div');
    this.message.className = 'new-year-message';
    this.message.setAttribute('aria-label', 'Поздравление');
    this.message.tabIndex = -1;
    this.message.hidden = !open;

    const controls = document.createElement('div');
    controls.className = 'new-year-controls';
    const play = document.createElement('button');
    play.type = 'button';
    play.textContent = open ? 'Посмотреть открытку' : 'Открыть открытку';
    const read = document.createElement('button');
    read.type = 'button';
    read.textContent = 'К поздравлению';
    read.disabled = open;
    const sound = document.createElement('button');
    sound.type = 'button';
    const soundName = scene.music ? 'музыку' : 'звук';
    sound.textContent = 'Выключить ' + soundName;
    sound.hidden = true;
    sound.onclick = () => {
      this.audio.muted = !this.audio.muted;
      sound.textContent = (this.audio.muted ? 'Включить ' : 'Выключить ') + soundName;
    };
    this.audio.onended = () => { sound.hidden = true; };

    const reveal = () => {
      clearTimeout(this.greetingTimer);
      this.message.hidden = false;
      play.disabled = false;
      play.textContent = demo ? 'Включить заново' : 'Смотреть снова';
      const moveFocus = document.activeElement === read || document.activeElement === play;
      read.disabled = true;
      if (moveFocus && this.message.hasChildNodes()) this.message.focus({preventScroll: true});
      this.afterReveal?.();
      this.afterReveal = null;
    };
    this.open = async () => {
      this.closeFilm?.();
      play.disabled = true;
      if (this.beforeOpen && !(await this.loadCard())) {
        play.disabled = false;
        return;
      }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        reveal();
        return;
      }
      this.message.hidden = true;
      read.disabled = false;
      read.focus({preventScroll: true});
      this.audio.currentTime = 0;
      if (scene.mixedSoundtrack) {
        this.firstFrame = true;
        sound.hidden = false;
        // Prime audio in the tap handler for mobile autoplay policies.
        this.audio.preload = 'auto';
        this.audio.play().catch(() => {});
        this.audio.pause();
      } else if (scene.music) {
        this.audio.play().then(() => { sound.hidden = !this.isConnected; }).catch(() => {});
      } else {
        sound.hidden = false;
      }
      this.closeFilm = playLetterFilm(this, video, scene.video, () => {
        this.closeFilm = null;
        clearTimeout(this.startTimer);
        this.resumeFilm = null;
        if (scene.mixedSoundtrack && !video.ended) this.audio.pause();
        if (!scene.music || (scene.mixedSoundtrack && !video.ended)) sound.hidden = true;
        if (!this.isConnected) return;
        if (scene.greetingDelay && video.ended && this.message.hidden &&
            !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          this.greetingTimer = setTimeout(reveal, scene.greetingDelay);
        } else {
          reveal();
        }
      });
    };
    video.addEventListener('timeupdate', () => {
      if (video.currentTime >= scene.greetingAt && this.message.hidden) reveal();
    });
    play.onclick = this.open;
    read.onclick = async () => {
      if (!(await this.loadCard())) return;
      if (this.closeFilm) this.closeFilm();
      else reveal();
    };
    controls.append(play);
    if (!demo) controls.append(read, sound);
    stage.append(video, this.message);
    this.append(stage, controls);
    this.updateCard(card);
  }

  async loadCard() {
    if (!this.beforeOpen) return this.isConnected;
    this.openRequest ??= this.beforeOpen();
    const card = await this.openRequest;
    this.openRequest = null;
    if (!card || !this.isConnected) return false;
    this.beforeOpen = null;
    this.updateCard(card);
    return true;
  }

  updateCard(card) {
    this.card = card;
    this.message.replaceChildren();
    fillPostcardMessage(this.message, card);
  }

  disconnectedCallback() {
    clearTimeout(this.greetingTimer);
    this.closeFilm?.();
    this.audio.pause();
  }
}

customElements.define('owl-new-year', OwlNewYear);

export function renderOwlNewYear(target, card, scene, options) {
  const current = target.firstElementChild;
  if (!options && current instanceof OwlNewYear && current.card.id === card.id &&
      current.card.theme === card.theme && current.card.holiday === card.holiday &&
      current.card.templateVersion === card.templateVersion) {
    current.updateCard(card);
    return;
  }
  const postcard = document.createElement('owl-new-year');
  postcard.setup(card, scene, options);
  target.replaceChildren(postcard);
  if (options?.playOnMount) postcard.open();
}
