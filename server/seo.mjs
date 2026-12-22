import { availableHolidays, birthdaySceneFor, fitsHoliday, newYearSceneFor, offers, styleName } from '../public/templates.js';

const brand = 'Открытка art';
const home = {
  href: '/', title: 'Создать анимированную открытку со своим текстом',
  description: 'Выберите праздник и оформление, добавьте имя, поздравление и подпись. Посмотрите открытку бесплатно и отправьте готовую ссылку в мессенджере или по почте.',
};
const catalog = {
  href: '/catalog', title: 'Каталог анимированных открыток по праздникам',
  description: 'Откройте коллекцию к празднику и посмотрите, как выглядит поздравление на экране телефона. Текст и подпись из примера можно заменить своими.',
};
const collections = {
  birthday: {
    label: 'День рождения', occasion: 'с днём рождения',
    description: 'Выберите открытку на день рождения. Начните поздравление с истории, которую вы оба помните, и подпишите его своим именем.',
    covers: {
      soviet: 'На солнечной поляне медведь подбрасывает маленького ёжика, а лесные звери встречают именинника.',
      anime: 'Героиня аниме в матроске поздравляет именинника на фоне розовых сердец.',
      'paper-cake':'Человечек с шарами и тортом из цветной бумаги.',
      hero: 'Джентльмен в смокинге поднимает бокал в честь именинника. Обложку украшает золотой орнамент в стиле ар-деко.',
      funny: 'Золотая надпись «С днём рождения!» огибает Землю на фоне звёзд и праздничного салюта.',
    },
  },
  'new-year': {
    label: 'Новый год', occasion: 'с Новым годом',
    description: 'Выберите новогоднюю открытку и напишите, за что благодарны близкому человеку в уходящем году. После оформления отправьте ссылку, чтобы он открыл поздравление под бой курантов.',
    covers: {
      soviet: 'На винтажной открытке наряженная ёлка со звездой стоит под циферблатом из снежинок.',
      anime: 'Девушка в красном наряде оборачивается на фоне новогодних огней.',
      handmade: 'За окнами бумажного города горит свет, а на площади у ёлки стоит снеговик.',
      hero: 'Белая сова сидит на стопке книг среди заснеженных волшебных лавок и фейерверков.',
      funny: 'Девушка в вечернем платье спускается по клавишам рояля на фоне золотых часов.',
      'ded-moroz': 'Дед Мороз и Снегурочка у ёлки на Красной площади. Под салютом сверкает морозная рамка, белка и заяц спешат к ёлке.',
      'fire-goat': 'Красная коза заглядывает в расписное окно избы. У ёлки собралась семья, на столе сидит котёнок, а на ветке рябины — снегирь.',
      nutcracker: 'Балерина обнимает Щелкунчика возле новогодней ёлки и подарков.',
    },
  },
  christmas: {
    label: 'Рождество Христово', occasion: 'с Рождеством Христовым',
    description: 'Подберите рождественскую открытку для родных. Пожелайте им мира и тепла. Пример поздравления можно открыть до оплаты.',
    covers: {
      'christmas-watercolor': 'Заснеженные ели и разноцветные купола храма обрамлены кружевом из снежинок.',
      'christmas-fairy-tale': 'Рождественская звезда освещает ясли с младенцем в тихую зимнюю ночь.',
      'christmas-glass-angel': 'На еловой ветке среди снежинок сверкает стеклянный ангел с золотым нимбом.',
      'christmas-paper': 'Три белых ангела на фоне зимнего леса тянутся к рождественской звезде.',
      'christmas-oil-paint': 'Белый храм с золотыми куполами среди синих облаков написан широкими мазками.',
    },
  },
  wedding: {
    label: 'Свадьба', occasion: 'с днём свадьбы',
    description: 'Впишите имена молодожёнов, напишите пожелание для двоих. Готовую свадебную открытку можно отправить паре по одной ссылке.',
    covers: {
      'wedding-love-is': 'Знакомая синяя обёртка с красным сердцем напоминает о коллекции вкладышей Love is…',
      'wedding-floral': 'Рисованные жених и невеста стоят в окружении нежных розовых цветов.',
      'wedding-birds': 'Две влюблённые птички сидят на свадебном торте под россыпью сердечек.',
      'wedding-cats': 'Котики в свадебных нарядах встречают гостей под цветочной аркой.',
      'wedding-barbie': 'Кукольная пара в свадебных нарядах позирует у сказочного замка под фейерверком.',
    },
  },
};

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

