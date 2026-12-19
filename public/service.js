import { renderCard } from './player.js';
import { preloadBirthdayVideo } from './birthday-film.js';
import { birthdayMusic, birthdaySceneFor, holidayFilmFor, isPaperBirthday, newYearSceneFor, templateFor } from './templates.js';

const main = document.querySelector('#service');
const notice = document.querySelector('#notice');
const [route, rawToken = ''] = location.pathname.split('/').filter(Boolean);
const token = encodeURIComponent(rawToken);
const base = '/api/' + route + '/' + token;
const answers = { warm: 'Спасибо за тёплые слова', hug: 'Обнимаю', day: 'Вы сделали мой день' };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let noticeTimer;

function say(message, persistent = false) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  if (!persistent) noticeTimer = setTimeout(() => { notice.textContent = ''; }, 5500);
}

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function makeLink(text, href, className = 'text-button') {
  const anchor = element('a', text, className);
  anchor.href = href;
  return anchor;
}

function actions(...nodes) {
  const row = element('div', '', 'service-actions');
  row.append(...nodes);
  return row;
}

function show(layout, title) {
  notice.textContent = '';
  main.replaceChildren(layout);
  document.title = title + ' · Открытка art';
}

function heading(title, description) {
  const header = document.createElement('header');
  const h1 = element('h1', title);
  h1.tabIndex = -1;
  header.append(h1);
  if (description) header.append(element('p', description, 'service-lead'));
  return header;
}

function moveFocus(node) {
  node.tabIndex = -1;
  node.focus({ preventScroll: true });
}

function art() {
  const image = element('img', '', 'service-art');
  image.src = '/assets/shared/envelope.webp';
  image.alt = '';
  return image;
}

function messagePage(title, body, ...nodes) {
  const layout = element('div', '', 'service-layout');
  const copy = element('div');
  copy.append(heading(title, body), ...nodes);
  layout.append(copy, art());
  show(layout, title);
  return copy;
}

