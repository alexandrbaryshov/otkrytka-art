import { occasions } from './occasions.js';
import { initializeHome } from '/home-frame.js';
import { birthdaySceneFor, catalog, fitsHoliday, isPaperBirthday, newYearSceneFor, offers, styleName, templateFor, upcomingHolidays } from '/templates.js';
import { playLetterFilm } from '/film.js';
import { renderCard } from "/player.js";

const originals = window.OTDUSHI_CONTENT.holidays;
const calendarOnly = new Set(["old-new-year", "constitution", "new-year-eve"]);
const annual = occasions(new Date().getFullYear()).filter(item => !calendarOnly.has(item.id)).map(({id,label}) => ({
  ...originals.find(item => item.id === id), id, label,
}));
const holidays = [originals[0], ...annual, ...originals.slice(1).filter(item => !annual.some(event => event.id === item.id))];
const query = new URLSearchParams(location.search);
const snapshot = document.getElementById("catalog-summary")?.dataset.editions;
const listedThemes = snapshot ? JSON.parse(snapshot).map(([id,version]) => templateFor(id, version)).filter(Boolean) : catalog;
const catalogHoliday = query.get("holiday");
const exampleId = location.pathname.match(/^\/catalog\/([^/]+)\/?$/)?.[1];
const themes = listedThemes.filter(theme => fitsHoliday(theme, catalogHoliday) || (!catalogHoliday && theme.id === exampleId));
// An existing draft keeps its chosen edition when the author revisits the picker.
const savedTemplate = query.has("edit") && templateFor(query.get("theme"), Number(query.get("edition")));
if (savedTemplate && fitsHoliday(savedTemplate, catalogHoliday)) {
  const index = themes.findIndex(theme => theme.id === savedTemplate.id);
  if (index === -1) themes.push(savedTemplate);
  else themes[index] = savedTemplate;
}
const find = (id) => document.getElementById(id);
const body = document.body;
const shell = find("shell");
const screens = Array.from(document.querySelectorAll("[data-screen]"));
const progress = find("progress");
const progressSteps = Array.from(progress.querySelectorAll("li"));
const holidayWheel = find("holiday-wheel");
const cardsTrack = find("cards-track");
const nameField = find("recipient-name");
const textField = find("greeting-text");
const form = find("card-form");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const stepNumbers = { recipient: 1, holiday: 2, cards: 3, editor: 4, preview: 4, payment: 5, paid: 5, done: 5, mail: 5 };
const state = { mode: "personal", holiday: 0, theme: 0, examples: false, pinnedTheme: false };
let finishArrival = null;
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
  progress.hidden = !stepNumber || (step === "cards" && state.examples);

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

function cyclicOffset(index, current, length) {
  const half = Math.floor(length / 2);
  return (index - current + half + length) % length - half;
}

function setPosition(element, offset, scale, opacity) {
  const previousOffset = Number(element.style.getPropertyValue("--offset"));
  element.classList.toggle("is-wrapping", Math.abs(previousOffset - offset) > 2);
  element.style.setProperty("--offset", offset);
  element.style.setProperty("--size", scale);
  element.style.setProperty("--fade", opacity);
}

const availableHolidays = new Set(listedThemes.map(theme => theme.holiday ?? (theme.birthdayScene ? "birthday" : undefined)));
for (const holiday of upcomingHolidays) availableHolidays.delete(holiday);
const holidayOptions = holidays.map((holiday, index) => {
  const option = document.createElement("div");
  option.className = "holiday-option";
  option.dataset.holidayIndex = index;
  option.id = `holiday-${holiday.id}`;
  option.setAttribute("role", "option");
  option.textContent = holiday.label;
  if (!availableHolidays.has(holiday.id)) {
    option.setAttribute("aria-disabled", "true");
    const sticker = document.createElement("span");
    sticker.className = "holiday-sticker";
    sticker.textContent = "скоро";
    option.append(" ", sticker);
  }
  holidayWheel.append(option);
  return option;
});

function selectHoliday(index) {
  state.holiday = (index + holidays.length) % holidays.length;
  document.querySelector('[data-action="holiday-next"]').disabled = !availableHolidays.has(holidays[state.holiday].id);
  holidayOptions.forEach((option, optionIndex) => {
    const offset = cyclicOffset(optionIndex, state.holiday, holidays.length);
    const distance = Math.abs(offset);
    const offscreen = distance > 2;
    setPosition(option, offset, 1 - .075 * distance, offscreen ? 0 : [1, .95, .90][distance]);
    option.setAttribute("aria-selected", String(offset === 0));
    option.dataset.offscreen = String(offscreen);
    if (offscreen) option.setAttribute("aria-hidden", "true");
    else option.removeAttribute("aria-hidden");
  });
  holidayWheel.setAttribute("aria-activedescendant", holidayOptions[state.holiday].id);
}

