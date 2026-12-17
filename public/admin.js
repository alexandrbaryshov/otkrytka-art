const get = id => document.getElementById(id);
const elements = ['login', 'access', 'password', 'sent', 'report', 'unavailable', 'loading'];
let accessToken;
const formatter = new Intl.NumberFormat('ru-RU');
let currentRequest = 0;

function display(view) {
  for (const id of elements) get(id).hidden = id !== view;
  get('logout').hidden = view !== 'report';
  if (view !== 'report') {
    get('report-content').replaceChildren();
    get('updated').textContent = '';
  }
}

async function request(path, post) {
  let response;
  try {
    response = await fetch('/api/admin/' + path, {
      method: post === undefined ? 'GET' : 'POST',
      credentials: 'same-origin', cache: 'no-store',
      headers: post === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: post === undefined ? undefined : JSON.stringify(post),
    });
  } catch {
    throw new Error('Сайт не отвечает. Проверьте соединение и повторите запрос.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fallback = { 401: 'Проверьте логин и пароль.', 403: 'Для просмотра нужна учётная запись владельца.', 429: 'Слишком много попыток. Попробуйте войти позже.', 503: 'Кабинет пока не настроен.' };
    const error = new Error(data.message || (typeof data.error === 'string' ? data.error : '') || fallback[response.status] || 'Не удалось выполнить запрос. Попробуйте ещё раз.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function node(tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

function section(title) {
  const wrapper = node('section');
  wrapper.className = 'report-section';
  wrapper.append(node('h2', title));
  return wrapper;
}

function numbers(entries) {
  const list = node('dl');
  for (const [label, value] of entries) {
    const group = node('div');
    group.append(node('dt', label), node('dd', value));
    list.append(group);
  }
  return list;
}

function format(value) {
  return Number.isFinite(Number(value)) ? formatter.format(value) : '—';
}

function flowTable(data) {
  const table = node('table');
  table.className = 'report-table';
  table.setAttribute('aria-label', 'Открытки по формату и этапу');
  const head = table.createTHead().insertRow();
  for (const title of ['Этап', 'Личные', 'От коллектива', 'Всего']) {
    const th = node('th', title);
    th.scope = 'col';
    head.append(th);
  }
  const body = table.createTBody();
  for (const [field, title] of [['drafts', 'Созданы'], ['paid', 'Реальные оплаты'], ['published', 'Опубликованы'], ['opened', 'Открыты']]) {
    const row = body.insertRow();
    const header = node('th', title);
    header.scope = 'row';
    row.append(header);
    for (const count of [data.personal?.[field], data.team?.[field], data[field]]) row.append(node('td', format(count)));
  }
  return table;
}

const eventNames = {
  draft_created: 'Создание открытки', preview: 'Предпросмотр', gift_opened: 'Открытие подарка',
  paid: 'Подтверждённая тестовая оплата', checkout: 'Переход к оплате', payment_confirmed: 'Подтверждение оплаты',
  published: 'Публикация подарка', gift_published: 'Публикация подарка', reply_sent: 'Отправка благодарности',
  thanks_sent: 'Отправка благодарности', wish_added: 'Пожелание участника', invite_shared: 'Передача приглашения',
  created: 'Создание открытки', wish: 'Пожелание участника', 'test-payment': 'Подтверждение тестовой оплаты', open: 'Запрос на открытие подарка',
};

const streamNames = { store: 'Витрина', participant: 'Приглашения', recipient: 'Ссылки подарков', reply: 'Ссылки благодарностей', owner: 'Редактор и заказ' };
const actionNames = { preview: 'Предпросмотр автора', 'invite-action': 'Нажатие «Пригласить»', 'words-shown': 'Показ слов в подарке', 'thanks-shown': 'Показ благодарности по ссылке', 'answers-shown': 'Показ ответа в заказе' };
function dataTable(title, columns, rows) {
  const table = node('table');
  table.className = 'report-table';
  table.setAttribute('aria-label', title);
  const head = table.createTHead().insertRow();
  for (const text of columns) {
    const cell = node('th', text);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    values.forEach((value, index) => {
      const cell = node(index ? 'td' : 'th', value);
      if (index === 0) cell.scope = 'row';
      row.append(cell);
    });
  }
  return table;
}

function activitySections(activity) {
  if (!activity) return [];
  const visits = section('Посещения');
  visits.append(node('p', 'Визит заканчивается после 30 минут без переходов. Один браузер может посетить несколько разделов.'));
  visits.append(dataTable('Посещения по разделам', ['Раздел', 'Визиты', 'Браузеры'],
    Object.entries(streamNames).map(([code, label]) => {
      const row = activity.streams.find(item => item.surface === code);
      return [label, format(row?.visits || 0), format(row?.browsers || 0)];
    })));
  if (activity.dates.length) {
    const trend = node('details');
    trend.append(node('summary', 'Визиты на витрину по дням'), dataTable('Дни по московскому времени', ['Дата (МСК)', 'Визиты'],
      activity.dates.map(item => [item.day.split('-').reverse().join('.'), format(item.visits)])));
    visits.append(trend);
  }
  if (activity.previews.length) {
    visits.append(node('p', 'Известные роботы предпросмотра ссылок учитываются отдельно. Запросов за календарные дни периода: ' +
      format(activity.previews.reduce((sum, row) => sum + Number(row.requests), 0)) + '.'));
  }
  const reading = section('Действия и чтение');
  reading.append(node('p', 'Считаем действие с одной открыткой или благодарностью один раз за визит. Показ фиксируется, когда содержимое попадает в видимую область страницы.'));
  reading.append(dataTable('Просмотры и действия', ['Действие', 'За визиты', 'Открытки или ответы'],
    Object.entries(actionNames).map(([code, label]) => {
      const row = activity.actions.find(item => item.kind === code);
      return [label, format(row?.observations || 0), format(row?.subjects || 0)];
    })));
  const attribution = section('Конверсия в оплату');
  const rate = (count, base) => base ? (count / base).toLocaleString('ru-RU', { style: 'percent', maximumFractionDigits: 2 }) : '—';
  const sum = key => activity.sources.reduce((total, item) => total + item[key], 0);
  const traffic = sum('visits');
  if (!traffic) {
    attribution.append(node('p', 'За выбранный период визиты на витрину пока не зарегистрированы.'));
  } else {
    attribution.append(numbers([
      ['Визиты с оплатой', rate(sum('buyers'), traffic)],
      ['Из оформления в оплату', rate(sum('buyers'), sum('checkouts'))],
    ]));
    attribution.append(node('p', 'Берём визиты на витрину за период и заказы из созданных в них черновиков. Учитываем реальные оплаты к моменту отчёта, даже если покупатель вернулся позже. Каждый визит считаем один раз на каждом этапе.'));
    attribution.append(dataTable('Путь к покупке', ['Этап', 'Визиты', 'Доля от всех визитов'],
      [['Витрина', traffic], ['Создали открытку', sum('creators')], ['Оформили заказ', sum('checkouts')], ['Оплатили', sum('buyers')]]
        .map(([label, count]) => [label, format(count), rate(count, traffic)])));
    attribution.append(dataTable('Источники витрины', ['Источник / кампания', 'Визиты', 'С оплатой', 'Конверсия', 'Оплаченные заказы'],
      activity.sources.map(item => [[item.source || 'Источник неизвестен', item.campaign].filter(Boolean).join(' / '), format(item.visits), format(item.buyers), rate(item.buyers, item.visits), format(item.paid)])));
  }
  const sections = [attribution, visits, reading];
  if (activity.cohorts?.length) {
    const cohorts = section('Возвращение по месяцам');
    cohorts.append(node('p', 'Группы за последние 24 месяца, независимо от периода вверху. Процент считается среди браузеров, для которых окно уже завершилось. Учитываются реальные покупки, связь между устройствами пока недоступна.'));
    for (const [kind, title] of [['visits', 'Новый визит в другой день'], ['purchases', 'Второй оплаченный заказ']]) {
      const rows = activity.cohorts.filter(item => item.kind === kind);
      if (!rows.length) continue;
      const groups = [...new Set(rows.map(item => item.month))];
      const details = node('details');
      details.append(node('summary', title));
      const results = groups.map(month => {
        const group = rows.filter(item => item.month === month);
        const fractions = [30,90,180,365].map(days => {
          const stats = group.find(item => Number(item.days) === days);
          return stats?.eligible ? format(Math.round(stats.returned * 100 / stats.eligible)) + '% (' + stats.returned + '/' + stats.eligible + ')' : 'Ещё рано';
        });
        return [month + ' (' + group[0].size + ')', ...fractions];
      });
      const scrolling = node('div');
      scrolling.className = 'report-scroll';
      scrolling.tabIndex = 0;
      scrolling.append(dataTable(title, ['Месяц (браузеры)', '30 дней', '90 дней', '180 дней', '365 дней'], results));
      details.append(scrolling);
      cohorts.append(details);
    }
    sections.push(cohorts);
  }
  return sections;
}

function monitorSection(monitor) {
  const status = section('Нагрузка приложения');
  if (!monitor?.latest) { status.append(node('p', 'Замеры пока не поступили.')); return status; }
  const latest = monitor.latest;
  const time = value => new Date(value).toLocaleString('ru-RU', { dateStyle:'short', timeStyle:'short' });
  const age = Date.now() - new Date(latest.minute).getTime();
  status.append(node('p', (age > 180000 ? 'Нет свежих данных. Последний замер ' : 'Последний замер ') + time(latest.minute) + '. Учитываются HTTP-запросы к приложению, включая служебные и тестовые.'));
  status.append(numbers([
    ['HTTP-запросы за период', format(monitor.http)],
    ['Ошибки сервера и разрывы соединения', format(monitor.errors) + ' из ' + format(monitor.http)],
    ['Время 95% запросов', monitor.p95 ? monitor.p95 + ' мс' : 'Нет запросов'],
    ['Время 95% открытий подарка', monitor.giftP95 ? monitor.giftP95 + ' мс' : 'Нет открытий'],
    ['Память процесса', format(latest.rss_mib) + ' МиБ'],
    ['Использование процессора', latest.cpu_cores == null ? 'Идёт замер' : Number(latest.cpu_cores).toLocaleString('ru-RU', {maximumFractionDigits:2}) + ' ядра'],
    ['Свободно на диске приложения', latest.free_mib == null ? 'Данные недоступны' : format(latest.free_mib) + ' МиБ'],
  ]));
  const peak = monitor.peak;
  if (peak?.peak_at) {
    const rows = [['h','HTTP-запросы'],['g','Открытия подарка'],['v','Визиты на витрину']].map(([key,label]) =>
      [label, ...[1,5,60].map(w => format(peak[key+w] || 0))]);
    const details = node('details');
    details.append(node('summary', 'Пики за минуту, пять минут и час'),
      dataTable('Максимальные суммы за скользящие окна', ['Показатель','1 мин','5 мин','1 час'],rows),
      node('p','Последний минутный пик HTTP-запросов — ' + time(peak.peak_at) + '. В каждой колонке показано наибольшее число за соответствующее окно.'));
    status.append(details);
  }
  return status;
}

function renderReport(data) {
  const mode = data.config?.payments;
  const overview = section('Продажи и вручения');
  const message = mode === 'robokassa-live' ? 'Приём платежей включён.' :
    mode === 'disabled' ? 'Приём платежей выключен.' : 'Включена тестовая оплата.';
  overview.append(node('p', message + ' Продажи считаются по дате оплаты, включая заказы без данных о визите. Сумма до вычета комиссий и возвратов.'));
  overview.append(numbers([
    ['Сумма оплат', (data.gross / 100).toLocaleString('ru-RU', { style: 'currency', currency: 'RUB' })],
    ['Реальные оплаты, заказов', format(data.paid)],
    ['Тестовые оплаты, заказов', format(data.tests)],
    ['Оплачено, ждёт вручения', format(data.waitingHandover)],
  ]));
  const formats = section('По формату');
  formats.append(flowTable(data));
  const feedback = section('Пожелания и ответы');
  feedback.append(numbers([
    ['Пожелания участников', format(data.wishes)],
    ['Бесплатные благодарности', format(data.replies)],
    ['Письма в очереди', format(data.pendingDelivery)],
  ]));
  const blocks = [overview, formats, feedback, ...activitySections(data.activity), monitorSection(data.monitor)];
  if (data.events?.length) {
    const history = section('События за период');
    history.append(numbers(data.events.map(item => [eventNames[item.kind] || item.kind, format(item.count)])));
    blocks.push(history);
  }
  const setup = section('Надо сделать вам');
  const todo = node('ul');
  if (mode !== 'robokassa-live') todo.append(node('li', 'Проверить настройки Robokassa перед включением реальных платежей.'));
  if (data.config?.mail === 'disabled') todo.append(node('li', 'Подключить Yandex Cloud Postbox и проверить доставку письма покупателю и восстановление заказа.'));
  if (todo.children.length) {
    setup.append(todo);
    blocks.push(setup);
  }
  get('report-content').replaceChildren(...blocks);
  const stamp = new Date(data.updatedAt);
  get('updated').textContent = Number.isNaN(stamp.getTime()) ? '' : 'Обновлено ' + stamp.toLocaleString('ru-RU', { dateStyle: 'long', timeStyle: 'short' });
  display('report');
}

async function refresh() {
  const revision = ++currentRequest;
  const period = get('period');
  get('refresh').disabled = true;
  get('status').textContent = '';
  try {
    const report = await request('report?days=' + encodeURIComponent(period.value));
    if (currentRequest === revision) renderReport(report);
  } catch (error) {
    if (currentRequest !== revision) return;
    const unauthorized = [401, 403].includes(error.status);
    display(unauthorized ? 'login' : 'unavailable');
    if (!unauthorized) get('status').textContent = error.message;
  } finally {
    if (currentRequest === revision) get('refresh').disabled = false;
  }
}

function openView(view) {
  display(view);
  get('status').textContent = '';
  get(view).querySelector('h1').focus();
}

function openAccess() {
  accessToken = null;
  get('password-form').reset();
  get('access-form').elements.email.value = get('login-form').elements.email.value;
  openView('access');
}
get('open-access').addEventListener('click', openAccess);
get('another-link').addEventListener('click', openAccess);
for (const button of document.querySelectorAll('[data-back]'))
  button.addEventListener('click', () => openView('login'));

function handleForm(id, submit) {
  get(id).addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type=submit]');
    if (button.disabled) return;
    button.disabled = true;
    try { await submit(form); }
    catch (error) { if (!form.closest('section').hidden) get('status').textContent = error.message; }
    finally { button.disabled = false; }
  });
}
handleForm('access-form', async form => {
  const email = form.elements.email.value.trim();
  await request('access-link', {email});
  if (get('access').hidden) return;
  get('login-form').elements.email.value = email;
  openView('sent');
});
handleForm('password-form', async form => {
  const password = form.elements.password.value;
  if (password !== form.elements.confirmation.value) {
    form.elements.confirmation.focus();
    throw new Error('Пароли не совпадают.');
  }
  await request('password', {token:accessToken, password});
  accessToken = null;
  form.reset();
  openView('login');
  get('status').textContent = 'Пароль сохранён. Войдите с почтой владельца и новым паролем.';
});
handleForm('login-form', async form => {
  await request('login', { email: form.elements.email.value.trim(), password: form.elements.password.value });
  form.reset();
  await refresh();
  if (!get('report').hidden) get('report').querySelector('h1').focus();
});
get('logout').addEventListener('click', async () => {
  get('logout').disabled = true;
  ++currentRequest;
  try {
    await request('logout', {});
    display('login');
    get('status').textContent = 'Вы вышли из кабинета.';
    get('login-form').elements.email.focus();
  } catch (error) { get('status').textContent = error.message; }
  finally { get('logout').disabled = false; }
});
get('period').addEventListener('change', refresh);
get('refresh').addEventListener('click', refresh);
get('retry').addEventListener('click', refresh);
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  display('loading');
  refresh();
});
function openMailLink() {
  const secret = new URLSearchParams(location.hash.slice(1)).get('access');
  if (!secret) return false;
  accessToken = secret;
  history.replaceState(null, '', location.pathname);
  ++currentRequest;
  get('password-form').reset();
  openView('password');
  return true;
}
window.addEventListener('hashchange', openMailLink);
if (!openMailLink()) refresh();
