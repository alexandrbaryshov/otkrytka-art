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

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    say('Скопировано');
  } catch {
    const field = element('textarea');
    field.value = text;
    field.readOnly = true;
    field.setAttribute('aria-label', 'Текст для копирования');
    field.rows = 3;
    notice.replaceChildren(element('span', 'Выделите и скопируйте текст'), field);
    clearTimeout(noticeTimer);
    field.focus();
    field.select();
  }
}

import { playLetterFilm } from "/film.js";

function deliverGift(order, summary) {
  const dialog = element('dialog', '', 'delivery-dialog');
  dialog.setAttribute('aria-label', 'Вручение открытки');
  const name = order.card?.name?.trim();
  const greeting = (name ? 'Привет, ' + name : 'Привет') + ', у меня для тебя сюрприз!';
  const url = fullUrl(order.giftUrl);
  const message = greeting + '\n' + url;
  function complete() {
    dialog.close();
    const next = makeLink('Создать ещё открытку', '/?view=holiday', 'primary');
    const idea = action('Предложить идею открытки', () => {
      const form = element('form', '', 'service-form');
      const input = formField(form,'Ваша идея открытки','idea',{multiline:true,maxLength:1000});
      submit(form,'Отправить идею',async () => {
        const result = await api('/api/support/orders/'+encodeURIComponent(order.id)+'/idea',{idea:input.value});
        const expiry = new Date(result.expiresAt).toLocaleString('ru-RU',{dateStyle:'long',timeStyle:'short'});
        form.replaceWith(element('p',result.code ? 'Ваш одноразовый промокод на скидку 20%: '+result.code+'. Действует до '+expiry+'.' : 'Идея уже принята. Промокод использован или срок его действия закончился.'));
      });
      idea.parentElement.classList.add('feedback-actions');
      idea.replaceWith(form);
      input.focus();
    },'secondary');
    const review = action('Оставить отзыв', () => {
      const form = element('form','','service-form');
      const input = formField(form,'Ваш отзыв об открытке','review',{multiline:true,maxLength:1000});
      submit(form,'Отправить отзыв',async () => {
        await api('/api/support/orders/'+encodeURIComponent(order.id)+'/review',{review:input.value});
        form.replaceWith(element('p','Спасибо за отзыв!'));
      });
      review.parentElement.classList.add('feedback-actions');
      review.replaceWith(form);
      input.focus();
    },'secondary');
    summary.replaceChildren(heading('Что дальше?'),actions(next,idea,review,makeLink('На главную','/')));
    next.focus();
  }
  function share() {
    const field = element('textarea');
    field.readOnly = true;
    field.value = message;
    field.setAttribute('aria-label','Сообщение со ссылкой');
    const status = element('p');
    status.setAttribute('role','status');
    const buttons = actions();
    if (navigator.share) buttons.append(action('Поделиться',async () => {
      try { await navigator.share({text:message}); complete(); }
      catch (error) { if (error.name !== 'AbortError') status.textContent = 'Скопируйте сообщение и отправьте его в чат.'; }
    }));
    const mailBody = encodeURIComponent(message.replaceAll('\n', '\r\n'));
    const email = action('Отправить по почте', () => {
      const subject = encodeURIComponent('Для тебя открытка');
      if (order.mailEnabled) {
        const form = element('form','','service-form');
        const address = formField(form,'Почта получателя','email',{type:'email',maxLength:254});
        submit(form,'Отправить открытку',async () => {
          try {
            await api(base+'/send-gift',{email:address.value});
            form.replaceWith(element('p','Письмо принято к отправке.'));
            status.textContent = '';
          } catch (error) { status.textContent = error.message; }
        });
        email.replaceWith(form);
        address.focus();
      } else {
        const gmail = makeLink('Открыть Gmail','https://mail.google.com/mail/?view=cm&fs=1&su='+subject+'&body='+mailBody,'secondary');
        const outlook = makeLink('Открыть Outlook','https://outlook.live.com/mail/0/deeplink/compose?subject='+subject+'&body='+mailBody,'secondary');
        for (const link of [gmail,outlook]) { link.target='_blank'; link.rel='noopener noreferrer'; }
        email.replaceWith(actions(gmail,outlook,makeLink('Почтовая программа','mailto:?subject='+subject+'&body='+mailBody)));
        status.textContent = 'Выберите почту, укажите адрес получателя и отправьте письмо.';
        gmail.focus();
      }
    },'secondary');
    buttons.append(email);
    buttons.append(action('Скопировать сообщение',async () => {
      try { await navigator.clipboard.writeText(message); status.textContent = 'Скопировано. Отправьте сообщение получателю.'; }
      catch { field.focus(); field.select(); status.textContent = 'Скопируйте выделенный текст и отправьте его.'; }
    },'secondary'),action('Я отправил(а) ссылку',complete,'text-button'));
    dialog.classList.remove('delivery-film');
    dialog.replaceChildren(element('h2','Поделиться открыткой'),field,buttons,status);
    buttons.firstElementChild.focus();
  }
  document.body.append(dialog);
  dialog.addEventListener('close',() => dialog.remove(),{once:true});
  dialog.showModal();
  if (reduced.matches) { share(); return; }
  dialog.classList.add('delivery-film');
  const video = element('video');
  video.muted = true;
  video.playsInline = true;
  video.poster = '/assets/delivery/dispatch-poster.webp';
  const skip = action('Пропустить видео',() => finish(),'secondary');
  dialog.append(video,skip);
  const finish = playLetterFilm(dialog,video,'/assets/delivery/dispatch.mp4',share);
  skip.focus();
}

