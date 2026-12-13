import { birthdaySceneFor, holidayFilmFor, isPaperBirthday, newYearSceneFor, templateFor } from './templates.js';
import { renderOwlNewYear } from './owl-new-year.js';
import { renderNewYearCard } from './soviet-new-year.js';
import { renderBirthdayCard } from './handmade-birthday.js';
import { renderBirthdayFilm } from './birthday-film.js';
import { fillPostcardMessage } from './postcard-message.js';

/* Shared by the editor, order preview, and published gift. */
export function renderCard(target, card, options) {
  target.dataset.greeting = `${card.holiday}-${card.theme}`;
  const { holidays = [] } = window.OTDUSHI_CONTENT || {};
  const holiday = holidays.find(item => item.id === card.holiday);
  const theme = templateFor(card.theme, card.templateVersion);
  const film = holidayFilmFor(theme, card.holiday);

  if (theme?.birthdayScene?.kind === 'cake' && card.holiday === 'birthday') {
    const current=target.querySelector('paper-cake');
    if(!options && current?.update){current.update(card);return;}
    const slot=document.createElement('div');
    target.replaceChildren(slot);
    import('./paper-cake.js').then(({mount})=>{
      if(slot.parentNode===target) return mount(slot,card,options||{},fillPostcardMessage);
    }).catch(error=>{
      console.error(error);
      fillPostcardMessage(slot,card);
      options?.afterReveal?.();
    });
    return;
  }
  if (film) {
    renderOwlNewYear(target, card, film, options);
    return;
  }
  const newYearScene = newYearSceneFor(theme, card.holiday);
  if (newYearScene) {
    renderNewYearCard(target, card, newYearScene, options);
    return;
  }
  if (isPaperBirthday(theme, card.holiday)) {
    renderBirthdayCard(target, card, options);
    return;
  }
  if (birthdaySceneFor(theme, card.holiday)) {
    renderBirthdayFilm(target, card, options);
    return;
  }
  const sheet = document.createElement('article');
  sheet.className = 'postcard template template--' + (theme?.palette || 'handmade');
  sheet.setAttribute('aria-label', 'Открытка');

  if (theme?.sceneImage) {
    const image = document.createElement('img');
    image.className = theme.version === 1 ? 'postcard-stamp' : 'postcard-scene';
    image.src = theme.sceneImage;
    image.alt = '';
    sheet.append(image);
  } else if (theme?.symbol) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'postcard-motif');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '/assets/shared/card-symbols-v2.svg#' + theme.symbol);
    svg.append(use);
    sheet.append(svg);
  }
  const greeting = document.createElement('p');
  greeting.className = 'postcard-greeting';
  greeting.textContent = holiday?.greeting || 'С праздником!';
  sheet.append(greeting);
  fillPostcardMessage(sheet, card);
  target.replaceChildren(sheet);
  if (options?.playOnMount) options.afterReveal?.();
}
