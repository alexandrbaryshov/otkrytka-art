import { checkMobileLoading } from './mobile-loading.mjs';
import { openColdGift, checkGiftPlayback } from './gift-loading.mjs';
import { checkMobileJourney } from './journey-check.mjs';
import { checkDelivery } from './delivery-check.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';

const base = new URL(process.env.OTDUSHI_TEST_URL || 'http://127.0.0.1:3000');
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(base.hostname), 'Use a local test server');
const config = await (await fetch(new URL('/api/config', base))).json();
assert.ok(['disabled', 'test'].includes(config.payments), 'Use an isolated instance with sales disabled');
const captureDir = process.env.OTDUSHI_SCREENSHOTS;
if (captureDir) await mkdir(captureDir, {recursive: true});
const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || undefined, headless: true});

async function inspect(page, screen) {
  const metrics = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth,
  }));
  assert.ok(metrics.document <= metrics.viewport + 1, screen + ' exceeds the viewport');
  await page.evaluate(() => document.fonts.ready);
  if (captureDir) {
    await page.screenshot({path: join(captureDir, page.viewportSize().width + '-' + screen + '.png'), animations: 'disabled'});
  }
}

async function copiedUrl(page, button, route) {
  await button.click();
  const getText = () => page.evaluate(() => navigator.clipboard.readText());
  await expect.poll(getText).toContain('/' + route + '/');
  const text = await getText();
  const url = new URL(text.slice(text.lastIndexOf('http')).trim());
  assert.equal(url.origin, base.origin);
  assert.ok(url.pathname.startsWith('/' + route + '/'));
  return url.href;
}

async function contribute(page, link, message, name) {
  await page.goto(link);
  await page.getByLabel('Ваше пожелание').fill(message);
  await page.getByLabel('Как вас подписать?').fill(name);
  await page.getByRole('button', {name: 'Добавить пожелание'}).click();
  await expect(page.getByRole('heading', {name: 'Ваши слова в открытке'})).toBeVisible();
}