async function api(url, data) {
  let response;
  try {
    response = await fetch(url, {
      method: data === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: data === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch {
    throw new Error('Не удалось связаться с сайтом. Проверьте соединение и попробуйте ещё раз.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fallback = { 401: 'Восстановите доступ к заказу по email.', 403: 'Для этой страницы нужен доступ владельца.', 404: 'Проверьте, полностью ли скопирована ссылка.', 409: 'Данные обновились. Проверьте актуальную версию.', 410: 'Срок доступа закончился или ссылка закрыта.', 429: 'Слишком много попыток. Попробуйте чуть позже.' };
    const msg = result.message || (typeof result.error === 'string' ? result.error : '') || fallback[response.status];
    const error = new Error(msg || 'Сайт не смог выполнить действие. Попробуйте ещё раз.');
    error.status = response.status;
    throw error;
  }
  return result;
}

async function run(button, handler) {
  if (button.disabled) return;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    await handler();
  } catch (error) {
    say(error.message, true);
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

function action(text, handler, className = 'primary') {
  const button = element('button', text, className);
  button.type = 'button';
  button.addEventListener('click', () => run(button, handler));
  return button;
}

function formField(form, label, name, options = {}) {
  const { multiline, required = true, maxLength, value = '', type = 'text', autocomplete = 'off' } = options;
  const wrapper = element('label', label);
  const input = document.createElement(multiline ? 'textarea' : 'input');
  if (multiline) input.rows = 4;
  else input.type = type;
  input.name = name;
  input.required = required;
  if (maxLength) input.maxLength = maxLength;
  input.autocomplete = autocomplete;
  input.value = value;
  wrapper.append(input);
  form.append(wrapper);
  return input;
}

function submit(form, label, handler) {
  const button = element('button', label, 'primary');
  button.type = 'submit';
  form.append(button);
  form.addEventListener('submit', event => {
    event.preventDefault();
    run(button, handler);
  });
  return button;
}

function key() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

function fullUrl(link) { return new URL(link, location.origin).href; }

async function copyText(text, status = notice) {
  if (status === notice) clearTimeout(noticeTimer);
  status.replaceChildren();
  try {
    await navigator.clipboard.writeText(text);
    const success = element('span','Скопировано');
    status.replaceChildren(success);
    setTimeout(() => success.remove(), 3500);
  } catch {
    const field = element('textarea');
    field.value = text;
    field.readOnly = true;
    field.setAttribute('aria-label', 'Текст для копирования');
    field.rows = 3;
    status.replaceChildren(element('span', 'Скопируйте выделенный текст'), field);
    field.focus();
    field.select();
  }
}


function similarCard(order) {
  return action('Создать похожую',async()=>{
    const {theme,holiday,name,message,signature}=order.card;
    const created=await api('/api/drafts',{mode:'personal',theme,holiday});
    const saved=await fetch('/api/drafts/'+created.id,{method:'PATCH',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name,message,signature,version:created.version})});
    if(!saved.ok) throw Error('Не удалось скопировать текст. Проверьте данные открытки.');
    try { sessionStorage.setItem('editor-entry',created.id); } catch { /* Storage is optional. */ }
    location.assign('/create/'+created.id);
  },'secondary');
}

let currentOrder;
let activeDialog;

function showConfirmation(dialog) {
  if(history.state?.orderStep!=='confirm') history.pushState({orderStep:'confirm'},'');
  activeDialog=dialog;
  dialog.addEventListener('cancel',event=>{
    event.preventDefault();
    history.back();
  });
  dialog.addEventListener('close',()=>{
    dialog.remove();
    if(activeDialog===dialog) {
      activeDialog=null;
      if(history.state?.orderStep==='confirm') history.back();
    }
  },{once:true});
  document.body.append(dialog);
  dialog.showModal();
}

function restoreOrderStep() {
  if(!currentOrder) return;
  activeDialog?.close();
  activeDialog=null;
  const step=history.state?.orderStep;
  const details=new URLSearchParams(location.search).get('view')==='details';
  if(details!==!!main.querySelector('.order-details')) renderOrder(currentOrder);
  const edit=main.querySelector('.order-edit');
  if(edit) edit.open=step==='edit';
  if(step==='confirm' && !currentOrder.giftUrl && currentOrder.status==='paid' && currentOrder.card) confirmDelivery(currentOrder);
}

if(route==='orders') {
  addEventListener('popstate',restoreOrderStep);
  addEventListener('pageshow',event=>{ if(event.persisted) location.reload(); });
}

function confirmDelivery(order) {
  const dialog=element('dialog','','delivery-dialog');
  dialog.setAttribute('aria-labelledby','confirm-delivery');
  const title=element('h2','Всё верно?');
  title.id='confirm-delivery';
  const back=action('Назад',()=>dialog.close(),'secondary');
  const confirm=action('Создать ссылку',async()=>{
    back.disabled=true;
    try {
      await api(base+'/hand',{version:order.version});
      const published=await loadOrder();
      if(dialog===activeDialog && published.giftUrl) {
        // The close handler removes the confirmation step from the way back to the order details.
        dialog.close();
        window.scrollTo({top:0,behavior:'instant'});
        moveFocus(main.querySelector('h1'));
      }
    } catch(error) {
      dialog.close();
      if(error.status===409) await loadOrder();
      throw error;
    }
  });
  dialog.append(title,element('strong','Кому — '+order.card.name),
    element('p','После этого правки закроются. Открытка будет доступна всем по ссылке 90 дней.'),
    actions(confirm,back));
  showConfirmation(dialog);
  back.focus();
}

function feedbackIcon(pathData) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS(ns,'path');
  path.setAttribute('d',pathData);
  svg.append(path);
  return svg;
}

function orderFeedback(order) {
  const section = element('section', '', 'service-block');
  const idea = action('Предложить идею · скидка 15%', () => {
    const form = element('form', '', 'service-form');
    const input = formField(form,'Ваша идея открытки','idea',{multiline:true,maxLength:1000});
    submit(form,'Отправить идею',async () => {
      const result = await api('/api/support/orders/'+encodeURIComponent(order.id)+'/idea',{idea:input.value});
      const expiry = new Date(result.expiresAt).toLocaleString('ru-RU',{dateStyle:'long',timeStyle:'short'});
      form.replaceWith(element('p',result.code ? 'Спасибо за Вашу идею! В благодарность промокод на следующую открытку со скидкой '+result.percent+'% — '+result.code+'. Действует до '+expiry+'.' : 'Идея уже принята. Промокод использован или срок его действия закончился.'));
    });
    idea.replaceWith(form);
    input.focus();
  },'secondary');
  const review = action('Оставить отзыв', () => {
    const form = element('form','','service-form');
    const input = formField(form,'Ваш отзыв об открытке','review',{multiline:true,maxLength:1000});
    submit(form,'Отправить отзыв',async () => {
      await api('/api/support/orders/'+encodeURIComponent(order.id)+'/review',{review:input.value});
      form.replaceWith(element('p','Спасибо за отзыв! Благодаря Вам мы становимся лучше'));
    });
    review.replaceWith(form);
    input.focus();
  },'secondary');
  review.prepend(feedbackIcon('M12 2.5 15 9l7 1-5.1 4.9 1.2 7L12 18.5l-6.1 3.4 1.2-7L2 10l7-1Z'));
  idea.prepend(feedbackIcon('M9.5 16.5c0-2.6-3-3.4-3-7a5.5 5.5 0 0 1 11 0c0 3.6-3 4.4-3 7zM9.8 19h4.4m-3.3 2.5h2.2M12 16.5v-5L10 10m2 1.5 2-1.5M2 9.5h1.7m16.6 0H22M4 3l1.3 1.3M20 3l-1.3 1.3'));
  const buttons = actions(review,idea);
  buttons.classList.add('feedback-actions');
  section.append(buttons);
  return section;
}

function giftMessage(order) {
  const name = order.card?.name?.trim();
  return (name ? 'Привет, ' + name : 'Привет') + '! У меня для тебя сюрприз!\n' + fullUrl(order.giftUrl);
}

function deliveryActions(order) {
  const buttons = actions();
  buttons.classList.add('delivery-actions');
  const status = element('div', '', 'copy-status');
  status.setAttribute('role', 'status');
  if (navigator.share) buttons.append(action('Поделиться',async () => {
    status.replaceChildren();
    try { await navigator.share({text:giftMessage(order)}); }
    catch (error) { if (error.name !== 'AbortError') status.textContent = 'Не удалось поделиться. Скопируйте ссылку.'; }
  }));
  buttons.append(action('Скопировать ссылку', () => copyText(fullUrl(order.giftUrl), status),
    navigator.share ? 'secondary' : 'primary'), makeLink('На главную', '/', 'secondary'), status);
  return buttons;
}

function shareActions(link, label, invitation = '') {
  const url = fullUrl(link);
  const text = invitation ? invitation + '\n' + url : url;
  const copy = action(invitation ? 'Скопировать приглашение' : 'Скопировать ссылку на ответ', () => copyText(text), 'secondary');
  if (!navigator.share) return actions(copy);
  const share = action(label, async () => {
    try { await navigator.share({ title: 'Открытка art', text: invitation || undefined, url }); }
    catch (error) {
      if (error.name !== 'AbortError') await copyText(text);
    }
  }, invitation ? 'primary' : 'secondary');
  return invitation ? actions(share, copy) : actions(share);
}

function prettyDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('ru-RU', { year: 'numeric', month: 'long', day: 'numeric' });
}

function loadError(error) {
  const status = error.status;
  const retry = [401, 403].includes(status) ? makeLink('Найти мои открытки', '/recover', 'primary') :
    action('Попробовать снова', () => location.reload(), 'secondary');
  messagePage(status === 410 ? 'Доступ завершён' : 'Страница недоступна', error.message, actions(retry, makeLink('На главную', '/', 'text-button')));
}

const createUrl = '/?mode=personal&view=holiday';

function createLabel(control, percent) {
  control.textContent = 'Создать свою открытку';
  if (percent) control.append(element('small','−' + percent + '% на первый заказ'));
}

function gift() {
  const {giftTheme, giftEdition, giftHoliday} = main.dataset;
  const template = giftEdition && templateFor(giftTheme, Number(giftEdition));
  const film = holidayFilmFor(template, giftHoliday);
  const birthday = birthdaySceneFor(template, giftHoliday);
  const scene = film || birthday || newYearSceneFor(template, giftHoliday);
  const stack = element('div', '', 'service-stack service-stack--gift');
  const stage = main.querySelector('.gift-stage') || element('div', '', 'gift-stage');
  const title = heading('Ваша открытка');
  title.className = 'service-gift-label';
  const cover = stage.querySelector('.gift-cover') || element('img', '', 'gift-cover');
  cover.alt = scene?.caption || 'Для вас открытка';
  if (!cover.src) cover.src = scene?.coverImage || '/assets/shared/envelope.webp';
  const opener = action('Открыть открытку', open, 'gift-open');
  const target = element('div', '', 'gift-card');
  target.id = 'gift-card';
  target.tabIndex = -1;
  const menu = element('div', '', 'preview-actions');
  menu.setAttribute('role','dialog');
  menu.setAttribute('aria-label','После просмотра');
  const reply = action('Сказать спасибо', () => {
    history.pushState({giftReply:true}, '');
    respond();
  }, 'gift-reply');
  const create = action('', createOwn, 'gift-create');
  const replay = action('↻ Ещё раз', () => play(), 'preview-repeat');
  const links = element('div','','gift-links');
  links.append(replay, makeLink('На главную','/','gift-home'));
  const response = element('div', '', 'gift-response');
  const thanks = element('section');
  const back = action('К открытке', () => history.back(), 'gift-back');
  menu.append(reply, create, links);
  response.append(thanks, back);
  menu.hidden = response.hidden = target.hidden = true;
  const backdrop = cover.cloneNode();
  backdrop.className = 'gift-backdrop';
  backdrop.alt = '';
  stage.append(backdrop, cover, opener, target, menu);
  stack.append(title, stage, response);
  show(stack, 'Ваша открытка');

  let card;
  let offerPercent;
  let timer;
  let ready = false;
  let sent = false;
  function toggle(visible) {
    stage.classList.toggle('finished', visible);
    target.inert = visible;
    menu.hidden = !visible;
    (visible ? reply : target).focus({preventScroll:true});
  }
  function showMenuLater() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      ready = true;
      toggle(true);
    }, 4500);
  }
  // Give people time to finish scrolling or turn the page before covering the text.
  function reading() {
    if (!ready && target.classList.contains('revealed')) showMenuLater();
  }
  target.addEventListener('scroll', reading, true);
  target.addEventListener('pointerdown', reading);
  function play(media) {
    ready = false;
    clearTimeout(timer);
    target.hidden = false;
    target.classList.remove('revealed');
    target.scrollTop = 0;
    toggle(false);
    renderCard(target, card, {
      demo:true, open:false, playOnMount:true, media,
      afterReveal() {
        target.classList.add('revealed');
        showMenuLater();
      },
    });
  }
  async function open() {
    // Prepare the sound in the user gesture, before awaiting the private message.
    const music = film?.music || (birthday && !isPaperBirthday(template, giftHoliday) && birthdayMusic[giftTheme]);
    let media;
    if (!reduced.matches && (music || film?.video)) {
      media = document.createElement(music ? 'audio' : 'video');
      media.playsInline = true;
      if (birthday && music) {
        media.birthdayVideo = preloadBirthdayVideo(giftTheme);
        media.preload = 'none';
      }
      media.src = music || film.video;
      if (!media.birthdayVideo || CSS.supports('-webkit-touch-callout', 'none')) {
        media.play().catch(() => {});
        media.pause();
      }
    }
    try {
      const gift = await api(base + '/open', {});
      card = gift.card;
      offerPercent = gift.offerPercent;
      createLabel(create,offerPercent);
      notice.textContent = '';
      play(media);
      backdrop.remove();
      cover.remove();
      opener.remove();
    } catch (error) {
      if (media?.birthdayVideo) {
        media.birthdayVideo.removeAttribute('src');
        media.birthdayVideo.load();
      }
      if ([404, 410].includes(error.status)) loadError(error);
      else say(error.message, true);
    }
  }
  async function createOwn() {
    notice.textContent = '';
    if (offerPercent && !sent) {
      const {offer} = await api(base + '/create', {});
      if (!offer) {
        offerPercent = null;
        createLabel(create,null);
        say('Скидка больше недоступна. Можно создать открытку по обычной цене.');
        return;
      }
    }
    if (!menu.hidden && !stage.hidden) location.assign(createUrl);
  }
  function respond() {
    if (!thanks.hasChildNodes()) renderReply(thanks, offer => {
      sent = true;
      reply.textContent = 'Мой ответ';
      createLabel(create,offer?.percent);
    });
    stage.hidden = true;
    response.hidden = false;
    moveFocus(thanks.querySelector('h2'));
  }
  if (history.state?.giftReply) history.replaceState(null, '');
  addEventListener('popstate', () => {
    if (!card) return;
    if (history.state?.giftReply && ready) return respond();
    response.hidden = true;
    stage.hidden = false;
    if (ready) toggle(true);
  });
  response.addEventListener('keydown', event => {
    if (event.key === 'Escape') history.back();
  });
  stage.onclick = event => {
    if (ready && !event.target.closest('button,a')) toggle(menu.hidden);
  };
  target.onkeydown = event => {
    if (ready && event.target === target && ['Enter',' '].includes(event.key)) {
      event.preventDefault();
      toggle(true);
    }
  };
  stage.addEventListener('keydown', event => {
    if (ready && event.key === 'Escape') toggle(menu.hidden);
  });
}