// Only published collections have landing pages. A design can have different
// illustrations, captions and URLs for two occasions at the same time.
function publishedCollections(entries) {
  const available = availableHolidays(entries);
  return Object.entries(collections).filter(([id]) => available.has(id)).map(([id, info]) => {
    const examples = entries.filter(entry => fitsHoliday(entry, id)).map(entry => {
      const image = (birthdaySceneFor(entry, id) || newYearSceneFor(entry, id) || entry).coverImage;
      const label = styleName(entry, id);
      const style = label.replace(/^В /, 'в ').replace('жвачки love is...', 'Love is…');
      const title = `Открытка ${info.occasion} ${style.startsWith('в ') ? style : '«' + style + '»'}`;
      const detail = (image && info.covers[entry.id]) || title + '.';
      return {
        id: entry.id, label, title, image, href: '/catalog/' + entry.id + '?holiday=' + id,
        description: detail + ' Откройте пример и добавьте своё поздравление.',
      };
    });
    return {
      id, label: info.label, title: 'Анимированные открытки ' + info.occasion,
      description: info.description, href: '/catalog?holiday=' + id, examples,
    };
  });
}

export function robots(origin) {
  const excluded = ['/api/', '/admin', '/support', '/publisher', '/my', '/recover', '/create/',
    '/manage/', '/gift/', '/join/', '/orders/', '/thanks/', '/test-bank/', '/robokassa/', '/healthz'];
  return ['User-agent: *', 'Allow: /', ...excluded.map(path => 'Disallow: ' + path),
    'Clean-param: utm_source&utm_medium&utm_campaign&utm_term&utm_content&yclid&gclid /',
    'Sitemap: ' + origin + '/sitemap.xml', ''].join('\n');
}

export function sitemap(origin, entries) {
  const pages = [home, catalog, ...publishedCollections(entries).flatMap(section => [section, ...section.examples])];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    pages.map(page => '<url><loc>' + escape(origin + page.href) + '</loc></url>').join('\n') + '\n</urlset>';
}

function links(label, pages) {
  if (!pages.length) return '';
  const items = pages.map(page => `<a href="${escape(page.href)}">${escape(page.label)}</a>`);
  return `<nav aria-label="${label}">${items.join(' ')}</nav>`;
}

export function renderSearchPage({ html, origin, entries, isCatalog, holiday, example, paymentMode }) {
  const groups = publishedCollections(entries);
  const section = isCatalog ? groups.find(group => group.id === holiday) : undefined;
  if (isCatalog && holiday && !section) return null;
  const item = section?.examples.find(entry => entry.id === example?.id);
  const page = item || section || (isCatalog ? catalog : home);
  const url = origin + page.href;
  const title = page.title + ' · ' + brand;
  const image = item ? item.image : (section?.examples || groups.flatMap(group => group.examples)).find(entry => entry.image)?.image;
  const schema = {
    '@context': 'https://schema.org', '@type': item ? 'ItemPage' : isCatalog ? 'CollectionPage' : 'WebSite',
    name: isCatalog ? page.title : brand, url, description: page.description, inLanguage: 'ru-RU',
    image: image ? origin + image : undefined,
  };
  if (isCatalog) {
    const trail = [home, catalog];
    if (section) trail.push(section);
    if (item) trail.push(item);
    schema.breadcrumb = { '@type': 'BreadcrumbList', itemListElement: trail.map((node, i) => ({
      '@type': 'ListItem', position: i + 1, name: i === 0 ? brand : node.title, item: origin + node.href,
    })) };
    schema.mainEntity = item
      ? { '@type': 'CreativeWork', name: item.title, url, image: schema.image, description: item.description }
      : { '@type': 'ItemList', itemListElement: (section?.examples || groups).map((node, i) => ({
        '@type': 'ListItem', position: i + 1, name: node.label, url: origin + node.href,
      })) };
  }
  const meta = [
    `<link rel="canonical" href="${escape(url)}">`,
    `<meta name="description" content="${escape(page.description)}">`,
    '<meta name="robots" content="index, follow, max-image-preview:large">',
    `<meta property="og:site_name" content="${brand}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:locale" content="ru_RU">',
    `<meta property="og:title" content="${escape(title)}">`,
    `<meta property="og:url" content="${escape(url)}">`,
    `<meta property="og:description" content="${escape(page.description)}">`,
    ...(image ? [`<meta property="og:image" content="${escape(origin + image)}">`] : []),
    `<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>`,
  ].join('\n  ');
  const price = paymentMode === 'robokassa-live' ? ` Личная открытка стоит ${offers.personal} ₽. Ссылка действует 90 дней после публикации.`
    : paymentMode === 'disabled' ? ' Оплата временно недоступна.' : ' Оплата работает в тестовом режиме.';
  const info = `<section class="catalog-info">
    <h2>${escape(isCatalog ? page.title : 'Открытки по праздникам')}</h2>
    <p>${escape(page.description + price)}</p>
    ${section && !item ? links('Примеры оформления', section.examples) : ''}
    ${links('Открытки по праздникам', [...groups.filter(group => group !== page),
      ...(page === catalog ? [] : !isCatalog ? [{ href: '/?view=holiday&mode=personal', label: 'Каталог открыток по праздникам' }] : [{ href: catalog.href, label: 'Каталог открыток' }])])}
  </section>`;
  return html.replace(/<title>.*?<\/title>/, () => '<title>' + escape(title) + '</title>')
    .replace(/<meta name="description"[^>]*>/, () => meta)
    .replace('<!--catalog-info-->', () => info);
}
