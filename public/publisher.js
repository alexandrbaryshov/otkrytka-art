import { renderCard } from './player.js';

const get = id => document.getElementById(id);
let designs = [];
let active;
let saving = false;

function message(text) { get('status').textContent = text; }
function sessionScreen(screen) {
  for (const name of ['loading','login','catalog-workbench','unavailable']) get(name).hidden = name !== screen;
  get('logout').hidden = screen !== 'catalog-workbench';
}
async function api(path, method = 'GET', body) {
  const response = await fetch('/api/publisher/' + path, {
    method, headers: body ? {'Content-Type':'application/json'} : {}, body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401) sessionScreen('login');
    throw Object.assign(new Error(result.error || 'Не удалось выполнить действие.'), {status:response.status});
  }
  return result;
}
function draw() {
  const version = Number(get('edition').value);
  const team = get('format').value === 'team';
  get('publication-status').textContent = active.edition ? 'В каталоге сейчас версия ' + active.edition + '.' : 'Оформление снято с публикации.';
  get('publish').disabled = saving || version === active.edition;
  get('withdraw').disabled = saving || active.edition === null;
  const card = { theme:active.id, templateVersion:version, holiday:'birthday', name:'Алёна', mode:team?'team':'personal',
    message:'Пусть этот год принесёт новые встречи и добрые новости!', signature:'Маша',
    photoUrl:get('with-photo').checked ? '/assets/shared/envelope.webp' : null,
    wishes:team?[{message:'Как здорово, что мы работаем вместе. С днём рождения!',signature:'Коллеги'}]:[] };
  renderCard(get('sample'),card);
}
function selectDesign() {
  active = designs.find(item => item.id === get('design').value);
  get('edition').replaceChildren(...active.editions.map(version=>new Option('Версия '+version, String(version))));
  get('edition').value = String(active.edition ?? active.editions.at(-1));
  draw();
}
async function load(id) {
  designs = await api('designs');
  get('design').replaceChildren(...designs.map(design=>new Option(design.label,design.id)));
  if (id) get('design').value = id;
  selectDesign();
  sessionScreen('catalog-workbench');
}
async function start() {
  try { await load(); }
  catch (error) {
    sessionScreen(error.status===401?'login':'unavailable');
    if (error.status!==401) message(error.message);
  }
}
async function publish(edition) {
  if (saving) return;
  saving = true;
  draw();
  get('design').disabled = true;
  try {
    await api('designs/'+active.id,'PATCH',{revision:active.revision,edition});
    await load(active.id);
    message(edition===null?'Оформление убрано из каталога.':'Версия опубликована.');
  } catch(error) {
    message(error.message);
    if (error.status===409) await load(active.id);
  } finally { saving=false; get('design').disabled=false; draw(); }
}
get('edition-form').addEventListener('submit',event=>{event.preventDefault(); publish(Number(get('edition').value));});
get('withdraw').addEventListener('click',()=>publish(null));
get('design').addEventListener('change',selectDesign);
for (const id of ['format','with-photo','edition']) get(id).addEventListener('change',draw);
get('retry').addEventListener('click',start);
get('login-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  try { await api('login','POST',Object.fromEntries(new FormData(form))); form.reset(); message(''); await load(); }
  catch(error) { message(error.message); }
});
get('logout').addEventListener('click',async()=>{
  try { await api('logout','POST',{}); sessionScreen('login'); message(''); }
  catch(error) { message(error.message); }
});
start();
