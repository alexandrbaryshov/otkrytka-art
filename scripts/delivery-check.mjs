import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';

const button = (scope, name) => scope.getByRole('button', {name, exact: typeof name === 'string'});
const offerLabel = /Создать свою открытку.*−\s*15\s*%/;

async function capture(page, step) {
  const dir = process.env.OTDUSHI_SCREENSHOTS;
  if (!dir) return;
  await mkdir(dir, {recursive: true});
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: join(dir, '390-delivery-' + step + '.png'), animations: 'disabled'});
}

async function chooseCake(page) {
  await page.locator('#holiday-birthday').tap();
  await page.locator('[data-action="holiday-next"]').tap();
  const cake = page.locator('#cards-track [aria-label="Бумажный торт"]');
  await expect(cake).toHaveCount(1);
  const count = await page.locator('#cards-track button').count();
  for (let i = 0; i < count && await cake.getAttribute('aria-pressed') !== 'true'; i++) {
    await page.locator('[data-theme-shift="-1"]').tap();
  }
  await expect(cake).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#theme-next').tap();
  await page.locator('#demo-personalize').tap();
  await page.waitForURL('**/create/*');
}

// Use the loopback test bank and two independent browser identities.
export async function checkDelivery(browser, base) {
  assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(base.hostname));
  const options = {baseURL: base.origin, viewport: {width: 390, height: 844},
    isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ru-RU'};
  const buyer = await browser.newContext({...options, permissions: ['clipboard-read', 'clipboard-write']});
  const recipient = await browser.newContext(options);
  const errors = [];
  for (const context of [buyer, recipient]) {
    context.setDefaultTimeout(15000);
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  }
  try {
    const author = await buyer.newPage();
    assert.equal((await (await author.request.get('/api/config')).json()).payments, 'test');
    await author.addInitScript(() => {
      Object.defineProperty(navigator, 'share', {value: async data => {
        window.sharedGift = data.text;
        throw new DOMException('Отмена', 'AbortError');
      }});
    });
    await author.goto('/');
    await author.locator('.site-header [data-mode="personal"]').tap();
    await chooseCake(author);
    const name = 'Варя', greeting = 'Радости и тепла!', signature = 'Катя';
    const label = [name, greeting, signature].join(' — ');
    await author.locator('#recipient-name').fill(name);
    await author.locator('#greeting-text').fill(greeting);
    await author.locator('#signature').fill(signature);
    await author.locator('#card-form [type="submit"]').tap();
    await expect(author.locator('#finished-card paper-cake canvas')).toHaveAttribute('aria-label', label);
    await author.locator('#preview-checkout').tap();
    await author.locator('#buyer-email').fill('delivery@example.com');
    await author.locator('#pay-button').tap();
    await author.waitForURL('**/test-bank/*');
    await button(author, 'Подтвердить тестовый заказ').tap();
    await author.waitForURL('**/orders/*');
    const orderUrl = new URL(author.url()).pathname;
    const orderPath = '/api' + orderUrl;
    const order = async () => (await author.request.get(orderPath)).json();
    const dialog = author.locator('dialog[open]');
    const delivery = author.locator('main .delivery-actions');
    async function expectReady() {
      await expect(author).toHaveURL(orderUrl);
      await expect(author.getByRole('heading', {name: 'Ссылка готова', level: 1})).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expect(author.locator('.delivery-actions')).toHaveCount(1);
      await expect(button(delivery, 'Поделиться')).toBeVisible();
      await expect(button(delivery, 'Скопировать ссылку')).toBeVisible();
      await expect(author.locator('.order-edit')).toHaveCount(0);
    }
    await expect(button(author, 'Поделиться подарком')).toBeVisible();
    await capture(author, 'paid');
    await button(author, 'Поделиться подарком').tap();
    await expect(button(dialog, 'Создать ссылку')).toBeVisible();
    await capture(author, 'confirm');
    await author.goBack();
    await expect(dialog).toHaveCount(0);
    assert.equal((await order()).giftUrl, null);
    await author.goForward();
    await button(dialog, 'Создать ссылку').tap();
    await expectReady();
    await capture(author, 'share');
    const gift = new URL((await order()).giftUrl, base);
    assert.equal(gift.origin, base.origin);
    assert.match(gift.pathname, /^\/gift\/.+/);
    async function visitHome() {
      const home = delivery.getByRole('link', {name:'На главную', exact:true});
      await expect(home).toBeInViewport({ratio:1});
      await home.tap();
      await expect(author).toHaveURL('/');
      await expect(author.locator('.site-header [data-mode="personal"]')).toBeVisible();
      await author.goBack();
      await expectReady();
      assert.equal((await order()).giftUrl, gift.pathname);
    }
    await button(delivery, 'Поделиться').tap();
    const message = await author.evaluate(() => window.sharedGift);
    assert.ok(message.includes(name) && message.endsWith(gift.href));
    await expectReady();
    await expect(delivery.getByRole('status')).toBeEmpty();

    // Deny the first write only. Manual copying stays on the order page.
    await author.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        delete navigator.clipboard.writeText;
        throw new DOMException('Нет доступа', 'NotAllowedError');
      };
    });
    const clipboard = () => author.evaluate(() => navigator.clipboard.readText());
    await button(delivery, 'Скопировать ссылку').tap();
    await expect(delivery.locator('textarea')).toHaveValue(gift.href);
    await expect(delivery.locator('textarea')).toBeFocused();
    await button(delivery, 'Скопировать ссылку').tap();
    await expect.poll(clipboard).toBe(gift.href);
    await expect(delivery.locator('textarea')).toHaveCount(0);
    await author.goBack();
    await expect(author).toHaveURL(orderUrl + '?view=details');
    await expect(author.getByRole('heading', {name: 'Сведения о заказе'})).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await author.goForward();
    await expectReady();
    await visitHome();
    await author.reload();
    await expectReady();
    assert.equal((await order()).giftUrl, gift.pathname);
    await author.evaluate(() => navigator.clipboard.writeText(''));
    await button(delivery, 'Скопировать ссылку').tap();
    await expect.poll(clipboard).toBe(gift.href);
    await capture(author, 'published');
    await visitHome();
    await expect(button(author, 'Скопировать сообщение')).toBeHidden();
    await author.locator('.order-extra summary').tap();
    await button(author, 'Скопировать сообщение').tap();
    await expect.poll(async () => (await clipboard()).replaceAll('\r\n', '\n')).toBe(message);
    await button(author, 'Сведения о заказе').tap();
    await expect(author.getByText('Помощь с заказом')).toBeVisible();
    await author.goBack();
    await expectReady();

    const guest = await recipient.newPage();
    const menu = guest.getByRole('region', {name:'После просмотра'});
    const next = button(guest, 'Далее');
    const canvas = guest.locator('.gift-card paper-cake canvas');
    const expand = async () => {
      await expect(next).toBeInViewport({ratio:1});
      await expect(menu).toBeHidden();
      await next.tap();
      await expect(menu).toBeVisible();
      await expect(canvas).toBeInViewport({ratio:1});
      const [art, actions] = await Promise.all([canvas.boundingBox(), menu.boundingBox()]);
      assert.ok(art.y + art.height <= actions.y + 1, 'Actions stay below the greeting');
    };
    const open = async () => {
      await guest.goto(gift.href);
      await button(guest, 'Открыть открытку').tap();
      await expect(canvas).toHaveAttribute('aria-label', label);
      await expect(next).toBeVisible();
    };
    await open();
    // Let the old automatic 4.5-second menu deadline pass without any input.
    await guest.waitForTimeout(5000);
    await expect(menu).toBeHidden();
    await expect(canvas).toBeInViewport({ratio:1});
    await capture(guest, 'reading');
    await canvas.tap();
    await expand();
    await button(menu, 'Свернуть').tap();
    await expect(next).toBeFocused();
    await expand();
    const create = button(menu, offerLabel);
    const reply = button(menu, /Сказать спасибо/);
    await expect(reply).toBeInViewport({ratio: 1});
    await expect(create).toBeInViewport({ratio: 1});
    await expect(menu.getByRole('link', {name: 'На главную'})).toHaveAttribute('href', '/');
    await capture(guest, 'menu');
    await button(menu, /Ещё раз/).tap();
    await expect(menu).toBeHidden();
    await expect(canvas).toHaveAttribute('aria-label', label);
    await expand();

    await guest.route('**/api/gift/*/create', route => route.abort(), {times: 1});
    await create.tap();
    await expect(guest.locator('#notice')).toContainText('Не удалось связаться с сайтом');
    await expect(create).toBeEnabled();
    await create.tap();
    await expect(guest).toHaveURL('/?mode=personal&view=holiday');
    await chooseCake(guest);
    const path = new URL(guest.url()).pathname.replace('/create/', '/api/drafts/');
    const {offer} = await (await guest.request.get(path)).json();
    assert.equal(offer.percent, 15);
    assert.equal(offer.code, 'Спасибо');
    await expect(guest.locator('#idea-promo')).toHaveValue(offer.code);
    assert.deepEqual((await order()).thanks, []);

    await open();
    await expand();
    await reply.tap();
    const response = guest.locator('.gift-response');
    await response.getByLabel('Добавить свои слова').fill('Очень приятно!');
    await guest.goBack();
    await reply.tap();
    await expect(response.getByLabel('Добавить свои слова')).toHaveValue('Очень приятно!');
    await capture(guest, 'reply');
    await button(response, 'Отправить спасибо').tap();
    await expect(response.getByRole('heading', {name: 'Спасибо отправлено'})).toBeVisible();
    await expect(response.getByRole('link', {name: offerLabel})).toHaveAttribute('href', '/?mode=personal&view=holiday');
    await capture(guest, 'thanks');
    assert.equal((await order()).thanks.length, 1);
    await author.reload();
    await expect(author.getByText('Очень приятно!', {exact:true})).toBeVisible();
    await expect(author.getByRole('link', {name: 'Открыть благодарность'})).toBeVisible();
    assert.deepEqual(errors, []);
    console.log('390 × 844: Бумажный торт, вручение, создание со скидкой и благодарность');
  } finally {
    await Promise.all([buyer.close(), recipient.close()]);
  }
}