function thankNote(template, message) {
  const note = element('div', '', 'thanks-note');
  note.append(element('strong', answers[template] || 'Спасибо!'));
  if (message) note.append(element('p', message));
  return note;
}

function renderReply(container, onSent) {
  const title = element('h2', 'Сказать спасибо');
  const form = element('form', '', 'service-form');
  const choices = document.createElement('fieldset');
  choices.setAttribute('aria-label', 'Выберите слова');
  for (const [id, label] of Object.entries(answers)) {
    const row = element('label', '', 'thank-choice');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'template';
    radio.value = id;
    radio.checked = id === 'warm';
    row.append(radio, document.createTextNode(label));
    choices.append(row);
  }
  form.append(choices);
  const phrase = formField(form, 'Добавить свои слова', 'message', { multiline: true, maxLength: 300, required: false });
  phrase.rows = 2;
  phrase.placeholder = 'Необязательно';
  let submissionKey = key();
  form.addEventListener('input', () => { submissionKey = key(); });
  submit(form, 'Отправить спасибо', async () => {
    const response = await api(base + '/thanks', { template: form.elements.template.value, message: phrase.value.trim(), key: submissionKey });
    onSent(response.offer);
    notice.textContent = '';
    const done = element('h2', 'Спасибо отправлено');
    const next = makeLink('',createUrl,'primary gift-create');
    createLabel(next,response.offer?.percent);
    container.replaceChildren(done, next);
    if (response.url) container.append(shareActions(response.url, 'Поделиться ответом'));
    if (!container.closest('[hidden]')) moveFocus(done);
  });
  container.replaceChildren(title, form);
}

