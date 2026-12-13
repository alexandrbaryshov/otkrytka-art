import { createOrbit } from './orbit.js';
import { occasions } from './occasions.js';
import { birthdayMusic, birthdaySceneFor, catalog, featured, newYearSceneFor } from './templates.js';

const byId = id => document.getElementById(id);
const reviews = [
  ['Мама трижды пересмотрела открытку, а потом позвонила спросить, как я оживила бумажные домики.', 'Лена'],
  ['Отправил сестре сову с письмом. Она сразу узнала наш любимый волшебный мир.', 'Андрей'],
  ['Нашла открытку в советском стиле и подписала её бабушкиными словами из детства. Бабуля была в восторге!', 'Марина'],
];

function carousel(key, length, render) {
  let current = 0;
  function shift(delta) {
    current = (current + delta + length) % length;
    render(current);
  }
  document.querySelectorAll('[data-' + key + ']').forEach(button => {
    button.addEventListener('click', () => shift(Number(button.dataset[key])));
  });
  render(current);
}

function featuredGallery(listedThemes, createDraft) {
  const dialog = byId('featured-preview');
  const player = byId('featured-player');
  const create = byId('featured-create');
  const error = byId('featured-error');
  let selection = null;
  let saving = false;
  // A phone's Back gesture closes the preview before it leaves the home page.
  window.addEventListener('popstate', () => {
    const index = history.state?.featured;
    if (featured[index] && !dialog.open) preview(index);
    else if (!featured[index] && dialog.open) dialog.close();
  });
  const back = byId('featured-back');
  back.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    player.replaceChildren();
    if (history.state?.featured !== undefined) history.back();
  });
  create.addEventListener('click', async () => {
    if (saving || !selection) return;
    saving = true;
    create.disabled = true;
    error.hidden = true;
    try {
      await createDraft(selection);
    } catch (cause) {
      error.textContent = cause.message;
      error.hidden = false;
    } finally {
      saving = false;
      create.disabled = !selection;
    }
  });

  async function preview(index) {
    const {label,theme,holiday,image} = featured[index];
    const published = listedThemes.find(item => item.id === theme);
    const available = birthdaySceneFor(published,holiday) || newYearSceneFor(published,holiday);
    const edition = available ? published : catalog.find(item => item.id === theme);
    const sample = {mode:'personal', theme, holiday, templateVersion:edition.version};
    selection = available ? sample : null;
    byId('featured-title').textContent = label;
    create.disabled = !available || saving;
    error.textContent = available ? '' : 'Этот шаблон сейчас доступен только для просмотра.';
    error.hidden = Boolean(available);
    const poster = new Image();
    poster.alt = label;
    poster.src = available?.coverImage || image;
    player.replaceChildren(poster);
    const orbit = createOrbit(player, true);
    player.append(orbit);
    if (history.state?.featured !== index) history.pushState({featured:index}, '');
    dialog.showModal();
    // Unlock both audio sources in the tap handler before loading the player.
    let media;
    const music = available?.music || (available?.kind === 'film' && holiday === 'birthday' && birthdayMusic[theme]);
    if (music && !reduced.matches) {
      media = new Audio(music);
      media.play().catch(() => {});
      media.pause();
    }
    if (media && available.video) {
      const film = media.filmVideo = document.createElement('video');
      film.playsInline = true;
      film.src = available.video;
      film.play().catch(() => {});
      film.pause();
    }
    let renderCard;
    try {
      const [module] = await Promise.all([import('./player.js'), playerStyles()]);
      renderCard = module.renderCard;
    } catch {
      orbit.remove();
      if (poster.isConnected) {
        error.textContent = 'Не удалось загрузить анимацию. Проверьте подключение и откройте пример ещё раз.';
        error.hidden = false;
      }
      return;
    }
    if (!poster.isConnected || !dialog.open) return;
    const message = holiday === 'birthday'
      ? 'С днём рождения! Желаю тебе здоровья, смелости для новых затей и побольше вечеров, когда все свои за одним столом.'
      : 'С Новым годом! Пусть дома пахнет мандаринами, в гости чаще приходят друзья, а самое заветное желание обязательно сбудется.';
    renderCard(player, {...sample, name:'Саша', message, signature:'С любовью, Света', wishes:[]}, {open:false, playOnMount:true, media});
  }

  const track = byId('featured-cards');
  const count = featured.length;
  const links = [...track.querySelectorAll('button')];
  track.dataset.ready = 'true';
  let selected = 0;
  let stride = 0;
  let drag = null;
  let moved = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const logical = index => (index - 2 + count) % count;
  function move(index, instant = false) {
    track.scrollTo({left: index * stride, behavior: instant || reduced.matches ? 'instant' : 'smooth'});
  }
  function indicate(index) {
    selected = logical(index);
    links.forEach((link,i) => {
      link.tabIndex = i === index ? 0 : -1;
      const cover = link.querySelector('img');
      if (Math.abs(i-index) <= 1 && cover.src.startsWith('data:')) cover.src = cover.dataset.src;
      link.style.setProperty('--tilt', (Math.sign(i - index) * 7) + 'deg');
      link.classList.toggle('current', i === index);
    });
    byId('featured-caption').textContent = featured[selected].label + ' · ' + (selected + 1) + ' / ' + count;
  }
  function layout() {
    stride = links[1].offsetLeft - links[0].offsetLeft;
    if (!stride) return;
    move(selected + 2, true);
    indicate(selected + 2);
  }
  const nearest = () => Math.max(0,Math.min(links.length - 1, Math.round(track.scrollLeft / stride)));
  function settle() {
    if (drag || !stride) return;
    const index = nearest();
    const canonical = logical(index) + 2;
    const focused = track.contains(document.activeElement);
    if (index !== canonical) move(canonical,true);
    indicate(canonical);
    if (focused) links[canonical].focus({preventScroll:true});
  }
  track.addEventListener('scrollend', settle);
  track.addEventListener('scroll', () => {
    if (stride && selected !== logical(nearest())) indicate(nearest());
  }, {passive:true});
  track.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(selected + 2 + (event.key === 'ArrowRight' ? 1 : -1));
  });
  track.addEventListener('pointerdown', event => {
    moved = false;
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag = {x:event.clientX, start:track.scrollLeft, id:event.pointerId};
  });
  track.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    if (!moved && Math.abs(dx) < 5) return;
    moved = true;
    track.classList.add('dragging');
    track.setPointerCapture(event.pointerId);
    track.scrollLeft = drag.start - dx;
  });
  function release(event) {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const index = Math.round(drag.start / stride);
    const target = Math.abs(dx) > 36 && nearest() === index ? index - Math.sign(dx) : nearest();
    drag = null;
    track.classList.remove('dragging');
    if (moved) move(target);
  }
  window.addEventListener('pointerup', release);
  track.addEventListener('pointercancel', release);
  track.addEventListener('click', event => {
    if (moved && event.detail) { event.preventDefault(); return; }
    const index = links.indexOf(event.target.closest('button'));
    if (index < 0) return;
    move(logical(index) + 2, true);
    indicate(logical(index) + 2);
    links[logical(index) + 2].focus({preventScroll:true});
    preview(logical(index));
  });
  layout();
  new ResizeObserver(layout).observe(track);
  if (featured[history.state?.featured]) preview(history.state.featured);
}

