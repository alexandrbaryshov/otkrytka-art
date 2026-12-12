import './content.js';
import { renderCard } from './player.js';
import { personalize } from './drafts.js';

const styles = new Promise((resolve, reject) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/player.css';
  link.onload = resolve;
  link.onerror = reject;
  document.head.append(link);
});

export async function show(dialog, item, action, media) {
  await styles;
  if (!dialog.open) return;
  const params = new URL(action.href).searchParams;
  const mode = params.get('mode') === 'team' ? 'team' : 'personal';
  const holiday = params.get('holiday');
  const sample = {mode, holiday, theme:item.dataset.id, templateVersion:Number(item.dataset.edition)};
  const message = window.OTDUSHI_CONTENT.holidays.find(h => h.id === holiday)[mode][0];
  const card = {...sample, message, name:'Алёна', signature:mode === 'team' ? 'Коллеги' : 'С любовью, Маша', wishes:[]};
  dialog.insertAdjacentHTML('beforeend', `
    <div class="preview-actions" hidden>
      <button type="button" id="demo-personalize">Заполнить поздравление</button>
      <button type="button" class="preview-repeat">↻ Воспроизвести заново</button>
      <p role="alert" hidden></p>
    </div>`);
  const target = dialog.querySelector('#demo-card');
  const actions = dialog.querySelector('.preview-actions');
  const fill = dialog.querySelector('#demo-personalize');
  const repeat = dialog.querySelector('.preview-repeat');
  const back = dialog.querySelector('.preview-back');
  const error = dialog.querySelector('[role=alert]');
  let timer;
  let ready = false;
  function toggle(visible) {
    actions.hidden = !visible;
    dialog.classList.toggle('finished', visible);
    (visible ? fill : back).focus({preventScroll:true});
  }
  function play() {
    clearTimeout(timer);
    ready = false;
    toggle(false);
    renderCard(target, card, {
      demo:true, media, open:false, playOnMount:true,
      afterReveal() {
        if (!dialog.open) return;
        timer = setTimeout(() => {
          ready = true;
          toggle(true);
        }, 4500);
      },
    });
  }
  dialog.onclick = event => {
    if (ready && !fill.disabled && !event.target.closest('button')) toggle(actions.hidden);
  };
  dialog.onkeydown = event => {
    if (ready && event.target !== back && event.key === ' ' && actions.hidden) {
      event.preventDefault();
      toggle(true);
    }
  };
  repeat.onclick = () => { media = null; play(); };
  fill.onclick = async () => {
    if (fill.disabled) return;
    fill.disabled = repeat.disabled = true;
    error.hidden = true;
    try {
      await personalize(sample, url => location.assign(url), () => dialog.open);
    } catch (reason) {
      error.textContent = reason.message;
      error.hidden = false;
      fill.disabled = repeat.disabled = false;
    }
  };
  dialog.onclose = () => clearTimeout(timer);
  play();
}