async function thanksPage() {
  const answer = await api(base);
  messagePage('Вам ответили', '', thankNote(answer.template, answer.message), makeLink('Создать свою открытку', '/', 'primary'));
}

async function join() {
  const info = await api(base);
  if (info.closed) {
    messagePage('Сбор завершён', 'Организатор уже вручил открытку. Поздравить получателя можно лично.');
    return;
  }
  const holiday = window.OTDUSHI_CONTENT?.holidays.find(item => item.id === info.holiday);
  const title = heading('Добавьте своё пожелание', 'Собираем открытку для ' + (info.name ? '«' + info.name + '»' : 'близкого человека') + (holiday ? ' к празднику «' + holiday.label + '».' : '.'));
  const form = element('form', '', 'service-form');
  if (info.deadline) form.append(element('p', 'Организатор ждёт слова к ' + prettyDate(info.deadline) + '.', 'service-help'));
  const message = formField(form, 'Ваше пожелание', 'message', { multiline: true, maxLength: 160 });
  const hints = {
    birthday: 'Что у вас однажды получилось особенно хорошо вместе?',
    'new-year': 'Какой общий момент этого года хочется запомнить?',
    wedding: 'Какую историю о паре вы вспоминаете с улыбкой?',
    anniversary: 'Какой день вместе вы помните до сих пор?',
  };
  form.append(element('p', hints[info.holiday] || 'Какой общий момент вы вспоминаете с улыбкой?', 'service-help'));
  const signature = formField(form, 'Как вас подписать?', 'signature', { maxLength: 30, autocomplete: 'name' });
  let submissionKey = key();
  form.addEventListener('input', () => { submissionKey = key(); });
  submit(form, 'Добавить пожелание', async () => {
    try {
      await api(base, { signature: signature.value.trim(), message: message.value.trim(), key: submissionKey });
      const result = messagePage('Ваши слова в открытке', 'Организатор увидит пожелание вместе с вашей подписью.', makeLink('На главную', '/', 'text-button'));
      moveFocus(result.querySelector('h1'));
    } catch (error) {
      if (![409, 410].includes(error.status)) throw error;
      const current = await api(base).catch(() => ({ closed: error.status === 410 }));
      if (!current.closed) throw error;
      message.readOnly = signature.readOnly = true;
      form.querySelector('button[type=submit]').hidden = true;
      const text = [message.value, signature.value].filter(Boolean).join('\n');
      const closed = element('h2', 'Сбор завершён');
      form.append(closed, element('p', 'Пока вы писали, организатор вручил подарок. Скопируйте слова и отправьте их лично.'), action('Скопировать мои слова', () => copyText(text), 'secondary'));
      moveFocus(closed);
    }
  });
  const layout = element('div', '', 'service-layout');
  const panel = element('div');
  panel.append(title, form);
  layout.append(panel, art());
  show(layout, 'Пожелание в общую открытку');
}