function calendarDates(year) {
  const dates = occasions(year).map(({id,date,label}) => [date.getMonth()+1,date.getDate(),label,id]);
  const extras = [...[2,3,4,5,6,8].map(day => [1,day,'Новогодние каникулы']), [3,20,'Международный день счастья'], [4,22,'День Земли'], [5,15,'Международный день семей'], [7,30,'Международный день дружбы'], [9,21,'Международный день мира'], [10,1,'Международный день пожилых людей'], [10,5,'Всемирный день учителя'], [11,13,'Всемирный день доброты']];
  return dates.concat(extras).sort((a,b) => a[0]-b[0] || a[1]-b[1]);
}
function calendar(availableHolidays) {
  const today = new Date();
  const month = new Date(today.getFullYear(), today.getMonth(), 1);
  const format = (date, options) => date.toLocaleDateString('ru-RU', options);
  const upcoming = [today.getFullYear(), today.getFullYear()+1].flatMap(year => calendarDates(year).map(([m,d,name]) => ({
    date: new Date(year,m-1,d), name,
  }))).find(item => item.date >= new Date(today.getFullYear(),today.getMonth(),today.getDate()));
  byId('holiday-reminder').textContent = (today.toDateString() === upcoming.date.toDateString() ? 'Сегодня' : 'Ближайший праздник') + ' — ' + upcoming.name + ', ' + format(upcoming.date,{month:'long', day:'numeric'}) + '.';
  function draw() {
    byId('calendar-month').textContent = format(month,{month:'long', year:'numeric'});
    const grid = byId('calendar-grid');
    const events = byId('calendar-events');
    grid.replaceChildren();
    events.replaceChildren();
    for (const day of ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']) {
      const label = document.createElement('b');
      label.textContent = day;
      grid.append(label);
    }
    const holidays = calendarDates(month.getFullYear());
    const last = new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
    for (let day=1;day<=last;day++) {
      const cell = document.createElement('span');
      if (day===1) cell.style.gridColumnStart = String((month.getDay()+6)%7+1);
      cell.textContent = day;
      if (day===today.getDate() && month.getMonth()===today.getMonth() && month.getFullYear()===today.getFullYear()) cell.setAttribute('aria-current','date');
      const matches = holidays.filter(([m,d])=>m===month.getMonth()+1 && d===day);
      for (const holiday of matches) {
        cell.className = 'marked-day';
        cell.title = matches.map(event => event[2]).join(', ');
        const item = document.createElement('li');
        item.textContent = format(new Date(month.getFullYear(),month.getMonth(),day),{day:'numeric',month:'long'}) + ' · ' + holiday[2] + (availableHolidays.has(holiday[3]) ? '' : ' · скоро');
        events.append(item);
      }
      grid.append(cell);
    }
    if (!events.children.length) events.textContent = 'В этом месяце отмеченных праздников нет.';
  }
  document.querySelectorAll('[data-month]').forEach(button => button.addEventListener('click', () => {
    month.setMonth(month.getMonth()+Number(button.dataset.month));
    draw();
  }));
  draw();
}

export function initializeHome(listedThemes, createDraft, availableHolidays) {
  featuredGallery(listedThemes, createDraft);
  carousel('review', reviews.length, index => {
    byId('review-quote').textContent = '«' + reviews[index][0] + '»';
    byId('review-author').textContent = reviews[index][1];
  });
  calendar(availableHolidays);
  new IntersectionObserver(([entry]) => {
    document.querySelector('.home-dock').hidden = entry.isIntersecting;
  }).observe(document.querySelector('.site-header'));
  byId('home-top').addEventListener('click', () => {
    document.querySelector('.brand').focus({preventScroll:true});
    window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  });
}

let stylesReady;
function playerStyles() {
  return stylesReady ??= new Promise((resolve,reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/player.css';
    link.onload = resolve;
    link.onerror = () => {
      stylesReady = undefined;
      link.remove();
      reject(new Error('Не удалось загрузить стили открытки.'));
    };
    document.head.append(link);
  });
}