function shareActions(link, label = 'Поделиться', invitation = '') {
  const url = fullUrl(link);
  const text = invitation ? invitation + '\n' + url : url;
  const copy = action(invitation ? 'Скопировать приглашение' : 'Скопировать ссылку', () => copyText(text), 'secondary');
  if (!navigator.share) return actions(copy);
  const share = action(label, async () => {
    try { await navigator.share({ title: 'Открытка art', text: invitation || undefined, url }); }
    catch (error) {
      if (error.name !== 'AbortError') await copyText(text);
    }
  });
  return actions(share, copy);
}

function prettyDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('ru-RU', { year: 'numeric', month: 'long', day: 'numeric' });
}

function loadError(error) {
  const status = error.status;
  const retry = [401, 403].includes(status) ? makeLink('Восстановить доступ', '/recover', 'primary') :
    action('Попробовать снова', () => location.reload(), 'secondary');
  messagePage(status === 410 ? 'Доступ завершён' : 'Страница недоступна', error.message, actions(retry, makeLink('На главную', '/', 'text-button')));
}

function gift() {
  const {giftTheme, giftEdition, giftHoliday} = main.dataset;
  const template = giftEdition && templateFor(giftTheme, Number(giftEdition));
  const film = holidayFilmFor(template, giftHoliday);
  const birthday = birthdaySceneFor(template, giftHoliday);
  const scene = film || birthday || newYearSceneFor(template, giftHoliday);
  const stack = element('div', '', 'service-stack service-stack--gift');
  const stage = element('div', '', 'gift-stage');
  const title = heading('Ваша открытка');
  title.className = 'service-gift-label';
  const cover = element('img', '', 'gift-cover');
  cover.alt = scene?.caption || 'Для вас открытка';
  cover.src = scene?.coverImage || '/assets/shared/envelope.webp';
  const opener = action('Открыть открытку', open, 'gift-open');
  const target = element('div', '', 'gift-card');
  target.id = 'gift-card';
  target.tabIndex = -1;
  const menu = element('div', '', 'preview-actions');
  const reply = action('Поблагодарить', respond, 'gift-reply');
  const replay = action('↻ Воспроизвести заново', () => play(), 'preview-repeat');
  const response = element('div', '', 'gift-response');
  const thanks = element('section');
  const back = action('Вернуться к открытке', () => {
    response.hidden = true;
    stage.hidden = false;
    reply.focus();
  }, 'text-button');
  menu.append(reply, replay);
  response.append(thanks, back);
  menu.hidden = response.hidden = target.hidden = true;
  const backdrop = cover.cloneNode();
  backdrop.className = 'gift-backdrop';
  backdrop.alt = '';
  stage.append(backdrop, cover, opener, target, menu);
  stack.append(title, stage, response);
  show(stack, 'Ваша открытка');

  let card;
  let timer;
  let ready = false;
  function toggle(visible) {
    stage.classList.toggle('finished', visible);
    menu.hidden = !visible;
    (visible ? reply : target).focus({preventScroll:true});
  }
  function play(media) {
    ready = false;
    clearTimeout(timer);
    target.hidden = false;
    target.scrollTop = 0;
    toggle(false);
    renderCard(target, card, {
      demo:true, open:false, playOnMount:true, media,
      afterReveal() {
        timer = setTimeout(() => {
          ready = true;
          toggle(true);
        }, 4500);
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
  function respond() {
    if (!thanks.hasChildNodes()) renderReply(thanks, card.mode);
    stage.hidden = true;
    response.hidden = false;
    moveFocus(thanks.querySelector('h2'));
  }
  stage.onclick = event => {
    if (ready && !event.target.closest('button')) toggle(menu.hidden);
  };
  target.onkeydown = event => {
    if (ready && ['Enter',' '].includes(event.key)) {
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

function renderReply(container, mode) {
  const title = element('h2', 'Спасибо в ответ');
  const form = element('form', '', 'service-form');
  const choices = document.createElement('fieldset');
  choices.append(element('legend', 'Выберите слова'));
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
  const phrase = formField(form, 'Своя фраза (по желанию)', 'message', { multiline: true, maxLength: 300, required: false });
  const preview = element('div');
  preview.setAttribute('aria-label', 'Предпросмотр благодарности');
  const render = () => preview.replaceChildren(thankNote(form.elements.template.value, phrase.value.trim()));
  form.addEventListener('input', render);
  let submissionKey = key();
  form.addEventListener('input', () => { submissionKey = key(); });
  form.append(preview);
  render();
  submit(form, 'Отправить спасибо', async () => {
    const response = await api(base + '/thanks', { template: form.elements.template.value, message: phrase.value.trim(), key: submissionKey });
    const done = element('h2', 'Ваша благодарность отправлена');
    container.replaceChildren(done, element('p', mode === 'team' ? 'Организатор увидит её в разделе «Ответы». Можно поделиться и в общем чате.' : 'Автор увидит её в разделе «Ответы».'));
    if (response.mailQueued) container.append(element('p','Уведомление для автора открытки принято к отправке по почте.'));
    const next = element('div','','thanks-next');
    next.append(element('h3','А кого хотите порадовать вы?'));
    if (response.offer) {
      const {code,percent,expiresAt,byEmail} = response.offer;
      next.append(element('p', 'Дарим вам скидку ' + percent + '% на первую открытку.'),
        element('strong', 'Промокод «' + code + '»'),
        element('p', 'Код подставится сам при оформлении в этом браузере. Действует до ' +
          prettyDate(expiresAt).replace(/\.$/,'') + '.' + (byEmail ? ' Укажите почту, на которую пришёл подарок.' : ''), 'service-meta'));
    }
    next.append(makeLink('Выбрать открытку','/?mode=personal&view=holiday','primary'));
    container.append(next);
    if (response.url) {
      const sharing = shareActions(response.url, 'Поделиться спасибо в чате');
      sharing.querySelector('.primary')?.classList.replace('primary','secondary');
      container.append(sharing);
    }
    moveFocus(done);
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
  const message = formField(form, 'Ваше пожелание', 'message', { multiline: true, maxLength: 120 });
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
  const email = formField(form, 'Email заказа', 'email', { type: 'email', autocomplete: 'email', maxLength: 254 });
  submit(form, 'Получить ссылку', async () => {
    await api('/api/recover', { email: email.value.trim() });
    const copy = messagePage('Проверьте почту', 'Если заказ связан с этим адресом, письмо со ссылкой для входа придёт в ваш ящик. Проверьте также папку «Спам».', action('Ввести другой email', recover, 'secondary'));
    moveFocus(copy.querySelector('h1'));
  });
  messagePage('Восстановить заказ', 'Укажите почту, которую оставили при оформлении.', form);
}

function responseList(answersList) {
  const block = element('section', '', 'service-block');
  block.append(element('h2', 'Ответы'));
  if (!answersList?.length) {
    block.append(element('p', 'Здесь появятся благодарности за открытку.', 'service-meta'));
    return block;
  }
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
  details.append(element('summary', 'Исправить имя или пожелание', 'disclosure-button'));
  const form = element('form', '', 'service-form');
  const name = formField(form, 'Имя получателя', 'name', { maxLength: 30, value: order.card.name });
  const message = formField(form, 'Пожелание', 'message', { multiline: true, maxLength: 120, value: order.card.message });
  const draft = () => ({ ...order.card, name: name.value.trim(), message: message.value.trim() });
  form.addEventListener('input', () => renderCard(preview, draft()));
  details.addEventListener('toggle', () => renderCard(preview, details.open ? draft() : order.card, {open: details.open}));
  form.append(element('p', 'Изменения видны в предпросмотре. Ссылка и срок открытки сохранятся.', 'service-help'));
  submit(form, 'Сохранить исправления', async () => {
    try {
      await api(base + '/edit', { name: name.value.trim(), message: message.value.trim(), version: order.version });
      await loadOrder();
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
  const result = element('p');
  result.setAttribute('role','status');
  const create = async type => {
    const proof = await api('/api/support/orders/'+encodeURIComponent(order.id)+'/proof',{type});
    result.textContent = 'Одноразовый код для поддержки: '+proof.code+'. Действует 15 минут.';
  };
  block.append(actions(action('Код для исправления',()=>create('correction'),'text-button'),
    action('Код для тестового возврата',()=>create('refund'),'text-button')),result);
  return block;
}

let pollTimer;
function renderOrder(order) {
  clearTimeout(pollTimer);
  const team = order.mode === 'team';
  const expired = order.expiresAt && new Date(order.expiresAt).getTime() <= Date.now();
  if (order.refunded) {
    messagePage('Тестовый возврат оформлен','Доступ к этой открытке закрыт.',makeLink('Мои открытки','/my','secondary'));
    return;
  }
  const paid = order.status === 'paid';
  const published = paid && !!order.giftUrl && !expired;
  const title = expired ? 'Срок доступа завершён' : published ? 'Открытка готова к вручению' :
    paid && team ? 'Оплачено, сбор открыт' : order.status === 'cancelled' ? 'Оплата отменена' : 'Проверяем оплату';
  const explanation = expired ? 'Срок доступа к этому подарку закончился.' : published ? 'Поделитесь подарочной ссылкой с получателем.' :
    paid && team ? 'Можно приглашать участников до самого вручения. Когда все слова собраны, проверьте открытку.' :
    order.status === 'cancelled' ? 'Можно повторить оплату этой же открытки.' : 'Здесь появится результат после подтверждения оплаты.';
  const layout = element('div', '', 'service-layout service-layout--order');
  const panel = element('div', '', 'service-controls');
  const summary = element('section');
  summary.append(heading(title, explanation));
  if (Number.isFinite(Number(order.amount))) {
    summary.append(element('p', (team ? 'От коллектива' : 'Личная открытка') + ' · ' + Number(order.amount).toLocaleString('ru-RU') + ' ₽', 'service-meta'));
  }
  const preview = element('div', '', 'service-order-card service-preview');
  if (order.card && !expired) renderCard(preview, order.card, {open: paid && team && !published});
  if (published) {
    summary.append(action('Поделиться подарком', () => deliverGift(order, summary)));
    const links = element('div', '', 'service-links');
    summary.append(links);
    if (order.expiresAt) summary.append(element('p', 'Ссылка действует до ' + prettyDate(order.expiresAt), 'service-meta'));
    if (!team && !order.opened && order.card) summary.append(orderEdit(order, preview));
  } else if (order.paymentsDisabled && ['pending','cancelled'].includes(order.status)) {
    summary.append(element('p','Приём оплаты откроется после активации магазина.'));
  } else if (order.status === 'cancelled' || order.status === 'pending') {
    const payment = action(order.status === 'cancelled' ? 'Повторить оплату' : 'Перейти к оплате', async () => {
      const response = await api(base + '/pay', {});
      if (!response.url) { await loadOrder(); return; }
      location.replace(response.url);
    });
    summary.append(actions(payment, action('Проверить статус', async () => {
      const latest = await loadOrder();
      if (latest.status === 'pending') say('Подтверждение пока не получено.');
    }, 'text-button')));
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
  if(paid && !expired) summary.append(supportProof(order));
  panel.append(summary);
  // On narrow screens the reviewed card precedes the irreversible handoff.
  if (paid && team && !published && !expired && order.card) {
    layout.append(panel, preview, groupReview(order));
  } else {
    if (published) panel.append(responseList(order.thanks));
    layout.append(panel, order.card && !expired ? preview : art());
  }
  show(layout, 'Ваш заказ');

  if (order.status === 'pending') {
    const check = async () => {
      if (!document.hidden) {
        try {
          const updated = await api(base);
          if (updated.status !== 'pending') { renderOrder(updated); return; }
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
      case 'orders': await loadOrder(); break;
      case 'recover': recover(); break;
      default: messagePage('Страница не найдена', 'Проверьте адрес или вернитесь на главную.', makeLink('На главную', '/', 'primary'));
    }
  } catch (error) { loadError(error); }
}
start();