function recover() {
  const form = element('form', '', 'service-form');
  const email = formField(form, 'Почта заказа', 'email', { autocomplete: 'email', maxLength: 254 });
  email.inputMode='email';
  submit(form, 'Получить код', async () => {
    const address=email.value.trim();
    await api('/api/recover', {email:address});
    const verify=element('form','','service-form');
    const code=formField(verify,'Код из письма','code',{maxLength:6,autocomplete:'one-time-code'});
    code.inputMode='numeric';
    const previous=element('details');
    previous.append(element('summary','Покупали до появления проверки почты?'));
    previous.append(element('p','На новом устройстве укажите номер старого заказа из раздела «Сведения о заказе» или последнюю часть адреса после /orders/. В браузере покупки достаточно кода.','service-help'));
    const reference=formField(previous,'Номер старого заказа','orderId',{maxLength:32,required:false});
    verify.append(previous);
    submit(verify,'Открыть мои открытки',async()=>{
      const result=await api('/api/recover/verify',{email:address,code:code.value.trim(),orderId:reference.value.trim()});
      if(result.count) location.replace('/my');
      else messagePage('Заказы не найдены','Проверьте адрес. Для старой покупки укажите номер заказа или откройте сайт в браузере покупки. Если вы выбрали оплату без восстановления по почте, обратитесь в поддержку.',
        action('Повторить поиск',recover),makeLink('Написать в поддержку','mailto:alexandrbaryshov@yandex.ru'));
    });
    verify.append(action('Получить новый код',async()=>{
      await api('/api/recover',{email:address});
      code.value='';
      say('Новый код отправлен');
    },'secondary'),action('Изменить почту',recover,'text-button'));
    messagePage('Проверьте почту','Код отправлен на '+address+'. Он действует 15 минут в этом браузере. Проверьте также папку «Спам».',verify);
    code.focus();
  });
  messagePage('Найти мои открытки','Укажите почту, которую оставили при покупке. Пришлём одноразовый код для доступа к действующим заказам.',form);
}