function coverArt(theme) {
  if (theme.coverImage) {
    const image = document.createElement("img");
    image.className = "cover-image";
    image.alt = "";
    image.src = theme.coverImage;
    return image.outerHTML;
  }
  return `<span class="cover-art" aria-hidden="true">
    <svg class="cover-symbol"><use href="#${theme.symbol}"/></svg>
    <svg class="twinkle"><use href="#icon-spark"/></svg>
    <svg class="twinkle"><use href="#icon-spark"/></svg>
  </span>`;
}

const themeCards = themes.map((theme, index) => {
  const carouselHoliday = holidays.find(holiday => holiday.id === (theme.holiday || (query.has("mode") && query.get("holiday")))) || holidays[0];
  const paperBirthday = isPaperBirthday(theme, carouselHoliday.id);
  const birthdayScene = birthdaySceneFor(theme, carouselHoliday.id);
  const newYearScene = newYearSceneFor(theme, carouselHoliday.id);
  const cover = birthdayScene || newYearScene || theme;
  const button = document.createElement("button");
  button.type = "button";
  button.className = `carousel-card template template--${theme.palette}`;
  button.classList.toggle('template--soviet-new-year', Boolean(newYearScene));
  button.classList.toggle('template--christmas-watercolor', Boolean(theme.christmasScene));
  button.classList.toggle('template--wedding-love-is', Boolean(theme.weddingScene));
  button.classList.toggle("template--paper-birthday", paperBirthday);
  button.classList.toggle("template--paper-birthday-film", Boolean(birthdayScene && theme.id === 'handmade' && !paperBirthday));
  button.classList.toggle("template--anime-birthday", Boolean(birthdayScene && theme.id === 'anime'));
  button.classList.toggle("template--soviet-birthday", Boolean(birthdayScene && theme.id === 'soviet'));
  button.classList.toggle("template--gatsby-birthday", Boolean(birthdayScene && theme.id === 'hero'));
  button.classList.toggle("template--funny-birthday", Boolean(birthdayScene && theme.id === 'funny'));
  button.dataset.themeIndex = index;
  button.setAttribute("aria-label", cover.caption);
  if (cover.coverImage) button.style.setProperty("--cover-background", `url("${cover.coverImage}")`);
  const artwork = coverArt(cover);
  const illustration = paperBirthday
    ? `<span class="birthday-cover-art">${artwork}<span class="birthday-cover-box"></span></span>`
    : artwork;
  button.innerHTML = `<span class="card-cover" aria-hidden="true">${illustration}${cover.preview ? '<b></b>' : ''}</span>`;
  if (cover.preview) button.querySelector("b").textContent = cover.preview;
  cardsTrack.append(button);
  return button;
});

function selectTheme(index) {
  if (!themes.length) return;
  state.theme = (index + themes.length) % themes.length;
  themeCards.forEach((card, cardIndex) => {
    const offset = cyclicOffset(cardIndex, state.theme, themes.length);
    const distance = Math.abs(offset);
    setPosition(card, offset, [1.12, .89, .77][Math.min(distance, 2)], [1, .91, .67][distance] ?? 0);
    card.style.setProperty("--layer", 5 - distance);
    card.classList.toggle("is-current", offset === 0);
    card.setAttribute("aria-pressed", String(offset === 0));
    card.tabIndex = offset === 0 ? 0 : -1;
  });
  find("theme-caption").textContent = themeCards[state.theme].getAttribute("aria-label");
}

function openCards(examples = false) {
  if (!themes.length) {
    find("cards-heading").textContent = "Каталог обновляется";
    find("card-holiday").textContent = "Новые открытки появятся здесь.";
    find("theme-next").hidden = true;
    document.querySelector(".carousel").hidden = true;
    showScreen("cards");
    return;
  }
  state.examples = examples;
  find("cards-heading").textContent = examples ? "Примеры открыток" : "Выбери открытку";
  find("card-holiday").textContent = examples ? "Полистай разные стили" : holidays[state.holiday].label;
  find("theme-next").textContent = examples ? "Открыть пример" : "Посмотреть открытку";
  selectTheme(state.theme);
  showScreen("cards");
}

cardsTrack.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  selectTheme(state.theme + (event.key === "ArrowRight" ? 1 : -1));
  if (event.target !== cardsTrack) themeCards[state.theme].focus({ preventScroll: true });
});

