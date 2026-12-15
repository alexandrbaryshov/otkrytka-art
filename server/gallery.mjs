import path from 'node:path';
import sharp from 'sharp';
import { occasions } from '../public/occasions.js';
import { position } from '../public/picker-layout.js';
import { availableHolidays, birthdayMusic, birthdaySceneFor, holidayFilmFor, catalog, editionsFor, featured, fitsHoliday, isPaperBirthday,
  newYearSceneFor, styleName, templateFor } from '../public/templates.js';

// A small inline copy stays visible even if a full-size cover stalls or fails.
// Generate it once per asset at startup, never on the request path.
const root = path.resolve(process.env.STATIC_DIR || (process.env.NODE_ENV === 'production' ? 'dist' : 'public'));
const previews = new Map();
const paths = new Set(catalog.flatMap(t => editionsFor(t.id)).flatMap(t =>
  [t.coverImage, t.birthdayScene?.coverImage, t.newYearScene?.coverImage]).filter(Boolean));
for (const url of paths) {
  const file = path.join(root, url.split('?')[0]);
  const small = await sharp(file).resize(72, 96, {fit:'inside'}).webp({quality:48}).toBuffer();
  previews.set(url, 'data:image/webp;base64,' + small.toString('base64'));
}

const escape = value => value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function link(path, params) {
  const search = new URLSearchParams();
  for (const [key,value] of Object.entries(params)) if (value) search.set(key, String(value));
  return escape(path + '?' + search);
}
function layout(p) {
  return `--offset:${p.offset};--size:${p.size};--fade:${p.fade};--layer:${p.layer}`;
}
const icon = name => `<svg aria-hidden="true"><use href="#icon-${name}"/></svg>`;
const back = href => `<a class="back" data-action="back" href="${href}">${icon('back')}Назад</a>`;
function arrow(axis, delta, href) {
  const next = delta > 0;
  const card = axis === 'theme';
  const name = card ? (next ? 'Следующая открытка' : 'Предыдущая открытка') : (next ? 'Следующий праздник' : 'Предыдущий праздник');
  const extra = card ? ' carousel-' + (next ? 'next' : 'prev') : '';
  const glyph = card ? (next ? 'next' : 'back') : (next ? 'down' : 'up');
  return `<a class="icon-button${extra}" href="${href}" data-${axis}-shift="${delta}" aria-label="${name}">${icon(glyph)}</a>`;
}

const calendarOnly = new Set(['old-new-year','constitution','new-year-eve']);
function holidayOptions() {
  return [{id:'birthday',label:'День рождения'}, ...occasions(new Date().getFullYear()).filter(h => !calendarOnly.has(h.id)),
    {id:'anniversary',label:'Юбилей'}, {id:'wedding',label:'Свадьба'}];
}

function wheel(holidays, holiday, params, available) {
  const active = Math.max(0, holidays.findIndex(h => h.id === holiday));
  const selected = holidays[active].id;
  const choose = id => link('/catalog', {...params, holiday:id});
  const shift = delta => link('/', {...params,view:'holiday',holiday:holidays[(active+delta+holidays.length)%holidays.length].id});
  const items = holidays.map(({id,label}, i) => {
    const p = position(i,active,holidays.length,true);
    const disabled = !available.has(id);
    return `<div class="holiday-option" data-holiday-index="${i}" data-id="${id}" id="holiday-${id}" role="option"
      style="${layout(p)}" aria-selected="${i===active}" data-offscreen="${!p.fade}" ${p.fade?'':'aria-hidden="true"'}
      ${disabled?'aria-disabled="true"':'data-open="'+choose(id)+'"'}>${label}${disabled?' <span class="holiday-sticker">скоро</span>':''}</div>`;
  });
  return `<section class="screen screen--holiday centered" data-screen="holiday">
    ${back(params.edit ? '/create/'+params.edit : '/')}
    <h1 tabindex="-1">В честь какого праздника?</h1>
    <p class="screen-note" id="holiday-hint">Прокрути барабан вверх или вниз</p>
    <div class="wheel-control">
      ${arrow('holiday',-1,shift(-1))}
      <div class="holiday-wheel" id="holiday-wheel" role="listbox" aria-label="Праздник" aria-describedby="holiday-hint"
        tabindex="0" aria-activedescendant="holiday-${selected}">${items.join('')}</div>
      ${arrow('holiday',1,shift(1))}
    </div>
    <a class="primary" data-action="holiday-next" ${available.has(selected)?'href="'+choose(selected)+'"':'aria-disabled="true" role="button"'}>Выбрать праздник</a>
  </section>`;
}