function responseList(answersList) {
  const block = element('section', '', 'service-block');
  block.append(element('h2', 'Ответы'));
  const list = element('ul', '', 'service-quotes');
  for (const answer of answersList) {
    const item = document.createElement('li');
    item.append(thankNote(answer.template, answer.message));
    if (answer.url) item.append(makeLink('Открыть благодарность', answer.url));
    list.append(item);
  }
  block.append(list);
  return block;
}

function orderEdit(order, preview) {
  const details = document.createElement('details');
  details.className='order-edit';
  const toggle=element('summary', 'Исправить текст', 'disclosure-button');
  toggle.addEventListener('click',event=>{
    event.preventDefault();
    if(details.open) return history.back();
    history.pushState({orderStep:'edit'},'');
    details.open=true;
  });
  details.append(toggle);
  const form = element('form', '', 'service-form');
  const name = formField(form, 'Имя получателя', 'name', { maxLength: 30, value: order.card.name });
  const message = formField(form, 'Пожелание', 'message', { multiline: true, maxLength: 160, value: order.card.message });
  const signature = formField(form, 'Кто поздравляет', 'signature', { maxLength: 30, value: order.card.signature });
  const draft = () => ({ ...order.card, signature: signature.value.trim(), name: name.value.trim(), message: message.value.trim() });
  form.addEventListener('input', () => renderCard(preview, draft()));
  details.addEventListener('toggle', () => renderCard(preview, details.open ? draft() : order.card, {open: details.open}));
  form.append(element('p', 'Сверните форму, чтобы отменить правки.', 'service-help'));
  submit(form, 'Сохранить исправления', async () => {
    try {
      await api(base + '/edit', { signature: signature.value.trim(), name: name.value.trim(), message: message.value.trim(), version: order.version });
      await loadOrder();
      if(history.state?.orderStep==='edit') history.back();
      say('Исправления сохранены');
    } catch (error) {
      if ([409, 410].includes(error.status)) await loadOrder();
      throw error;
    }
  });
  details.append(form);
  return details;
}

function groupReview(order) {
  const section = element('section', '', 'service-block');
  section.append(element('h2', 'Проверьте пожелания'));
  const wishes = order.card.wishes || [];
  section.append(element('p', 'Сейчас в сборе пожеланий: ' + wishes.length + '. После вручения новые пожелания добавить уже нельзя.'));
  const confirm = action('Вручить открытку', async () => {
    try {
      await api(base + '/hand', { version: order.version });
      await loadOrder();
      window.scrollTo({top:0,behavior:'instant'});
      moveFocus(main.querySelector('h1'));
    } catch (error) {
      if (error.status !== 409) throw error;
      await loadOrder();
      say('Появились новые пожелания. Прочитайте обновлённую открытку и снова подтвердите вручение.', true);
      moveFocus(main.querySelector('h1'));
    }
  });
  if (!wishes.length && !order.card.message) {
    confirm.disabled = true;
    section.append(element('p','Чтобы вручить открытку, дождитесь первого пожелания и обновите список.'));
  }
  section.append(actions(confirm, action('Обновить список', async () => {
    await loadOrder();
    say('Список обновлён');
  }, 'text-button')));
  return section;
}