function respondToWheel(element, axis, shift) {
  let lastMovement = -Infinity;
  let accumulated = 0;
  element.addEventListener("wheel", (event) => {
    if (event.ctrlKey) return;
    const delta = axis === "y" ? event.deltaY : event.deltaX || (event.shiftKey ? event.deltaY : 0);
    if (!delta) return;
    event.preventDefault();
    if (event.timeStamp - lastMovement < 135) return;
    accumulated += event.deltaMode === 0 ? delta : delta * 18;
    if (Math.abs(accumulated) < 20) return;
    shift(Math.sign(accumulated));
    accumulated = 0;
    lastMovement = event.timeStamp;
  }, { passive: false });
}

function respondToDrag(element, axis, shift) {
  let pointer = null;
  let suppressClick = false;
  const position = (event) => axis === "y" ? event.clientY : event.clientX;

  element.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = { id: event.pointerId, start: position(event), previous: position(event) };
    suppressClick = false;
  });
  element.addEventListener("pointermove", (event) => {
    if (pointer?.id !== event.pointerId) return;
    const now = position(event);
    const movement = now - pointer.previous;
    if (Math.abs(movement) < 34) return;
    shift(-Math.sign(movement));
    pointer.previous = now;
    suppressClick = true;
    if (!element.hasPointerCapture(event.pointerId)) element.setPointerCapture(event.pointerId);
  });
  const stop = (event) => {
    if (pointer?.id !== event.pointerId) return;
    const movement = position(event) - pointer.start;
    if (event.type === "pointerup" && !suppressClick && Math.abs(movement) >= 24) {
      shift(-Math.sign(movement));
      suppressClick = true;
    }
    pointer = null;
  };
  window.addEventListener("pointerup", stop);
  element.addEventListener("pointercancel", stop);
  element.addEventListener("click", (event) => {
    if (!suppressClick || event.detail === 0) return;
    event.stopPropagation();
    event.preventDefault();
    suppressClick = false;
  }, true);
}

respondToWheel(holidayWheel, "y", (direction) => selectHoliday(state.holiday + direction));
respondToWheel(cardsTrack, "x", (direction) => selectTheme(state.theme + direction));
respondToDrag(holidayWheel, "y", (direction) => selectHoliday(state.holiday + direction));
respondToDrag(cardsTrack, "x", (direction) => selectTheme(state.theme + direction));

const fields = { name: nameField, message: textField, signature: find("signature"), deadline: find("deadline") };
let draft = null;
let pendingSave = Promise.resolve();
let saveTimer = 0;
let conflict = false;
let working = false;
let reviewedVersion = null;
let config = { payments: "disabled", testCards: true };

const draftId = location.pathname.match(/^\/create\/([^/]+)\/?$/)?.[1];
const editingId = draftId || query.get("edit");
const draftPath = id => "/api/drafts/" + encodeURIComponent(id);
const createPath = id => "/create/" + encodeURIComponent(id);
const price = () => offers[state.mode] + " ₽";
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
function route(url) { location.assign(url); }
function wizardUrl(path, { view, holiday, theme, edit, edition } = {}) {
  const params = new URLSearchParams({ mode: state.mode });
  for (const [key, value] of Object.entries({ view, holiday, theme, edit, edition })) {
    if (value) params.set(key, value);
  }
  return path + "?" + params;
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
  renderCard(find("editor-preview"), { ...draft, ...fieldValues() });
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
  state.mode = draft.mode;
  state.holiday = Math.max(0, holidays.findIndex(h => h.id === draft.holiday));
  state.theme = Math.max(0, themes.findIndex(t => t.id === draft.theme));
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
  if (push && body.dataset.step !== step) history.pushState(null, "", createPath(draft.id) + (step === "editor" ? "" : "?view=" + step));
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
  route(createPath(next.id));
}

