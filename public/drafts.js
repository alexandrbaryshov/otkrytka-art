const draftPath = id => "/api/drafts/" + encodeURIComponent(id);
const createPath = id => "/create/" + encodeURIComponent(id);
function remember(key, value) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* Browser storage is optional. */ }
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
async function createDraft(selection, route, currentView) {
  const next = await api("/api/drafts", { method:"POST", data:selection });
  if (!currentView()) return;
  remember("otdushi:last-draft", next.id);
  history.replaceState({...history.state, createdDraft:next.id}, "");
  route(createPath(next.id));
}

export async function personalize(selection, route, currentView = () => true) {
  const editingId = new URLSearchParams(location.search).get("edit");
  const id = editingId || history.state?.createdDraft;
  if (!id) return createDraft(selection, route, currentView);
  const path = draftPath(id);
  const current = await api(path);
  if (!currentView()) return;
  if (current.orderUrl) return editingId ? location.replace(current.orderUrl) : createDraft(selection, route, currentView);
  const {holiday, theme, templateVersion} = selection;
  if (current.holiday !== holiday || current.theme !== theme || current.templateVersion !== templateVersion) {
    await api(path, {method:"PATCH", data:{holiday, theme, templateVersion, version:current.version}});
  }
  if (currentView()) route(createPath(current.id));
}

export { api, draftPath, createPath, remember };