function art(theme, holiday) {
  const birthday = birthdaySceneFor(theme,holiday);
  const newYear = newYearSceneFor(theme,holiday);
  const cover = birthday || newYear || theme;
  const paper = isPaperBirthday(theme,holiday);
  const variant = newYear ? 'soviet-new-year' : theme.christmasScene ? 'christmas-watercolor'
    : theme.weddingScene ? 'wedding-film' : birthday?.kind === 'cake' ? 'paper-cake' : paper ? 'paper-birthday' : birthday &&
      ({handmade:'paper-birthday-film',anime:'anime-birthday',soviet:'soviet-birthday',hero:'gatsby-birthday',funny:'funny-birthday'})[theme.id];
  return {cover, paper, variant};
}

function card(theme, holiday, index, p, open, previous) {
  const {cover,paper,variant} = art(theme,holiday);
  const film = holidayFilmFor(theme, holiday);
  const music = film?.music || (holiday === 'birthday' && !paper && birthdayMusic[theme.id]);
  const media = film?.kind === 'paper' ? ' data-music="'+music+'" data-video="'+film.video+'"' : music ? ' data-music="'+music+'"' : film ? ' data-video="'+film.video+'"' : '';
  const current = !p.offset;
  const image = cover.coverImage;
  const near = Math.abs(p.offset) <= 1;
  const small = previews.get(image);
  const classes = ['carousel-card template','template--'+theme.palette,variant && 'template--'+variant, current && 'is-current'].filter(Boolean);
  let artwork = image ? `<img class="cover-image" alt="${escape(cover.caption)}" draggable="false"
    fetchpriority="${current?'high':'low'}" src="${near?image:small}" data-src="${image}">`
    : `<span class="cover-art"><svg class="cover-symbol"><use href="#${theme.symbol}"/></svg>
      <svg class="twinkle"><use href="#icon-spark"/></svg><svg class="twinkle"><use href="#icon-spark"/></svg></span>`;
  if (paper) artwork = `<span class="birthday-cover-art">${artwork}<span class="birthday-cover-box"></span></span>`;
  const placeholder = image && near ? `;--cover-background:url('${small}')` : '';
  return `<button type="button" class="${classes.join(' ')}" data-theme-index="${index}" data-id="${theme.id}"
    data-edition="${theme.version}"${media} data-open="${open}" data-back="${previous}" aria-label="${escape(cover.caption)}" aria-pressed="${current}"
    tabindex="${current?0:-1}" style="${layout(p)}${placeholder}">
    <span class="card-cover" aria-hidden="true">${artwork}${cover.preview?'<b>'+escape(cover.preview)+'</b>':''}</span></button>`;
}

function carousel(themes, holiday, label, params, selected, examples, general, fromEditor) {
  const active = Math.max(0,themes.findIndex(t=>t.id===selected));
  const previous = theme => fromEditor ? '/create/'+params.edit : general ? '/' : link('/',{...params,view:'holiday',holiday,selected:theme?.id});
  if (!themes.length) return `<section class="screen centered" data-screen="cards">${back(previous(null))}
    <h1>Каталог обновляется</h1><a class="primary" href="/?view=holiday">Выбрать другой праздник</a></section>`;
  const open = t => examples ? link('/catalog/'+t.id,{holiday}) :
    link('/catalog',{mode:params.mode,view:'sample',holiday,theme:t.id,edition:t.version,edit:params.edit});
  const shift = delta => link('/catalog',{...params,holiday,selected:themes[(active+delta+themes.length)%themes.length].id});
  const current = themes[active];
  const cards = themes.map((t,i) => card(t,holiday,i,position(i,active,themes.length,false),open(t),previous(t)));
  return `<section class="screen screen--cards centered" data-screen="cards">
    ${back(previous(current))}
    <div class="carousel-overlay">
      <h1 tabindex="-1" id="cards-heading">${examples?'Примеры открыток':'Выбери открытку'}</h1>
      <p class="theme-caption" id="theme-caption" aria-live="polite">${escape(styleName(current,holiday))}</p>
      <p class="screen-note" id="card-holiday">${label}</p>
    </div>
    <div class="carousel">
      ${themes.length>1?arrow('theme',-1,shift(-1)):''}
      <div class="cards-track" id="cards-track" role="group" aria-label="Карусель открыток" tabindex="0">${cards.join('')}</div>
      ${themes.length>1?arrow('theme',1,shift(1)):''}
    </div>
    <div class="carousel-action">
      <a class="primary" data-action="theme-next" id="theme-next" href="${open(current)}">${examples?'Открыть пример':'Посмотреть открытку'}</a>
    </div>
  </section>`;
}