async function createOrUpdateDraft() {
  const selection = {mode:state.mode, holiday:holidays[state.holiday].id, theme:themes[state.theme].id, templateVersion:themes[state.theme].version};
  if (editingId) {
    const current = await api(draftPath(editingId));
    const next = await api(draftPath(editingId), {method:"PATCH", data:{ holiday:selection.holiday, theme:selection.theme, templateVersion:selection.templateVersion, version:current.version }});
    route(createPath(next.id));
  } else {
    await createDraft(selection);
  }
}
async function chooseTheme() {
  if (!themes.length) return;
  const theme = themes[state.theme];
  if (state.examples) route("/catalog/" + theme.id + (theme.holiday ? "?holiday=" + theme.holiday : ""));
  else route(wizardUrl("/catalog", {view:"sample", holiday:holidays[state.holiday].id, theme:theme.id, edition:theme.version, edit:editingId}));
}
async function selectOccasion() {
  const selected = holidays[state.holiday].id;
  if (!availableHolidays.has(selected)) return;
  const pinned = themes[state.theme];
  if (state.pinnedTheme && (!pinned?.holiday || pinned.holiday === selected)) await chooseTheme();
  else route(wizardUrl("/catalog", { holiday:selected, theme:query.get("theme"), edition:query.get("edition"), edit:editingId }));
}
function startArrival(destination) {
  if (finishArrival) return;
  const film = find("arrival-film");
  const video = find("arrival-video");
  const trigger = document.activeElement;

  showScreen(destination, { animate:false, focus:false });
  shell.inert = true;
  film.hidden = false;
  film.querySelector("button").focus({ preventScroll:true });
  finishArrival = playLetterFilm(film, video, video.dataset.src, () => {
    if (video.ended && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const veil = document.createElement("div");
      veil.style.cssText = "position:fixed;inset:0;background:white;z-index:9;pointer-events:none";
      document.body.append(veil);
      veil.animate([{ opacity: 1 }, { opacity: 0 }], 540).onfinish = () => veil.remove();
      if (destination === "recipient") {
        const elements = shell.querySelectorAll(".recipient-copy > *, .hero-gallery");
        elements.forEach((element, index) => element.animate([
          { translate: "0 18px", opacity: 0 },
          { translate: "0 -3px", opacity: 1, offset: 0.74 },
          { translate: "0 0", opacity: 1 }
        ], { duration: 640, delay: index * 45, easing: "ease-out", fill: "backwards" }));
      }
    }
    film.hidden = true;
    shell.inert = false;
    finishArrival = null;
    const title = document.querySelector('[data-screen="' + destination + '"] h1');
    (trigger?.classList.contains("replay") ? trigger : title)?.focus({preventScroll:true});
  });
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
function goBack() {
  const step = body.dataset.step;
  if (step === "editor") {
    return save().then(() => route(wizardUrl("/catalog", {holiday:draft.holiday, theme:draft.theme, edition:draft.templateVersion ?? 1, edit:draft.id})));
  }
  if (step === "cards" && !state.examples) return route(wizardUrl("/", {view:"holiday", holiday:holidays[state.holiday].id, theme:query.get("theme"), edition:query.get("edition"), edit:editingId}));
  return route("/");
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
  const choices = writingQuestions[state.mode].filter(question => question !== prompt.textContent);
  prompt.hidden = false;
  prompt.textContent = choices[Math.floor(Math.random() * choices.length)];
}

const actions = {
  back: goBack,
  "holiday-next": selectOccasion,
  "theme-next": chooseTheme,
  editor: () => showEditorStep("editor", true),
  preview: () => showEditorStep("preview", true),
  payment: () => showEditorStep("payment", true),
  replay: () => startArrival(body.dataset.step),
  "skip-arrival": () => finishArrival?.(),
  dismiss: () => { find("feedback").hidden = true; },
  suggestion: showWritingQuestion,
  invite: copyInvitation,
  "refresh-wishes": refreshDraft,
  "remove-photo": () => updatePhoto(null),
  retry: async () => {
    if (!conflict) return save();
    const latest = await api(draftPath(draft.id));
    if (latest.orderUrl) return route(latest.orderUrl);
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
  if (working) return;
  working = true;
  if (button) button.setAttribute("aria-busy", "true");
  try { await task(); }
  catch (error) { announce(error.message); }
  finally { working = false; if (button) button.removeAttribute("aria-busy"); }
}
document.addEventListener("click", event => {
  const trigger = event.target.closest("button, [data-holiday-index]");
  if (!trigger) return;
  const {action, mode, holidayShift, holidayIndex, themeShift, themeIndex} = trigger.dataset;
  if (action && actions[action]) run(actions[action], trigger);
  else if (mode) {
    state.mode = mode;
    route(wizardUrl("/", {view:"holiday", theme:query.get("theme"), edition:query.get("edition")}));
  } else if (holidayShift) selectHoliday(state.holiday + Number(holidayShift));
  else if (holidayIndex !== undefined) {
    if (!availableHolidays.has(holidays[Number(holidayIndex)].id)) return;
    selectHoliday(Number(holidayIndex)); holidayWheel.focus({preventScroll:true});
  } else if (themeShift) selectTheme(state.theme + Number(themeShift));
  else if (themeIndex !== undefined) {
    if (Number(themeIndex) === state.theme) run(chooseTheme, trigger);
    else { selectTheme(Number(themeIndex)); themeCards[state.theme].focus({preventScroll:true}); }
  }
});
holidayWheel.addEventListener("keydown", event => {
  const handlers = { ArrowUp:()=>selectHoliday(state.holiday-1), ArrowDown:()=>selectHoliday(state.holiday+1), Home:()=>selectHoliday(0), End:()=>selectHoliday(holidays.length-1), Enter:()=>run(selectOccasion), " ":()=>run(selectOccasion) };
  if (handlers[event.key]) { event.preventDefault(); handlers[event.key](); }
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
      route(result.url || result.orderUrl);
    } catch (error) {
      if (error.status === 409) {
        draft = await api(draftPath(draft.id));
        if (draft.orderUrl) return route(draft.orderUrl);
        fillEditor();
        showEditorStep("preview", true);
      }
      throw error;
    }
  }, event.submitter);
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
  for (const node of document.querySelectorAll("[data-offer]")) node.textContent = offers[node.dataset.offer] + " ₽";
  const path = location.pathname.replace(/\/$/, "") || "/";
  const selectedTheme = themes.findIndex(theme => theme.id === query.get("theme"));
  state.theme = Math.max(0, selectedTheme);
  state.mode = query.get("mode") === "team" ? "team" : "personal";
  selectHoliday(Math.max(0, holidays.findIndex(item => item.id === query.get("holiday"))));
  selectTheme(state.theme);
  const configReady = api("/api/config").then(value => { config = value; }).catch(() => {});
  if (draftId) {
    body.classList.add("is-loading");
    [draft] = await Promise.all([api(draftPath(draftId)), configReady]);
    if (draft.orderUrl) return route(draft.orderUrl);
    fillEditor();
    const step = query.get("view");
    showEditorStep(["payment","preview"].includes(step) ? step : "editor");
  } else if (path === "/catalog" && query.get("view") !== "sample") {
    openCards(!query.has("mode"));
    document.title = "Каталог открыток — Открытка art";
  } else if (path.startsWith("/catalog/") || path === "/catalog") {
    const theme = themes.find(item => item.id === (path === "/catalog" ? query.get("theme") : exampleId));
    if (!theme) throw new Error("Такого примера пока нет в каталоге.");
    const holiday = holidays.find(item => item.id === (theme.holiday || catalogHoliday)) || holidays[0];
    const title = styleName(theme, holiday.id);
    find("demo-title").textContent = title;
    find("demo-start").href = "/?theme=" + encodeURIComponent(theme.id) + "&edition=" + theme.version + (theme.holiday ? "&view=holiday&holiday=" + theme.holiday : "");
    if (query.has("mode")) {
      state.theme = themes.indexOf(theme);
      find("demo-start").hidden = true;
      find("demo-personalize").hidden = false;
      find("demo-personalize").onclick = () => run(createOrUpdateDraft, find("demo-personalize"));
      find("demo-back").href = wizardUrl("/catalog", {holiday:holiday.id, theme:theme.id, edition:theme.version, edit:editingId});
    }
    renderCard(find("demo-card"), {mode:state.mode,theme:theme.id,templateVersion:theme.version,holiday:holiday.id,name:"Алёна",message:holiday[state.mode][0],signature:state.mode === "team" ? "Коллеги" : "С любовью, Маша",wishes:[]}, {open:false});
    document.title = title + " — пример открытки · Открытка art";
    showScreen("demo");
  } else if (path === "/") {
    state.pinnedTheme = selectedTheme >= 0 && !editingId;
    if (query.get("view") === "holiday" || query.has("mode")) {
      showScreen("holiday");
    } else {
      initializeHome(listedThemes, createDraft, availableHolidays);
      const previous = recall("otdushi:last-draft");
      if (previous) { find("resume-draft").href = createPath(previous); find("resume-draft").hidden = false; }
      showScreen("recipient", { focus:false });
      let first = true;
      try { first = !sessionStorage.getItem("otdushi:arrival"); sessionStorage.setItem("otdushi:arrival","1"); } catch { /* The film is always skippable. */ }
      if (first && !location.search && !reducedMotion.matches) startArrival("recipient");
    }
  } else throw new Error("Проверь адрес страницы.");
  find("catalog-summary").hidden = true;
  body.classList.remove("is-loading");
}
boot().catch(error => {
  body.classList.remove("is-loading");
  if (error.status === 404 && draftId === recall("otdushi:last-draft")) remember("otdushi:last-draft",null);
  find("route-error").textContent = error.message;
  showScreen("error");
});
