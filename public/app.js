import { availableHolidays, birthdaySceneFor, offers, templateFor, upcomingHolidays } from './templates.js';
import { startArrival } from './arrival.js';

const query = new URLSearchParams(location.search);
let renderCard;
const find = (id) => document.getElementById(id);
const body = document.body;
const shell = find("shell");
const screens = Array.from(document.querySelectorAll("[data-screen]"));
const progress = find("progress");
const progressSteps = Array.from(progress.querySelectorAll("li"));
const nameField = find("recipient-name");
const textField = find("greeting-text");
const form = find("card-form");
const compactEditor = matchMedia("(max-width:45rem)");
compactEditor.addEventListener("change", () => {
  if (compactEditor.matches) find("editor-preview").replaceChildren();
  else if (draft) updatePreview();
});
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const stepNumbers = { editor: 4, preview: 4, payment: 5 };
let focusFrame = 0;

function showScreen(step, { animate = true, focus = true } = {}) {
  window.cancelAnimationFrame(focusFrame);
  body.dataset.step = step;
  let currentScreen = null;

  for (const screen of screens) {
    const isCurrent = screen.dataset.screen === step;
    if (!isCurrent && !screen.hidden) {
      screen.querySelector("birthday-postcard")?.stopMusic();
      if (screen.dataset.screen === "preview") find("finished-card").replaceChildren();
    }
    screen.hidden = !isCurrent;
    screen.classList.toggle("is-entering", isCurrent && animate);
    if (isCurrent) currentScreen = screen;
  }

  shell.inert = !currentScreen;
  const stepNumber = stepNumbers[step];
  progress.hidden = !stepNumber;

  for (const item of progressSteps) {
    const number = Number(item.dataset.progress);
    item.classList.toggle("is-past", number < stepNumber);
    if (number === stepNumber) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  }


  if (currentScreen) {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (focus) focusFrame = window.requestAnimationFrame(() => currentScreen.querySelector("h1").focus({ preventScroll: true }));
  }
}

const fields = { name: nameField, message: textField, signature: find("signature"), deadline: find("deadline") };
let draft = null;
let pendingSave = Promise.resolve();
let saveTimer = 0;
let conflict = false;
let working = false;
let reviewedVersion = null;
const config = { payments: shell.dataset.payments || "disabled" };

