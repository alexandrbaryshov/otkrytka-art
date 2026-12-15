import { createOrbit } from './orbit.js';
import { position } from './picker-layout.js';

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
    if (pointer?.id !== event.pointerId || (axis === "x" && suppressClick)) return;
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


function watchCover(image) {
  const card = image.closest('.carousel-card');
  let retries = 0;
  function loaded() {
    if (image.src.startsWith('data:')) return;
    image.style.visibility = '';
    card.style.setProperty('--cover-background', `url("${image.src}")`);
  }
  function retry() {
    image.style.visibility = 'hidden';
    if (!navigator.onLine || retries >= 2) return;
    const url = new URL(image.dataset.src, location.origin);
    url.searchParams.set('retry', String(++retries));
    setTimeout(() => { image.src = url; }, retries * 650);
  }
  image.addEventListener('load', loaded);
  image.addEventListener('error', retry);
  window.addEventListener('online', () => {
    if (image.complete && !image.naturalWidth) {
      retries = 0;
      retry();
    }
  });
  if (image.complete) {
    if (image.naturalWidth) loaded();
    else retry();
  }
}

function picker(track, vertical) {
  const items = [...track.children];
  const axis = vertical ? 'holiday' : 'theme';
  const prev = document.querySelector(`[data-${axis}-shift="-1"]`);
  const next = document.querySelector(`[data-${axis}-shift="1"]`);
  const action = document.querySelector(`[data-action="${axis}-next"]`);
  const back = document.querySelector('.back');
  const edit = new URLSearchParams(location.search).get('edit');
  const nav = window.navigation;
  const prior = nav?.entries()[nav.currentEntry.index-1]?.url;
  const previous = prior && new URL(prior);
  const fromEditor = edit && previous?.pathname==='/create/'+edit;
  const fromWheel = !vertical && previous?.pathname==='/' && previous.searchParams.get('view')==='holiday'
    && previous.searchParams.get('holiday')===new URLSearchParams(location.search).get('holiday');
  if(fromEditor || fromWheel) back.addEventListener('click',event=>{
    if(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.back();
  });
  const caption = document.getElementById('theme-caption');
  let current = items.findIndex(item => item.matches('.is-current,[aria-selected=true]'));
  const wrap = index => (index + items.length) % items.length;
  function urlAt(index) {
    const url = new URL(location.href);
    url.searchParams.set(vertical ? 'holiday' : 'selected', items[wrap(index)].dataset.id);
    return url;
  }
  function select(index, remember = true) {
    current = wrap(index);
    const item = items[current];
    items.forEach((el,i) => {
      const pos = position(i,current,items.length,vertical);
      const previous = Number(el.style.getPropertyValue('--offset'));
      el.classList.toggle('is-wrapping', Math.abs(previous - pos.offset) > 2);
      for (const [key,value] of Object.entries(pos)) el.style.setProperty('--'+key,value);
      if (vertical) {
        el.setAttribute('aria-selected', String(i === current));
        el.dataset.offscreen = String(!pos.fade);
        if (pos.fade) el.removeAttribute('aria-hidden');
        else el.setAttribute('aria-hidden','true');
      } else {
        el.classList.toggle('is-current', i === current);
        el.setAttribute('aria-pressed',String(i === current));
        el.tabIndex = i === current ? 0 : -1;
        const image = el.querySelector('img');
        if (!image) return;
        image.fetchPriority = i === current ? 'high' : 'low';
        if (image.src.startsWith('data:') && Math.abs(pos.offset) <= (innerWidth >= 1000 ? 2 : 1)) {
          el.style.setProperty('--cover-background', `url("${image.src}")`);
          image.src = image.dataset.src;
        }
      }
    });
    if (vertical) track.setAttribute('aria-activedescendant',item.id);
    else {
      caption.textContent = item.getAttribute('aria-label');
      back.href = item.dataset.back;
    }
    if (item.dataset.open) {
      action.href = item.dataset.open;
      action.removeAttribute('aria-disabled');
      action.removeAttribute('role');
    } else {
      action.removeAttribute('href');
      action.setAttribute('role','button');
      action.setAttribute('aria-disabled','true');
    }
    if (prev) prev.href = urlAt(current-1);
    if (next) next.href = urlAt(current+1);
    if (remember) history.replaceState(history.state, '', urlAt(current));
    // The server sends no referrer. Remember which example this entry actually opens.
    if (!vertical) window.navigation?.updateCurrentEntry({state:{example:action.href}});
  }

  const shift = delta => select(current + delta);
  track.querySelectorAll('img').forEach(watchCover);
  respondToWheel(track, vertical ? 'y' : 'x', shift);
  respondToDrag(track, vertical ? 'y' : 'x', shift);
  for (const control of [prev,next]) control?.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    shift(control === next ? 1 : -1);
  });
  track.addEventListener('click', event => {
    const item = event.target.closest('[data-id]');
    if (!item?.dataset.open) return;
    const index = items.indexOf(item);
    if (!vertical && index === current) return action.click();
    select(index);
    (vertical ? track : item).focus({preventScroll:true});
  });
  track.addEventListener('keydown', event => {
    if (event.key === (vertical ? 'ArrowUp' : 'ArrowLeft')) shift(-1);
    else if (event.key === (vertical ? 'ArrowDown' : 'ArrowRight')) shift(1);
    else if (event.key === 'Home') select(0);
    else if (event.key === 'End') select(items.length-1);
    else if (event.key === 'Enter' || event.key === ' ') action.click();
    else return;
    event.preventDefault();
    if (!vertical && event.target !== track) items[current].focus({preventScroll:true});
  });
  select(current,false);
  if (!vertical) {
    let dialog;
    let draftId=history.state?.createdDraft;
    function closePreview() {
      if (!dialog) return;
      dialog.close();
      dialog.remove();
      dialog = null;
      action.focus({preventScroll:true});
    }
    async function syncPreview(media) {
      if (!history.state?.preview) {
        if (draftId && !history.state?.createdDraft) history.replaceState({...history.state,createdDraft:draftId},'');
        return closePreview();
      }
      draftId=history.state.createdDraft;
      if (dialog) return;
      const item = items[current];
      const view = dialog = document.createElement('dialog');
      view.id = 'catalog-preview';
      view.dataset.screen = 'demo';
      view.setAttribute('aria-labelledby','demo-title');
      view.innerHTML = `
        <h1 id="demo-title"></h1>
        <button type="button" class="preview-back" aria-label="Назад">← Назад</button>
        <div id="demo-card" class="expanded"></div>`;
      view.querySelector('h1').textContent = item.getAttribute('aria-label');
      const poster = item.querySelector('img')?.cloneNode();
      if (poster) {
        poster.className = 'demo-poster';
        view.querySelector('#demo-card').append(poster, createOrbit(view, true));
      }
      view.querySelector('button').onclick = () => history.back();
      view.oncancel = event => {
        event.preventDefault();
        history.back();
      };
      document.body.append(view);
      view.showModal();
      try {
        const viewer = await import('./catalog-preview.js');
        if (view.open) await viewer.show(view, item, action, media);
      } catch {
        if (view.open) location.replace(action.href);
      }
    }
    action.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      event.preventDefault();
      if (history.state?.preview) return;
      history.pushState({preview:true,createdDraft:history.state?.createdDraft}, '');
      // Start the audible element in the tap handler, before loading the player on iOS.
      const {music, video} = items[current].dataset;
      let media;
      if ((music || video) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        media = document.createElement(music ? 'audio' : 'video');
        media.playsInline = true;
        media.src = music || video;
        media.play().catch(() => {});
        media.pause();
        if (music && video) {
          const film = media.filmVideo = document.createElement('video');
          film.playsInline = true;
          film.src = video;
          film.play().catch(() => {});
          film.pause();
        }
      }
      syncPreview(media);
    });
    window.addEventListener('popstate', () => syncPreview());
    window.addEventListener('pageshow', event => { if (event.persisted) syncPreview(); });
    window.addEventListener('pagehide', closePreview);
    if (history.state?.preview) syncPreview();
  }
}

const track = document.querySelector('#cards-track, #holiday-wheel');
if (track) picker(track,track.id === 'holiday-wheel');
