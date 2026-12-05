const preview = document.querySelector('#cover-preview');
const title = document.querySelector('#cover-title');
const artwork = preview.querySelector('img');

for (const card of document.querySelectorAll('.fan-card')) {
  card.addEventListener('click', () => {
    const cover = card.querySelector('img');
    title.textContent = cover.alt;
    artwork.src = cover.src;
    preview.showModal();
  });
}