async function check(viewport, mode, design = mode === 'team' ? 'soviet' : 'anime', mbps) {
  const team = mode === 'team';
  const funny = design === 'funny';
  const gatsby = design === 'hero';
  const options = {
    viewport, isMobile: team, hasTouch: team, reducedMotion: team ? 'reduce' : 'no-preference',
    permissions: ['clipboard-read', 'clipboard-write'], locale: 'ru-RU', baseURL: base.origin,
  };
  const authorContext = await browser.newContext(options);
  const guestContext = await browser.newContext(mbps ? {...options, isMobile:true, hasTouch:true} : options);
  const author = await authorContext.newPage();
  const guest = await guestContext.newPage();
  const errors = [];
  for (const page of [author, guest]) {
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
  }

  try {
    await author.goto('/');
    await expect(author.locator('#arrival-film')).toBeHidden();
    await expect(author.locator('#arrival-video')).not.toHaveAttribute('src', /mp4/);
    await expect(author.locator('.replay')).toHaveCount(0);
    await expect(author.getByText('Каталог открыток по праздникам',{exact:true})).toHaveAttribute('href','/?view=holiday&mode=personal');
    const chooseMode = author.locator('.site-header [data-mode="personal"]');
    await expect(chooseMode).toBeVisible();
    await expect(author.locator('[data-mode="team"]:visible')).toHaveCount(0);
    await inspect(author, 'home');
    const caption = author.locator('#featured-caption');
    const selected = author.locator('#featured-cards button.current');
    await expect(author.locator('#featured-cards')).toHaveAttribute('data-ready','true');
    await selected.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await selected.press('ArrowLeft');
    await expect(caption).toContainText('В стиле Гэтсби');
    await author.keyboard.press('ArrowRight');
    await expect(caption).toContainText('В стиле бумажной аппликации');
    await selected.click();
    const example = author.getByRole('dialog', {name:'В стиле бумажной аппликации'});
    await expect(example).toBeVisible();
    await expect(example.getByRole('button', {name:'К поздравлению'})).toHaveCount(0);
    await expect(example.getByText('С любовью, Света')).toBeVisible({timeout:60000});
    await example.getByRole('button', {name:'Назад'}).click();
    await expect(example).toHaveCount(0);
    // Closing the dialog schedules history.back() after it disappears.
    await author.waitForFunction(() => history.state?.featured === undefined);
    if (team) await author.goto('/?mode=team&view=holiday');
    else await chooseMode.click();
    await author.locator('[data-action="holiday-next"]').click();
    const selection = author.locator('#theme-caption');
    await expect(selection).toBeVisible();
    await expect(selection).toHaveText(/\S/);
    const first = await selection.textContent();
    await author.locator('[data-theme-shift="1"]').click();
    await expect(selection).not.toHaveText(first);
    await author.locator('#cards-track').focus();
    await author.keyboard.press('ArrowLeft');
    await expect(selection).toHaveText(first);
    if (gatsby || funny) {
      await author.keyboard.press('ArrowLeft');
      await expect(selection).toHaveText('Бумажный торт');
      await expect(author.locator('.carousel-card.is-current .cover-image')).toHaveAttribute('src', '/assets/cards/birthday/paper-cake/cover.webp');
    }
    if (gatsby) {
      await author.keyboard.press('ArrowLeft');
      await author.keyboard.press('ArrowLeft');
      await expect(selection).toHaveText('В стиле Гэтсби');
      await expect(author.locator('.carousel-card.is-current .cover-image')).toHaveAttribute('src', '/assets/cards/birthday/gatsby/gatsby-birthday-ending.webp');
      await inspect(author, 'gatsby-carousel');
    } else if (funny) {
      await author.keyboard.press('ArrowLeft');
      await expect(selection).toHaveText('В стиле Universal');
      await expect(author.locator('.carousel-card.is-current .cover-image')).toHaveAttribute('src', '/assets/cards/birthday/orbit/cover.webp');
    } else if (!team) {
      await author.keyboard.press('ArrowRight');
      await expect(selection).toHaveText('В стиле аниме');
      await expect(author.locator('.carousel-card.is-current .cover-image')).toHaveAttribute('src', '/assets/cards/birthday/anime/anime-birthday-cover.webp');
    } else {
      await expect(author.locator('.carousel-card.is-current .cover-image')).toHaveAttribute('src', '/assets/cards/birthday/soviet/soviet-birthday-cover.webp');
    }
    await inspect(author, 'carousel');
    await author.locator('[data-action="theme-next"]').click();
    await expect(author.locator('#demo-card')).toContainText('Алёна');
    await author.locator('#demo-personalize').click({timeout:40000});
    await author.waitForURL('**/create/*');
    const suggestion = author.getByRole('button',{name:'Нужна идея?'});
    await suggestion.click();
    const question = author.locator('#writing-prompt');
    await expect(question).toBeVisible();
    const firstQuestion = await question.innerText();
    await suggestion.click();
    await expect(question).not.toHaveText(firstQuestion);
    await author.locator('#recipient-name').fill('Варя');
    await author.locator('#greeting-text').fill('Спасибо за наши воскресные прогулки!');
    await author.locator('#signature').fill('Катя');
    await expect(author.locator('#save-status')).toHaveText('Черновик сохранён');
    await author.reload();
    await expect(author.locator('#recipient-name')).toHaveValue('Варя');
    await expect(author.locator('#greeting-text')).toHaveValue('Спасибо за наши воскресные прогулки!');
    await inspect(author, 'editor');

    let invite;
    if (team) {
      invite = await copiedUrl(author, author.getByRole('button', {name: 'Скопировать приглашение'}), 'join');
      await contribute(guest, invite, 'Спасибо за утренний кофе!', 'Женя');
      await author.locator('[data-action="refresh-wishes"]').click();
      await expect(author.locator('#wish-list')).toContainText('Женя');
    }
    await author.locator('#card-form button[type="submit"]').click();
    await expect(author.locator('#finished-card')).toContainText('Варя');
    await expect(author.locator('#preview-checkout')).toBeInViewport({ratio:1});
    await inspect(author, 'preview');
    if (team || funny || gatsby) {
      const preview = author.locator('#finished-card ' + design + '-birthday');
      const greeting = preview.getByText('Спасибо за наши воскресные прогулки!', {exact: true});
      await expect(greeting).toBeHidden();
      if (team) await author.emulateMedia({reducedMotion: 'no-preference'});
      await preview.getByRole('button', {name: 'Открыть открытку'}).click();
      await expect(preview.locator('video')).toBeVisible();
      await expect(greeting).toBeHidden();
      await preview.getByRole('button', {name: 'К поздравлению'}).click();
      await expect(greeting).toBeVisible();
      if (team) await author.emulateMedia({reducedMotion: 'reduce'});
    }
    if (config.payments === 'disabled') {
      await expect(author.locator('#preview-checkout')).toBeDisabled();
      return;
    }
    await author.locator('#preview-checkout').click();
    await author.locator('#buyer-email').fill('qa@example.com');
    await author.locator('#pay-button').click();
    await author.waitForURL('**/test-bank/*');
    await inspect(author, 'test-bank');
    if (!team) {
      await author.getByRole('button', {name: 'Отменить'}).click();
      await author.getByRole('button', {name: 'Повторить оплату'}).click();
    }
    await author.getByRole('button', {name: 'Подтвердить тестовый заказ'}).click();
    await author.waitForURL('**/orders/*');
    if (team) {
      await expect(author.getByRole('heading', {name: 'Оплачено, сбор открыт'})).toBeVisible();
      await contribute(guest, invite, 'До новых путешествий!', 'Лёша');
      await author.getByRole('button', {name: 'Вручить открытку'}).click();
      await expect(author.getByText('До новых путешествий!', {exact: true})).toBeVisible();
      await expect(author.getByRole('button', {name: 'Вручить открытку'})).toBeVisible();
      await author.getByRole('button', {name: 'Вручить открытку'}).click();
      await guest.goto(invite);
      await expect(guest.getByRole('heading', {name: 'Сбор завершён'})).toBeVisible();
    }
    await expect(author.getByRole('heading', {name: team ? 'Ссылка готова' : 'Открытка готова'})).toBeVisible();
    await inspect(author, 'order');
    const nativeShare=await author.evaluate(()=>!!navigator.share);
    const sendOptions=[...(nativeShare?['Поделиться']:[]),'Скопировать ссылку'];
    const confirmation=author.locator('dialog[open]');
    if(!team) {
      await author.getByRole('button',{name:'Поделиться подарком'}).click();
      await confirmation.getByRole('button',{name:'Назад'}).click();
      await expect(author.getByText('Исправить текст')).toBeVisible();
      await author.getByRole('button',{name:'Поделиться подарком'}).click();
      await author.getByRole('button',{name:'Создать ссылку'}).click();
      await expect(author.getByRole('heading',{name:'Ссылка готова',level:1})).toBeVisible();
    }
    await expect(confirmation).toHaveCount(0);
    await expect(author.locator('.delivery-actions textarea')).toHaveCount(0);
    await expect(author.locator('.delivery-film')).toHaveCount(0);
    await expect(author.locator('.order-edit')).toHaveCount(0);
    await expect(author.getByRole('button',{name:'Отправить по почте'})).toHaveCount(0);
    await expect(author.locator('.service-controls > section > .service-actions button')).toHaveText(sendOptions);
    await expect(author.locator('.delivery-actions').getByRole('link',{name:'На главную',exact:true})).toHaveAttribute('href','/');
    await expect(author.getByRole('button',{name:'Создать похожую'})).toBeHidden();
    await author.locator('.order-extra summary').click();
    const gift = await copiedUrl(author, author.getByRole('button', {name: 'Скопировать сообщение'}), 'gift');
    const message='Привет, Варя! У меня для тебя сюрприз!\n'+gift;
    await expect.poll(async()=>(await author.evaluate(()=>navigator.clipboard.readText())).replaceAll('\r\n','\n')).toBe(message);
    await expect(author.locator('#notice')).toHaveText('Скопировано');
    await expect(author.locator('.feedback-actions button svg[aria-hidden=true] path')).toHaveCount(2);
    await author.getByRole('button',{name:'Скопировать ссылку',exact:true}).click();
    await expect.poll(()=>author.evaluate(()=>navigator.clipboard.readText())).toBe(message.split('\n').at(-1));
    await author.getByRole('button',{name:'Оставить отзыв'}).click();
    if (viewport.width < 600) {
      const field = await author.getByLabel('Ваш отзыв об открытке').boundingBox();
      const row = await author.locator('.feedback-actions').boundingBox();
      assert.ok(Math.abs(field.width-row.width)<2,'Review spans the mobile content width');
      await inspect(author,'review-form');
    }
    await author.getByLabel('Ваш отзыв об открытке').fill('Получателю понравилось!');
    await author.getByRole('button',{name:'Отправить отзыв'}).click();
    await expect(author.getByText('Спасибо за отзыв! Благодаря Вам мы становимся лучше')).toBeVisible();
    await author.getByRole('button',{name:'Предложить идею · скидка 15%'}).click();
    await author.getByLabel('Ваша идея открытки').fill('Весенние цветы');
    await author.getByRole('button',{name:'Отправить идею'}).click();
    await expect(author.getByText(/Спасибо за Вашу идею!.*15%/)).toBeVisible();
    if(!team && !mbps) {
      const clone=await author.context().newPage();
      await clone.goto(author.url());
      await clone.locator('.order-extra summary').click();
      await clone.getByRole('button',{name:'Создать похожую'}).click();
      await clone.waitForURL('**/create/*');
      await expect(clone.locator('#recipient-name')).toHaveValue('Варя');
      await expect(clone.locator('#greeting-text')).toHaveValue('Спасибо за наши воскресные прогулки!');
      const copy=await (await clone.request.get('/api/drafts/'+new URL(clone.url()).pathname.split('/').pop())).json();
      assert.equal(copy.orderUrl,null);
      await clone.close();
    }
    if (mbps) await openColdGift(guest, gift, mbps);
    else await guest.goto(gift);
    await expect(guest.getByText('Варя', {exact: true})).toHaveCount(0);
    if (team) await guest.emulateMedia({reducedMotion: 'no-preference'});
    const film = guest.locator(design + '-birthday');
    const animation = film.locator('video');
    const greeting = film.getByRole('region', {name: 'Поздравление'});
    const words = greeting.getByText('Спасибо за наши воскресные прогулки!', {exact: true});
    const opener = guest.getByRole('button', {name: 'Открыть открытку'});
    const next = guest.getByRole('button', {name: 'Далее', exact:true});
    if (mbps) await opener.tap();
    else await opener.click();
    await expect(animation).toBeVisible();
    await expect.poll(() => animation.evaluate(video => video.currentTime)).toBeGreaterThan(.5);
    await expect(words).toBeHidden();
    await expect(next).toBeHidden();
    if (funny) {
      await expect.poll(() => film.evaluate(card => card.audio.currentTime)).toBeGreaterThan(.2);
    }
    if (gatsby) {
      await expect.poll(() => film.evaluate(card => card.audio.currentTime)).toBeGreaterThan(.2);
      await expect.poll(() => animation.evaluate(video => video.currentTime), {timeout: 13000}).toBeGreaterThan(10);
      await expect(words).toBeHidden();
      const confetti = film.locator('.gatsby-confetti');
      await expect(confetti).toBeVisible();
      const sample = () => confetti.evaluate(canvas => {
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        return pixels.some(value => value > 0) ? canvas.toDataURL() : null;
      });
      const falling = await sample();
      assert.ok(falling);
      await guest.waitForFunction(() => document.querySelector('hero-birthday video').currentTime >= 14);
      const last = await sample();
      assert.ok(last && last !== falling, 'Confetti keeps moving in the final second');
    }
    await expect(words).toBeVisible({timeout: 20000});
    await expect(greeting.getByText('Катя', {exact: true})).toBeVisible();
    assert.ok(await animation.evaluate(video => video.ended), 'Greeting appears after the video ends');
    await expect(animation).toBeHidden();
    const audio = await film.evaluate(card => ({playing: !card.audio.paused, duration: card.audio.duration}));
    if (funny) {
      assert.ok(audio.playing && Math.abs(audio.duration - 15) < .1, 'Music continues over the greeting');
      await expect(film.getByAltText('Земля, салют и золотая надпись «С днём рождения!»')).toBeVisible();
      await inspect(guest, 'funny-gift');
      if (mbps) await checkGiftPlayback(film, mbps);
    } else if (gatsby) {
      await expect(film.locator('.gatsby-confetti')).toHaveCount(0);
      assert.ok(!audio.playing && Math.abs(audio.duration - 15) < .05, 'The Gatsby song plays for the 15-second show');
      await expect(film.getByAltText('Тост Гэтсби и золотая надпись «С днем рождения!»')).toBeVisible();
      await inspect(guest, 'gatsby-gift');
      await guest.setViewportSize({width: 1440, height: 900});
      await inspect(guest, 'gatsby-gift');
      await guest.setViewportSize(viewport);
    } else {
      assert.ok(audio.playing && Math.abs(audio.duration - 20) < .15, 'Music continues after the video');
    }
    if (design === 'anime') {
      await expect(guest.getByAltText('с днем рождения', {exact: true})).toBeVisible();
      await inspect(guest, 'anime-gift');
      await guest.setViewportSize({width: 390, height: 844});
      await inspect(guest, 'anime-gift');
      await guest.setViewportSize(viewport);
    } else if (team) {
      await expect(film.getByAltText('Полевые цветы заполняют открытку')).toBeVisible();
      await inspect(guest, 'soviet-gift');
      await guest.emulateMedia({reducedMotion: 'reduce'});
    }
    await expect(next).toBeInViewport({ratio:1});
    await expect(guest.getByRole('region', {name:'После просмотра'})).toBeHidden();
    await guest.reload();
    await guest.emulateMedia({reducedMotion:'reduce'});
    await expect(guest.getByRole('button')).toHaveCount(1);
    await guest.getByRole('button', {name: 'Открыть открытку'}).click();
    await expect(guest.getByRole('heading', {name: 'Варя'})).toBeVisible();
    if (team) {
      const stage = guest.locator('soviet-birthday .birthday-film-stage');
      await expect(stage.getByAltText('Полевые цветы заполняют открытку')).toBeVisible();
      const greeting = stage.getByRole('region', {name: 'Поздравление'});
      await expect(greeting.getByText('До новых путешествий!', {exact: true})).toBeVisible();
      const [art, overlay] = await Promise.all([stage.boundingBox(), greeting.boundingBox()]);
      assert.ok(overlay.y >= art.y && overlay.y + overlay.height <= art.y + art.height,
        'The Soviet birthday greeting fits over the final frame');
    }
    await inspect(guest, 'gift');
    await expect(guest.getByRole('link', {name: /PDF/})).toHaveCount(0);
    const replyButton = guest.getByRole('button', {name: 'Сказать спасибо'});
    await expect(replyButton).toBeHidden();
    await next.click();
    await expect(replyButton).toBeVisible();
    await expect(guest.getByRole('button')).toHaveCount(4);
    await expect(guest.getByRole('heading', {name:'Варя'})).toBeVisible();
    await expect(guest.getByRole('button',{name:/Ещё раз/})).toBeInViewport({ratio:1});
    await expect(guest.getByRole('button',{name:/Создать свою открытку.*−15%/})).toBeInViewport({ratio:1});
    await expect(guest.getByRole('link',{name:'На главную'})).toHaveAttribute('href','/');
    await guest.mouse.click(15,100);
    await expect(replyButton).toBeVisible();
    await guest.keyboard.press('Escape');
    await expect(replyButton).toBeHidden();
    await expect(next).toBeFocused();
    await next.press('Enter');
    await replyButton.click();
    await guest.getByLabel('Добавить свои слова').fill('Я улыбаюсь весь день!');
    await guest.goBack();
    await replyButton.click();
    await expect(guest.getByLabel('Добавить свои слова')).toHaveValue('Я улыбаюсь весь день!');
    const sendThanks = guest.getByRole('button', {name: 'Отправить спасибо'});
    const sendBox = await sendThanks.boundingBox();
    const formBox = await guest.locator('.gift-response form').boundingBox();
    assert.ok(Math.abs(sendBox.x + sendBox.width/2 - formBox.x - formBox.width/2) < 1, 'Thank-you button centered');
    await sendThanks.click();
    await expect(guest.getByRole('heading', {name: 'Спасибо отправлено'})).toBeVisible();
    const nextCard=guest.getByRole('link',{name:/Создать свою открытку.*−15%/});
    await expect(nextCard).toHaveAttribute('href','/?mode=personal&view=holiday');
    if (!team && viewport.width > 768) {
      await nextCard.click();
      await guest.locator('#holiday-new-year').click();
      await guest.locator('[data-action="holiday-next"]').click();
      await guest.locator('#theme-next').click();
      await guest.locator('#demo-personalize').click();
      await guest.locator('#recipient-name').fill('Катя');
      await guest.locator('#greeting-text').fill('Пусть сбудется мечта!');
      await guest.locator('#signature').fill('Варя');
      await guest.locator('#card-form [type="submit"]').click();
      await guest.locator('#preview-checkout').click();
      await expect(guest.locator('#idea-promo')).toHaveValue('Спасибо');
      await expect(guest.locator('#payment-price')).toHaveText('84,15 ₽');
      await guest.locator('#buyer-email').fill('newbuyer@example.com');
      await guest.locator('#pay-button').click();
      await guest.waitForURL('**/test-bank/*');
      await expect(guest.locator('#summary')).toContainText('84.15');
    }
    await author.reload();
    await expect(author.getByText('Я улыбаюсь весь день!', {exact: true})).toBeVisible();
    await author.getByRole('link', {name: 'Открыть благодарность'}).click();
    await expect(author.getByRole('heading', {name: 'Вам ответили'})).toBeVisible();
    await expect(author.getByRole('link',{name:'Создать свою открытку'})).toHaveAttribute('href','/');
    await expect(author.getByText('Промокод «Спасибо»')).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log(viewport.width + ' × ' + viewport.height + ': ' + design + ' published, reply delivered');
  } finally {
    await authorContext.close();
    await guestContext.close();
  }
}

