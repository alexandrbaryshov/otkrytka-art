// First-party, bounded observations. No field values, URL strings, referrers,
// names, IP addresses or fingerprints are assembled into event payloads.
const [route, id] = location.pathname.split('/').filter(Boolean);
const flow = { gift: 'recipient', join: 'participant', thanks: 'reply', create: 'owner', orders: 'owner' };
const surface = !route || route === 'catalog' ? 'store' : flow[route];
const sent = new Set();
const optedOut = navigator.doNotTrack === '1' || navigator.globalPrivacyControl;

function record(path) {
  if (optedOut || document.hidden || sent.has(path)) return;
  sent.add(path);
  fetch('/api/metrics/' + path, {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: '{}', keepalive: true, referrerPolicy: 'no-referrer',
  }).then(response => { if (!response.ok) sent.delete(path); }).catch(() => sent.delete(path));
}

function act(kind) {
  if (/^[\w-]{32}$/.test(id || '')) record('action/' + kind + '/' + encodeURIComponent(id));
}
function observeContent(kind, selector) {
  if (!('IntersectionObserver' in window)) return;
  let observed;
  const visible = new IntersectionObserver(entries => {
    if (document.hidden || !entries.some(entry => entry.isIntersecting)) return;
    act(kind);
    visible.disconnect();
    changes.disconnect();
  });
  const check = () => {
    const current = document.querySelector(selector);
    if (current === observed) return;
    if (observed) visible.unobserve(observed);
    observed = current;
    if (current) visible.observe(current);
  };
  const changes = new MutationObserver(check);
  changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-step', 'hidden'] });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && observed) { visible.unobserve(observed); visible.observe(observed); }
  });
  check();
}

if (surface && !optedOut) {
  const visit = () => record('visit/' + surface);
  visit();
  document.addEventListener('visibilitychange', visit);
  if (route === 'create') {
    observeContent('preview', 'body[data-step="preview"] #finished-card :is(.postcard, .handmade-birthday)');
    document.addEventListener('click', event => {
      if (event.target instanceof Element && event.target.closest('[data-action="invite"]')) act('invite-action');
    });
  }
  if (route === 'gift') observeContent('words-shown', '.service-stack--gift .postcard-words');
  if (route === 'thanks') observeContent('thanks-shown', '#service .thanks-note');
  if (route === 'orders') observeContent('answers-shown', '.service-quotes .thanks-note');
}