const draftId = location.pathname.match(/^\/create\/([^/]+)\/?$/)?.[1];
const editingId = query.get("edit");
const draftPath = id => "/api/drafts/" + encodeURIComponent(id);
const createPath = id => "/create/" + encodeURIComponent(id);
const price = () => offers[draft.mode] + " ₽";
const hasTestBilling = () => ["test","robokassa-test"].includes(config.payments);
function remember(key, value) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* Browser storage is optional. */ }
}
function recall(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function announce(text) {
  find("feedback").firstElementChild.textContent = text;
  find("feedback").hidden = false;
}
async function api(path, { method = "GET", data, file } = {}) {
  let response;
  try {
    response = await fetch(path, { method, cache: "no-store", headers: data ? {"Content-Type":"application/json"} : file ? {"Content-Type":file.type} : {}, body: data ? JSON.stringify(data) : file });
  } catch {
    throw new Error("Нет связи. Проверь подключение и повтори.");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(typeof body.error === "string" ? body.error : body.message || "Не удалось выполнить действие. Повтори ещё раз.");
    error.status = response.status;
    throw error;
  }
  return body;
}
let navigating = false;
function route(url) {
  location.assign(url);
  navigating = true;
}
function fieldValues() {
  return { name: nameField.value.trim(), message: textField.value.trim(), signature: fields.signature.value.trim(), ...(draft?.mode === "team" ? { deadline: fields.deadline.value || null } : {}) };
}
function changes() {
  if (!draft) return {};
  return Object.fromEntries(Object.entries(fieldValues()).filter(([key, value]) => (value ?? "") !== (draft[key] ?? "")));
}
function savedStatus(message, retry = false) {
  find("save-status").textContent = message;
  find("retry-save").hidden = !retry;
  find("retry-save").textContent = conflict ? "Обновить черновик" : "Повторить";
}
function showWishes() {
  if (!draft || draft.mode !== "team") return;
  const ready = Boolean(draft.name?.trim() && draft.inviteUrl);
  find("invite-button").disabled = !ready;
  find("invite-note").textContent = ready ? "Отправь приглашение в общий чат. Коллеги смогут написать без регистрации." : "Укажи имя получателя, чтобы пригласить коллег.";
  const wishes = draft.wishes ?? [];
  find("wish-count").textContent = "Пожеланий коллег · " + wishes.length;
  find("wish-list").replaceChildren(...wishes.map(wish => {
    const item = document.createElement("li");
    const author = document.createElement("strong");
    const words = document.createElement("p");
    author.textContent = wish.signature;
    words.textContent = wish.message;
    item.append(author, words);
    return item;
  }));
}
function updatePreview() {
  if (!compactEditor.matches) renderCard(find("editor-preview"), { ...draft, ...fieldValues() });
  find("remove-photo").hidden = !draft.photoUrl;
  find("photo-label").textContent = draft.photoUrl ? "Заменить фото" : "Добавить фото";
}
// All draft writes run in order; each operation reads the latest server version at execution.
function serialize(operation) {
  const next = pendingSave.then(operation);
  pendingSave = next.catch(() => {});
  return next;
}
async function save() {
  clearTimeout(saveTimer);
  return serialize(async () => {
    if (conflict) throw new Error("Черновик изменился. Обнови его перед продолжением.");
    const patch = changes();
    if (Object.keys(patch).length) {
      savedStatus("Сохраняем…");
      try {
        draft = await api(draftPath(draft.id), {method:"PATCH", data:{ ...patch, version:draft.version }});
      } catch (error) {
        conflict = error.status === 409;
        savedStatus(conflict ? "Черновик изменился. Твои слова пока в форме." : error.message, true);
        throw error;
      }
      showWishes();
    }
    savedStatus(Object.keys(changes()).length ? "Есть изменения…" : "Черновик сохранён");
  });
}
function submitLater() {
  clearTimeout(saveTimer);
  savedStatus("Есть изменения…");
  saveTimer = setTimeout(() => save().catch(() => {}), 550);
}
function fillEditor() {
  for (const [key, input] of Object.entries(fields)) input.value = draft[key] ?? "";
  const team = draft.mode === "team";
  find("group-panel").hidden = !team;
  textField.required = !team;
  fields.signature.required = !team;
  document.querySelector("label[for=greeting-text]").textContent = team ? "Твои слова (необязательно)" : "Поздравление";
  document.querySelector("label[for=signature]").textContent = team ? "Твоя подпись" : "Подпись";
  showWishes();
  updatePreview();
  savedStatus("Черновик сохранён");
  remember("otdushi:last-draft", draft.id);
}
function showEditorStep(step, push = false) {
  if (push && body.dataset.step !== step) {
    const url = createPath(draft.id) + (step === "editor" ? "" : "?view=" + step);
    if (history.state?.previous === step) return history.back();
    const forward = step === "payment" || (step === "preview" && body.dataset.step === "editor");
    if (forward) history.pushState({previous:body.dataset.step}, "", url);
    else history.replaceState(null, "", url);
  }
  if (step === "preview" || step === "payment") {
    if (!form.checkValidity()) {
      history.replaceState(null, "", createPath(draft.id));
      showScreen("editor");
      return;
    }
    if (step === "payment" && (config.payments === "disabled" || upcomingHolidays.has(draft.holiday))) {
      history.replaceState(null, "", createPath(draft.id) + "?view=preview");
      step = "preview";
    }
    reviewedVersion = draft.version;
    if (step === "preview") {
      const scene = birthdaySceneFor(templateFor(draft.theme, draft.templateVersion), draft.holiday);
      const playFirst = scene && (draft.theme === "soviet" || scene.kind === 'film');
      renderCard(find("finished-card"), draft, playFirst ? { open: false } : undefined);
    }
    const disabled = config.payments === "disabled" || upcomingHolidays.has(draft.holiday);
    find("preview-note").textContent = config.payments === "disabled" ? "Черновик сохранён. Приём оплаты откроется после активации магазина." : disabled ? "Черновик сохранён. Продажи ещё не открыты." : hasTestBilling() ? "Пробное оформление заказа. Деньги не списываются." : "90 дней доступа по ссылке со дня вручения.";
    find("preview-checkout").disabled = disabled;
    find("preview-checkout").textContent = disabled ? "Оплата пока недоступна · " + price() : (hasTestBilling() ? "Проверить оплату · " : "Перейти к оплате · ") + price();
    if (step === "payment") {

      find("payment-type").textContent = draft.mode === "team" ? "Открытка от коллектива" : "Личная открытка";
      find("payment-price").textContent = price();
      find("checkout-info").textContent = (hasTestBilling() ? "Деньги не списываются. " : "Оплата через Робокассу. ") + "Ссылка появится на странице заказа. Укажите свою почту для благодарности от получателя.";
      find("pay-button").textContent = hasTestBilling() ? "Открыть тестовый банк" : "Перейти в банк";
    }
  }
  showScreen(step);
}
async function createDraft(selection) {
  const next = await api("/api/drafts", { method:"POST", data:selection });
  remember("otdushi:last-draft", next.id);
  history.replaceState({...history.state, createdDraft:next.id}, "");
  route(createPath(next.id));
}

async function personalize(selection) {
  const id = editingId || history.state?.createdDraft;
  if (!id) return createDraft(selection);
  const path = draftPath(id);
  const current = await api(path);
  if (current.orderUrl) return editingId ? location.replace(current.orderUrl) : createDraft(selection);
  const {holiday, theme, templateVersion} = selection;
  if (current.holiday !== holiday || current.theme !== theme || current.templateVersion !== templateVersion) {
    await api(path, {method:"PATCH", data:{holiday, theme, templateVersion, version:current.version}});
  }
  route(createPath(current.id));
}
async function refreshDraft() {
  await save();
  const current = await api(draftPath(draft.id));
  if (!Object.keys(changes()).length) {
    draft = current;
    fillEditor();
    savedStatus("Пожелания обновлены");
  }
}
async function copyInvitation() {
  await save();
  if (!draft.inviteUrl) return;
  const deadline = draft.deadline ? " Напишите до " + new Date(draft.deadline.slice(0,10) + "T12:00").toLocaleDateString("ru-RU") + "." : "";
  const text = "Собираем открытку для " + draft.name + "! Оставьте пару тёплых слов." + deadline + "\n" + new URL(draft.inviteUrl, location.origin).href;
  try {
    await navigator.clipboard.writeText(text);
    savedStatus("Приглашение скопировано");
  } catch {
    const area = find("invite-copy");
    area.hidden = false; area.value = text; area.select();
    savedStatus("Выделили текст приглашения — скопируй его.");
  }
}
async function updatePhoto(file) {
  await save();
  await serialize(async () => {
    const path = draftPath(draft.id);
    draft = file
      ? await api(path + "/photo?version=" + draft.version, {method:"POST", file})
      : await api(path, {method:"PATCH", data:{version:draft.version, photoUrl:null}});
    updatePreview();
    savedStatus(file ? "Фото сохранено" : "Фото удалено");
  });
}
function catalogUrl(edit) {
  const params = new URLSearchParams({mode:draft.mode, holiday:draft.holiday, selected:draft.theme});
  if (edit) {
    params.set('theme',draft.theme);
    params.set('edition',draft.templateVersion ?? 1);
    params.set('edit',draft.id);
  }
  return '/catalog?' + params;
}

async function goBack() {
  await save();
  route(catalogUrl(true));
}

const writingQuestions = {
  personal: [
    "Какой ваш общий момент до сих пор тебя смешит?",
    "За какую мелочь тебе давно хочется сказать спасибо?",
    "Куда тебе хочется снова отправиться вместе?",
    "Какая песня напоминает тебе об этом человеке и почему?",
    "Какой день из вашей дружбы хочется прожить ещё раз?",
    "Чего ты желаешь этому человеку в ближайший год?",
  ],
  team: [
    "Какую общую победу вы до сих пор вспоминаете?",
    "Когда помощь этого человека особенно пригодилась команде?",
    "Какая фраза коллеги стала вашей общей шуткой?",
    "Какой рабочий день вам хотелось бы повторить?",
    "За что команда хочет сказать спасибо?",
    "Чего вы хотите пожелать коллеге за пределами работы?",
  ],
};

function showWritingQuestion() {
  const prompt = find("writing-prompt");
  const choices = writingQuestions[draft.mode].filter(question => question !== prompt.textContent);
  prompt.hidden = false;
  prompt.textContent = choices[Math.floor(Math.random() * choices.length)];
}

const actions = {
  back: goBack,
  editor: () => showEditorStep("editor", true),
  preview: () => showEditorStep("preview", true),
  payment: () => showEditorStep("payment", true),
  replay: startArrival,
  dismiss: () => { find("feedback").hidden = true; },
  suggestion: showWritingQuestion,
  invite: copyInvitation,
  "refresh-wishes": refreshDraft,
  "remove-photo": () => updatePhoto(null),
  retry: async () => {
    if (!conflict) return save();
    const latest = await api(draftPath(draft.id));
    if (latest.orderUrl) return location.replace(latest.orderUrl);
    // Merge only edits made in this tab, keeping other fields at their current values.
    const mine = changes();
    draft = latest;
    fillEditor();
    for (const [key,value] of Object.entries(mine)) fields[key].value = value ?? "";
    conflict = false;
    updatePreview();
    await save();
  }
};
async function run(task, button) {
  if (working || navigating) return;
  working = true;
  if (button) button.setAttribute("aria-busy", "true");
  try { await task(); }
  catch (error) { announce(error.message); }
  finally { working = false; if (button) button.removeAttribute("aria-busy"); }
}
document.addEventListener("click", event => {
  const trigger = event.target.closest('button[data-action]');
  if (trigger && Object.hasOwn(actions,trigger.dataset.action)) run(actions[trigger.dataset.action],trigger);
});
function validateText() {
  for (const field of [nameField,textField,fields.signature]) {
    field.setCustomValidity(field.required && !field.value.trim() ? "Заполни это поле." : "");
  }
}
form.addEventListener("input", e => {
  if (!draft || e.target === find("photo-input") || e.target === find("invite-copy")) return;
  if (draft.mode === "team") fields.signature.required = Boolean(textField.value.trim());
  validateText();
  updatePreview();
  submitLater();
});
form.addEventListener("submit", e => {
  e.preventDefault();
  run(async () => {
    validateText();
    if (!form.reportValidity()) return;
    await save();
    if (draft.mode === "team") await refreshDraft();
    showEditorStep("preview", true);
  }, e.submitter);
});
find("photo-input").addEventListener("change", event => {
  const [file] = event.target.files;
  if (file) run(async () => {
    savedStatus("Сохраняем фото…");
    try { await updatePhoto(file); } finally { event.target.value = ""; }
  });
});
find("checkout-form").addEventListener("submit", event => {
  event.preventDefault();
  if (config.payments === "disabled") return;
  run(async () => {
    try {
      const result = await api(draftPath(draft.id) + "/order", {method:"POST", data:{version:reviewedVersion, promo:find("idea-promo").value.trim(), email:find("buyer-email").value.trim()}});
      remember("otdushi:last-draft", draft.id);
      // The order now owns the draft. Don't leave a resubmittable checkout behind the bank.
      history.replaceState(null, "", catalogUrl(false));
      route(result.url || result.orderUrl);
    } catch (error) {
      if (error.status === 409) {
        draft = await api(draftPath(draft.id));
        if (draft.orderUrl) return location.replace(draft.orderUrl);
        fillEditor();
        showEditorStep("preview", true);
      }
      throw error;
    }
  }, event.submitter);
});
addEventListener("pageshow", event => {
  navigating = false;
  // Back/forward cache may contain an obsolete form or another design of this draft.
  if (event.persisted && draftId && !Object.keys(changes()).length) location.reload();
});
addEventListener("popstate", () => {
  if (draftId && draft) {
    const step = new URLSearchParams(location.search).get("view");
    showEditorStep(["payment","preview"].includes(step) ? step : "editor");
  }
});
addEventListener("beforeunload", event => {
  if (draft && Object.keys(changes()).length) event.preventDefault();
});
document.addEventListener("visibilitychange", () => {
  body.classList.toggle("backgrounded", document.hidden);
  if (document.hidden && draft && !conflict && Object.keys(changes()).length) save().catch(() => {});
});

async function boot() {
  if (draftId) {
    const [data,player] = await Promise.all([api(draftPath(draftId)),import('./player.js')]);
    draft = data;
    renderCard = player.renderCard;
    if (draft.orderUrl) {
      const returning = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
      return location.replace(returning ? catalogUrl(false) : draft.orderUrl);
    }
    fillEditor();
    const step = query.get('view');
    showEditorStep(['payment','preview'].includes(step) ? step : 'editor');
  } else if (body.dataset.step === 'demo') {
    const target = find('demo-card');
    find('demo-back').addEventListener('click', event => {
      const nav = window.navigation;
      const previous = nav?.entries()[nav.currentEntry.index - 1];
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey &&
          previous?.getState()?.example === location.href) {
        event.preventDefault();
        history.back();
      }
    });
    const {theme,edition,holiday} = target.dataset;
    const mode = query.get('mode') === 'team' ? 'team' : 'personal';
    const sample = {mode,theme,holiday,templateVersion:Number(edition)};
    const button = find('demo-personalize');
    button.disabled = false;
    button.onclick = () => run(() => personalize(sample),button);
    const occasion = window.OTDUSHI_CONTENT.holidays.find(item => item.id === holiday);
    const player = await import('./player.js');
    player.renderCard(target,{...sample,name:'Алёна',message:occasion[mode][0],signature:mode === 'team' ? 'Коллеги' : 'С любовью, Маша',wishes:[]},{open:false, demo:true});
    target.addEventListener('click', event => {
      if (!event.target.closest('button')) return;
      target.classList.add('expanded');
      target.firstElementChild.firstElementChild.scrollIntoView({block:'center'});
    });
  } else {
    const listed = JSON.parse(find('catalog-summary').dataset.editions).map(([id,v])=>templateFor(id,v)).filter(Boolean);
    const previous = recall('otdushi:last-draft');
    if (previous) { find('resume-draft').href = createPath(previous); find('resume-draft').hidden = false; }
    const {initializeHome} = await import('./home-frame.js');
    initializeHome(listed, personalize, availableHolidays(listed));
    let first = true;
    try {
      first = !sessionStorage.getItem('otdushi:arrival');
      sessionStorage.setItem('otdushi:arrival','1');
    } catch { /* Browser storage is optional. */ }
    const mobile = matchMedia('(pointer:coarse), (max-width: 48rem)').matches;
    const network = navigator.connection;
    if (first && !location.search && !reducedMotion.matches && !mobile && !network?.saveData &&
        !['slow-2g','2g','3g'].includes(network?.effectiveType)) startArrival();
  }
}

boot().catch(error => {
  if (error.status === 404 && draftId === recall('otdushi:last-draft')) remember('otdushi:last-draft',null);
  if (!draftId) return announce('Не всё загрузилось. Проверьте подключение к интернету.');
  find('route-error').textContent = error.message;
  showScreen('error');
});
