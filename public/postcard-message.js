function appendText(parent, tag, className, value) {
  if (!value) return;
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  parent.append(node);
}

export function fillPostcardMessage(target, card) {
  const content = document.createDocumentFragment();
  appendText(content, 'h2', 'postcard-name', card.name);
  if (card.photoUrl) {
    const photo = document.createElement('img');
    photo.className = 'postcard-photo';
    photo.src = card.photoUrl;
    photo.alt = 'Фотография к поздравлению';
    photo.decoding = 'async';
    content.append(photo);
  }

  function appendWish(wish) {
    if (!wish?.message && !wish?.signature) return;
    const block = document.createElement('div');
    block.className = 'postcard-wish';
    appendText(block, 'p', 'postcard-words', wish.message);
    appendText(block, 'p', 'postcard-sign', wish.signature);
    content.append(block);
  }

  appendWish(card);
  for (const wish of card.wishes || []) appendWish(wish);
  target.append(content);
}
