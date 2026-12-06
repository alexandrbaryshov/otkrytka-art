const get = id => document.getElementById(id);
const login = get('login');
const search = get('search');
const form = get('action');
const phase = {paid: 'Оплачен', cancelled: 'Оплата отменена', pending: 'Ждёт оплаты'};
let current;

async function api(path, data) {
  const response = await fetch('/api/support' + path, data === undefined ? {} : {
    method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(data),
  });
  const json = await response.json();
  if (!response.ok) {
    if (response.status === 401) setSignedIn(false);
    throw Error(json.error || 'Запрос не выполнен.');
  }
  return json;
}
function setSignedIn(yes) {
  login.hidden = yes;
  search.hidden = !yes;
  get('logout').hidden = !yes;
  if (!yes) { current = undefined; get('order').hidden = true; form.reset(); }
}
function updateAction() {
  const refund = form.elements.type.value === 'refund';
  for (const name of ['name', 'message']) {
    get(name + '-row').hidden = refund;
    form.elements[name].disabled = refund;
  }
  get('apply').textContent = refund ? 'Закрыть доступ и записать тестовый возврат' : 'Сохранить исправление';
  get('hint').textContent = refund ? 'После записи возврата подарок и сбор по этому заказу станут недоступны.'
    : 'Код действует 15 минут. Владелец получает его на странице заказа для выбранного действия.';
}
function date(time) { return new Date(time).toLocaleString('ru-RU'); }
function show(result) {
  current = result;
  const description = [phase[result.status], result.mode === 'team' ? 'От коллектива' : 'Личная', result.amount + ' ₽'];
  if (result.published) description.push('Опубликована');
  if (result.refundedAt) description.push('Полный тестовый возврат от ' + date(result.refundedAt));
  get('summary').textContent = description.join(' · ');
  get('delivery').textContent = 'Писем в очереди — ' + result.queuedMail.length + '.' + (result.review ? ' Отзыв покупателя: ' + result.review : '');
  form.reset();
  form.elements.name.value = result.name;
  form.elements.message.value = result.message;
  form.hidden = result.status !== 'paid' || !!result.refundedAt;
  get('order').hidden = false;
  get('history').replaceChildren(...result.audit.map(item => {
    const li = document.createElement('li');
    li.textContent = [date(item.created_at), item.actor, item.action === 'test-refund' ? 'Тестовый возврат' : 'Исправление', item.reason].join(' · ');
    return li;
  }));
  if (!result.audit.length) get('history').textContent = 'Обращений пока нет.';
  updateAction();
}
function busy(target, callback) {
  return async event => {
    event.preventDefault();
    const button = target.matches('form') ? target.querySelector('button') : target;
    if (button.disabled) return;
    button.disabled = true;
    get('notice').textContent = '';
    try { await callback(); }
    catch (error) { get('notice').textContent = error.message; }
    finally { button.disabled = false; }
  };
}
login.addEventListener('submit', busy(login, async () => {
  await api('/login', Object.fromEntries(new FormData(login)));
  login.reset(); setSignedIn(true); search.elements.order.focus();
}));
get('logout').addEventListener('click', busy(get('logout'), async () => {
  await api('/logout', {}); setSignedIn(false); search.reset();
}));
search.addEventListener('submit', busy(search, async () => {
  current = undefined; get('order').hidden = true;
  const id = encodeURIComponent(search.elements.order.value.trim());
  show(await api('/orders/' + id));
}));
form.elements.type.addEventListener('change', updateAction);
form.addEventListener('submit', busy(form, async () => {
  if (!current) return;
  const route = '/orders/' + encodeURIComponent(current.id);
  const data = Object.fromEntries(new FormData(form));
  await api(route + (data.type === 'refund' ? '/refund' : '/correct'), {...data, version: current.version});
  show(await api(route)); get('notice').textContent = 'Действие записано в журнал.';
}));
try {
  await api('/session'); setSignedIn(true);
} catch (error) {
  setSignedIn(false);
  if (error.message !== 'Войдите в кабинет.') get('notice').textContent = error.message;
}