function supportProof(order) {
  const block = document.createElement('details');
  block.append(element('summary', 'Помощь с заказом', 'disclosure-button'));
  block.append(element('p','Номер заказа: '+order.id,'service-help'));
  const form = element('form', '', 'service-form');
  const problem = formField(form, 'Что случилось?', 'problem', {multiline:true,maxLength:1000});
  form.append(element('p','В письмо попадут номер заказа, сумма, оформление, имена и текст открытки. Не указывайте данные карты.','service-help'));
  if (order.mailEnabled && order.emailVerified) {
    submit(form,'Отправить в поддержку',async () => {
      await api('/api/support/orders/'+encodeURIComponent(order.id)+'/contact',{problem:problem.value});
      form.replaceWith(element('p','Обращение поставлено в очередь. Ответ придёт на почту, указанную при оформлении.'));
    });
  } else {
    const link = makeLink('Открыть письмо и отправить','mailto:alexandrbaryshov@yandex.ru','secondary');
    const update = () => {
      const card = order.card || {};
      const body = [problem.value,'Заказ '+order.id,order.amount+' ₽',card.holiday,card.theme,card.name,card.message,card.signature,
        ...(card.wishes || []).map(w => w.signature+' — '+w.message)].join('\n');
      link.href = 'mailto:alexandrbaryshov@yandex.ru?subject='+encodeURIComponent('Помощь с заказом '+order.id)+'&body='+encodeURIComponent(body);
    };
    update();
    problem.addEventListener('input',update);
    form.append(element('p','Отправьте письмо в почтовой программе или напишите на alexandrbaryshov@yandex.ru, указав номер заказа.'),link);
  }
  block.append(form);
  return block;
}