function stepPage(html,step,progress) {
  html = html.replace('data-step="recipient"', 'data-step="'+step+'"')
    .replace('data-screen="recipient"', 'data-screen="recipient" hidden')
    .replace('data-screen="'+step+'" hidden', 'data-screen="'+step+'"')
    .replace('data-progress="1" aria-current="step"', 'data-progress="1"');
  if (!progress) return html.replace('id="progress"','id="progress" hidden');
  return html.replace(/data-progress="(\d)"/g, (attr,n)=>attr+(+n===progress?' aria-current="step"':+n<progress?' class="is-past"':''));
}

export function renderGallery({ html, entries, holiday, example, query, isCatalog, isEditor, paymentMode }) {
  if (isEditor) return stepPage(html,'loading',4).replace('id="shell"', `id="shell" data-payments="${paymentMode}"`);
  if (!isCatalog && query.view!=='holiday' && !query.mode) return homePage(html);

  const edit = typeof query.edit==='string' && /^[\w-]{32}$/.test(query.edit) ? query.edit : undefined;
  const examples = isCatalog && !query.mode && !edit && query.view!=='sample';
  const mode = examples ? undefined : query.mode==='team'?'team':'personal';
  const themes = entries.filter(t=>fitsHoliday(t,holiday));
  const saved = edit && typeof query.theme==='string' && typeof query.edition==='string' && templateFor(query.theme,Number(query.edition));
  if (saved && fitsHoliday(saved,holiday)) {
    const index = themes.findIndex(t=>t.id===saved.id);
    if (index<0) themes.push(saved);
    else themes[index]=saved;
  }
  const selected = themes.find(t=>t.id===(query.selected || query.theme))?.id;
  const params = {mode,edit,theme:saved?.id,edition:saved?.version};
  const demo = example || (isCatalog && query.view==='sample' && themes.find(t=>t.id===query.theme));
  if (demo) {
    const title = escape(styleName(demo,holiday));
    const image = art(demo,holiday).cover.coverImage;
    const poster = image ? `<img class="demo-poster" src="${image}" fetchpriority="high" alt="${title}">` : '';
    return stepPage(html,'demo',0)
      .replace('id="demo-back" href="/catalog"',`id="demo-back" href="${link('/catalog',{...params,holiday,selected:demo.id})}"`)
      .replace('id="demo-title">Пример открытки', 'id="demo-title">'+title)
      .replace('id="demo-card">',`id="demo-card" data-theme="${demo.id}" data-edition="${demo.version}" data-holiday="${holiday}">${poster}`)
      .replace('>Заполнить поздравление</button>', examples?'>Сделать такую открытку</button>':'>Заполнить поздравление</button>');
  }

  const holidays = holidayOptions();
  const markup = isCatalog
    ? carousel(themes,holiday,holidays.find(h=>h.id===holiday)?.label,params,selected,examples,examples && !query.holiday,edit && query.from==='editor')
    : wheel(holidays,holiday,{...params,selected},availableHolidays(entries));
  // The picker works with ordinary links while the small swipe module is in flight.
  return stepPage(html,isCatalog?'cards':'holiday',examples?0:isCatalog?3:2)
    .replace(/<main id="journey">[\s\S]*?<\/main>/, () => '<main id="journey">'+markup+'</main>')
    .replace(/<link rel="stylesheet" href="\/player.css">[\s\S]*?src="\/app.js"><\/script>/,
      '<link rel="modulepreload" href="/picker-layout.js">\n  <script type="module" src="/picker.js"></script>');
}

function homePage(html) {
  const buttons = [...featured.slice(-2),...featured,...featured.slice(0,2)].map(({label,image},i) => {
    const near = Math.abs(i-2) <= 1;
    return `<button type="button" aria-haspopup="dialog" aria-label="Посмотреть открытку — ${escape(label)}"
      tabindex="${i===2?0:-1}" class="${i===2?'current':''}">
      <img src="${near?image:previews.get(image)}" data-src="${image}" alt="${escape(label)}" draggable="false" fetchpriority="${i===2?'high':'low'}"></button>`;
  });
  return html.replace('aria-labelledby="popular-title"></div>', ()=>'aria-labelledby="popular-title">'+buttons.join('')+'</div>')
    .replace('id="featured-caption" aria-live="polite">',`id="featured-caption" aria-live="polite">${escape(featured[0].label)} · 1 / ${featured.length}`)
    .replace('<link rel="stylesheet" href="/player.css">','<link rel="modulepreload" href="/home-frame.js">');
}