async function checkFeaturedDrafts() {
  const context = await browser.newContext({baseURL:base.origin, viewport:{width:390,height:844}});
  try {
    const page = await context.newPage();
    await page.addInitScript(() => sessionStorage.setItem('otdushi:arrival','1'));
    const samples = [['handmade','new-year'], ['anime','birthday'], ['hero','new-year'], ['ded-moroz','new-year'], ['hero','birthday'], ['funny','new-year']];
    for (const holiday of ['labour-day','victory-day']) {
      await page.goto('/catalog?mode=personal&holiday='+holiday);
      await expect(page.locator('#holiday-'+holiday)).toContainText('скоро');
      await expect(page.locator('[data-action="holiday-next"]')).toBeDisabled();
      const response = await page.request.post('/api/drafts',{data:{mode:'personal',theme:'soviet',holiday}});
      assert.equal(response.status(),409);
    }
    await page.goto('/catalog?mode=personal&holiday=christmas');
    await expect(page.locator('#cards-track button')).toHaveCount(5);
    await expect(page.locator('#cards-track button').nth(0)).toHaveAttribute('aria-label','В советском стиле');
    await expect(page.locator('#cards-track button').nth(1)).toHaveAttribute('aria-label','Рождественская сказка');
    await expect(page.locator('#cards-track button').nth(2)).toHaveAttribute('aria-label','Стеклянный ангел');
    await expect(page.locator('#cards-track button').nth(3)).toHaveAttribute('aria-label','В бумажном стиле');
    await expect(page.locator('#cards-track button').nth(4)).toHaveAttribute('aria-label','Масляные краски');
    const placeholder = await page.request.post('/api/drafts',{data:{mode:'personal',theme:'soviet',holiday:'christmas'}});
    assert.equal(placeholder.status(),409);
    await page.goto('/catalog?mode=personal&view=sample&theme=christmas-paper&holiday=christmas');
    await page.locator('#demo-personalize').click();
    await page.waitForURL('**/create/*');
    const greeting = 'Светлого Рождества и тепла вашему дому!';
    await page.locator('#recipient-name').fill('Варя');
    await page.locator('#greeting-text').fill(greeting);
    await page.locator('#signature').fill('Катя');
    await page.getByRole('button', {name:'Посмотреть открытку', exact:true}).click();
    const christmas = page.locator('#finished-card owl-new-year');
    const message = christmas.getByText(greeting, {exact:true});
    await expect(message).toBeHidden();
    await christmas.getByRole('button', {name:'Открыть открытку'}).click();
    await expect.poll(() => christmas.evaluate(card => card.audio.currentTime)).toBeGreaterThan(0);
    await expect(message).toBeHidden();
    await expect.poll(() => christmas.evaluate(card => card.audio.currentTime), {timeout:15000}).toBeGreaterThan(10);
    await expect(message).toBeHidden();
    await expect(message).toBeVisible({timeout:15000});
    const media = await christmas.evaluate(card => {
      const video = card.querySelector('video');
      return [card.audio === video, video.videoWidth, video.videoHeight,
        video.duration, video.currentTime, video.ended];
    });
    assert.deepEqual(media.slice(0,3), [true, 720, 1280]);
    assert.ok(Math.abs(media[3] - 15) < .05);
    assert.ok(media[4] >= 12 && media[4] < 15);
    assert.equal(media[5], false);
    await page.goto('/catalog?mode=personal&view=sample&theme=christmas-oil-paint&holiday=christmas');
    await page.locator('#demo-personalize').click();
    await page.waitForURL('**/create/*');
    await page.locator('#recipient-name').fill('Варя');
    await page.locator('#greeting-text').fill(greeting);
    await page.locator('#signature').fill('Катя');
    await page.getByRole('button', {name:'Посмотреть открытку', exact:true}).click();
    const oil = page.locator('#finished-card owl-new-year');
    const oilGreeting = oil.getByText(greeting, {exact:true});
    const timing = oil.evaluate(card => new Promise(resolve => {
      const video = card.querySelector('video');
      video.addEventListener('ended', () => {
        const endedAt = performance.now();
        const observer = new MutationObserver(() => {
          if (card.message.hidden) return;
          observer.disconnect();
          resolve({delay: performance.now() - endedAt, musicDuration: card.audio.duration, musicPlaying: !card.audio.paused});
        });
        observer.observe(card.message, {attributes:true, attributeFilter:['hidden']});
      }, {once:true});
    }));
    await oil.getByRole('button', {name:'Открыть открытку'}).click();
    await expect(oilGreeting).toBeHidden();
    await expect(oilGreeting).toBeVisible({timeout:16000});
    const oilPlayback = await timing;
    assert.ok(oilPlayback.delay >= 2900 && oilPlayback.delay < 3800);
    assert.ok(Math.abs(oilPlayback.musicDuration - 15) < .05);
    assert.equal(oilPlayback.musicPlaying, true);
    await page.goto('/catalog?mode=personal&view=sample&theme=handmade&holiday=new-year');
    const paper = page.locator('#demo-card owl-new-year');
    await paper.getByRole('button', {name:'Открыть открытку'}).click();
    const bothTracks = card => [card.querySelector('video'), card.audio].every(track =>
      !track.muted && !track.paused && track.currentTime > .1);
    await expect.poll(() => paper.evaluate(bothTracks)).toBe(true);
    await expect(paper.getByRole('button')).toHaveCount(1);
    await expect(paper.locator('.new-year-message')).toBeVisible({timeout:30000});
    await paper.getByRole('button', {name:'Включить заново'}).click();
    await expect(paper.locator('.new-year-message')).toBeHidden();
    await expect.poll(() => paper.locator('video').evaluate(v => v.currentTime)).toBeGreaterThan(.1);
    await page.goto('/catalog?mode=personal&holiday=new-year&selected=handmade');
    await page.click('#theme-next');
    await expect.poll(() => page.locator('#catalog-preview owl-new-year').evaluate(bothTracks)).toBe(true);
    await page.goto('/catalog?mode=personal&holiday=birthday&selected=paper-cake');
    await page.route('**/caveat.woff2*', async route => {
      await new Promise(resolve => setTimeout(resolve, 500));
      await route.continue();
    });
    await page.evaluate(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const original = proto.fillText;
      window.cakeText = [];
      proto.fillText = function(...args) {
        if (this.globalAlpha > 0 && this.canvas.closest('paper-cake')) window.cakeText.push(args[0]);
        return original.apply(this, args);
      };
    });
    await page.click('#theme-next');
    await expect(page.locator('paper-cake button').first()).toHaveText('Пропустить');
    assert.deepEqual(await page.evaluate(() => window.cakeText), []);
    await page.unroute('**/caveat.woff2*');
    for (const [index,[theme,holiday]] of samples.entries()) {
      await page.goto('/');
      const cover = page.locator('#featured-cards button').nth(index + 2);
      await cover.click();
      const names = ['В стиле бумажной аппликации','В стиле аниме','В стиле Гарри Поттера','Дед Мороз и Снегурочка','В стиле Гэтсби','В стиле Гэтсби'];
      await expect(page.locator('#featured-title')).toHaveText(names[index]);
      await page.setViewportSize({width:390,height:650});
      const dialog = page.locator('#featured-preview');
      await expect.poll(() => dialog.locator('video').evaluate(video => video.currentTime)).toBeGreaterThan(.1);
      if (holiday === 'new-year') {
        await expect.poll(() => dialog.locator('owl-new-year').evaluate((card, muted) =>
          card.querySelector("video").muted === muted && !card.audio.muted && !card.audio.paused && card.audio.currentTime > .1, ['ded-moroz','funny'].includes(theme)
        )).toBe(true);
      }
      const titleFits = await dialog.locator('#featured-title').evaluate(title =>
        title.scrollWidth <= title.clientWidth + 1 && title.getBoundingClientRect().right <= innerWidth
      );
      assert.ok(titleFits);
      await expect(dialog.getByRole('button', {name:'К поздравлению'})).toHaveCount(0);
      await expect(dialog.getByRole('button', {name:/музыку/i})).toHaveCount(0);
      assert.ok(await dialog.evaluate(el => el.scrollHeight <= el.clientHeight + 1));
      for (const control of await dialog.locator('button:visible, a:visible, video:visible').all()) {
        const box = await control.boundingBox();
        assert.ok(box && box.y >= -1 && box.y + box.height <= 651);
      }
      await dialog.getByRole('button', {name:'Хочу такую'}).click();
      await page.waitForURL('**/create/*');
      const draft = await (await page.request.get('/api/drafts/'+new URL(page.url()).pathname.split('/').pop())).json();
      await page.setViewportSize({width:390,height:844});
      assert.equal(draft.theme,theme);
      assert.equal(draft.holiday,holiday);
      await expect(page.locator('#recipient-name')).toHaveValue('');
    }
    console.log('All six featured animations open their matching personal drafts');
  } finally {
    await context.close();
  }
}

try {
  const deliveryOnly = process.argv.includes('--delivery-only');
  const giftOnly = process.argv.includes('--gift-only');
  if (!giftOnly && config.payments === 'test') await checkDelivery(browser,base);
  if (!deliveryOnly) {
    for (const mbps of [1.6, 16]) await check({width:390, height:844}, 'personal', 'funny', mbps);
  }
  if (!deliveryOnly && !giftOnly) {
    await checkMobileLoading(browser, base);
    await checkMobileJourney(browser, base);
    await checkFeaturedDrafts();
    await check({width: 1440, height: 900}, 'personal');
    await check({width: 390, height: 844}, 'team');
    await check({width: 390, height: 844}, 'personal', 'hero');
  }
} finally {
  await browser.close();
}