let pollTimer;
function renderOrder(order) {
  currentOrder=order;
  clearTimeout(pollTimer);
  const team = order.mode === 'team';
  const expired = order.expiresAt && new Date(order.expiresAt).getTime() <= Date.now();
  if (order.refunded) {
    messagePage('Тестовый возврат оформлен','Доступ к этой открытке закрыт.',makeLink('Мои открытки','/my','secondary'));
    return;
  }
  const paid = order.status === 'paid';
  const published = paid && !!order.giftUrl && !expired;
  const ready = paid && !team && !published && !expired;
  const title = expired ? 'Срок доступа завершён' : published ? 'Ссылка готова' : ready ? 'Открытка готова' :
    paid && team ? 'Оплачено, сбор открыт' : order.status === 'cancelled' ? 'Оплата отменена' : 'Проверяем оплату';
  const explanation = expired ? 'Срок доступа к этому подарку закончился.' : ready || published ? '' :
    paid && team ? 'Приглашайте участников до вручения.' :
    order.status === 'cancelled' ? 'Можно повторить оплату этой же открытки.' : 'Здесь появится результат после подтверждения оплаты.';
  const layout = element('div', '', 'service-layout service-layout--order');
  const panel = element('div', '', 'service-controls');
  const summary = element('section');
  const details=new URLSearchParams(location.search).get('view')==='details';
  summary.append(heading(details ? 'Сведения о заказе' : title, explanation));
  if(details) {
    summary.classList.add('order-details');
    summary.append(element('p','Номер заказа — '+order.id,'service-meta'));
    const payment=order.paymentMode==='robokassa-live' ? 'Робокасса' :
      order.paymentMode==='robokassa-test' ? 'Тестовая оплата через Робокассу' : 'Тестовая оплата без списания денег';
    const status=paid ? 'Оплачено' : order.status==='cancelled' ? 'Оплата отменена' : 'Ожидает оплаты';
    summary.append(element('p',status+(order.paidAt ? ' · '+new Date(order.paidAt).toLocaleString('ru-RU') : '')),
      element('p',payment,'service-meta'));
    if(order.card) summary.append(element('p','Кому — '+order.card.name),element('p',order.card.message),
      element('p',order.card.signature ? 'От кого — '+order.card.signature : 'От коллектива'));
  }
  if ((details || !paid) && Number.isFinite(Number(order.amount))) {
    summary.append(element('p', (team ? 'От коллектива' : 'Личная открытка') + ' · ' + Number(order.amount).toLocaleString('ru-RU') + ' ₽', 'service-meta'));
  }
  const preview = element('div', '', 'service-order-card service-preview');
  if (order.card && !expired) renderCard(preview, order.card, {open: paid && team && !published});
  if(details && paid) {
    if(order.expiresAt) summary.append(element('p','Ссылка действует до '+prettyDate(order.expiresAt),'service-meta'));
    const back=history.state?.orderStep==='details' ? action('Вернуться к заказу',()=>history.back()) :
      makeLink('Вернуться к заказу',location.pathname,'primary');
    summary.append(actions(back,makeLink('Мои открытки','/my','secondary')), supportProof(order));
    layout.append(summary,order.card && !expired ? preview : art());
    show(layout,'Сведения о заказе');
    return;
  }
  const orderInfo = action('Сведения о заказе',()=>{
    history.pushState({orderStep:'details'},'',location.pathname+'?view=details');
    renderOrder(order);
    window.scrollTo(0,0);
    moveFocus(main.querySelector('h1'));
  },'order-info');
  if (published) {
    if (order.expiresAt) summary.append(element('p', 'Действует до ' + prettyDate(order.expiresAt), 'service-meta'));
    const extra = element('details','','order-extra');
    extra.append(element('summary','Ещё'),actions(
      action('Скопировать сообщение',()=>copyText(giftMessage(order)),'secondary'),
      similarCard(order)), orderFeedback(order));
    const tools = element('div','','order-tools');
    tools.append(extra, orderInfo);
    summary.append(deliveryActions(order), tools);
  } else if (ready) {
    const edit=orderEdit(order,preview);
    const send=action('Поделиться подарком',()=>confirmDelivery(order));
    edit.addEventListener('toggle',()=>{send.disabled=edit.open;});
    summary.append(element('p','Оплачено · '+Number(order.amount).toLocaleString('ru-RU')+' ₽','service-meta'),send,edit,orderInfo);
  } else if (order.status === 'cancelled' || order.status === 'pending') {
    const payment = action(order.status === 'cancelled' ? 'Повторить оплату' : 'Перейти к оплате', async () => {
      const response = await api(base + '/pay', {});
      if (!response.url) { await loadOrder(); return; }
      location.replace(response.url);
    });
    if (order.paymentsDisabled) summary.append(element('p','Приём новых платежей временно остановлен.'));
    if (order.paymentReview) summary.append(element('p','Уточняем результат в Робокассе. Пожалуйста, дождитесь подтверждения.'));
    const refresh=action('Проверить статус', async () => {
      if(order.paymentMode==='robokassa-live') await api(base + '/check', {});
      const latest = await loadOrder();
      if (latest.status === 'pending') say('Подтверждение пока не получено.');
    }, 'text-button');
    summary.append(order.paymentsDisabled || order.paymentReview ? refresh : actions(payment,refresh));
    if (order.paymentMode==='robokassa-live') {
      summary.append(element('p','Если деньги списаны, не платите повторно. Проверьте статус или сообщите поддержке номер заказа. Данные карты и коды не нужны.','service-help'),
        element('p','Номер заказа — '+order.id,'service-meta'), makeLink('Написать в поддержку','mailto:alexandrbaryshov@yandex.ru'));
    }
  }
  if (team && order.inviteUrl && !published && !expired) {
    const invite = element('section', '', 'service-block');
    invite.append(element('h2', 'Пригласить участников'));
    const deadline = prettyDate(order.card?.deadline);
    const invitation = 'Собираем пожелания для ' + (order.card?.name || 'общей открытки') + '.' +
      (deadline ? ' Оставьте свои слова к ' + deadline + '.' : ' Добавьте несколько тёплых слов.');
    invite.append(shareActions(order.inviteUrl, 'Поделиться приглашением', invitation));
    summary.append(invite);
  }
  panel.append(summary);
  // On narrow screens the reviewed card precedes the irreversible handoff.
  if (paid && team && !published && !expired && order.card) {
    summary.append(orderInfo);
    layout.append(panel, preview, groupReview(order));
  } else {
    if (published && order.thanks?.length) panel.append(responseList(order.thanks));
    layout.append(panel, order.card && !expired ? preview : art());
  }
  show(layout, 'Ваш заказ');

  if (order.status === 'pending') {
    const check = async () => {
      if (!document.hidden) {
        try {
          const updated = await api(base);
          if (updated.status !== 'pending' || updated.paymentReview!==order.paymentReview || updated.paymentsDisabled!==order.paymentsDisabled) { renderOrder(updated); return; }
        } catch { /* The status and manual retry stay available. */ }
      }
      pollTimer = setTimeout(check, 6000);
    };
    pollTimer = setTimeout(check, 6000);
  }
}

async function loadOrder() {
  const order = await api(base);
  renderOrder(order);
  return order;
}

async function start() {
  try {
    switch (route) {
      case 'gift': gift(); break;
      case 'join': await join(); break;
      case 'thanks': await thanksPage(); break;
      case 'orders': await loadOrder(); restoreOrderStep(); break;
      case 'recover': recover(); break;
      default: messagePage('Страница не найдена', 'Проверьте адрес или вернитесь на главную.', makeLink('На главную', '/', 'primary'));
    }
  } catch (error) { loadError(error); }
}
start();
