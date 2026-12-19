import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

// browser-check.mjs supplies an isolated loopback server and a fresh test catalogue.
export async function checkMobileJourney(browser, base) {
  const context = await browser.newContext({
    baseURL: base.origin, viewport: {width: 390, height: 844},
    isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ru-RU',
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(10000);
    const tap = selector => page.locator(selector).tap();
    const screen = step => expect(page.locator('[data-screen="' + step + '"]')).toBeVisible();
    const current = page.locator('#cards-track .is-current');
    const christmasWheel = async () => {
      await screen('holiday');
      await expect(page.locator('#holiday-christmas')).toHaveAttribute('aria-selected', 'true');
    };
    const christmasCarousel = async () => {
      await screen('cards');
      await expect(page.locator('#card-holiday')).toContainText('Рождество Христово');
      await expect(current).toHaveAttribute('aria-label', 'Рождественская сказка');
    };
    const checkDraft = async (holiday, theme) => {
      await screen('editor');
      const path = new URL(page.url()).pathname;
      assert.match(path, /^\/create\//);
      const response = await page.request.get(path.replace('/create/', '/api/drafts/'));
      assert.ok(response.ok());
      const draft = await response.json();
      assert.equal(draft.holiday, holiday);
      assert.equal(draft.theme, theme);
      return draft.id;
    };

    await page.goto('/?mode=personal&view=holiday');
    await tap('#holiday-christmas');
    await christmasWheel();
    await tap('[data-action="holiday-next"]');
    await tap('[data-theme-shift="1"]');
    await christmasCarousel();
    await tap('#theme-next');
    await screen('demo');
    await expect(page.locator('#demo-title')).toHaveText('Рождественская сказка');

    // History must restore the selection even when the browser reloads the document.
    await page.goBack();
    await christmasCarousel();
    await page.goBack();
    await christmasWheel();
    await page.goForward();
    await christmasCarousel();
    await page.goForward();
    await screen('demo');
    await tap('.preview-back');
    await christmasCarousel();
    await page.goBack();
    await christmasWheel();
    await page.goForward();
    await christmasCarousel();
    await tap('[data-screen="cards"] .back');
    await christmasWheel();
    await tap('[data-action="holiday-next"]');
    await christmasCarousel();
    await tap('#theme-next');
    await tap('#demo-personalize');
    const original = await checkDraft('christmas', 'christmas-fairy-tale');

    // Switch the design immediately after typing, without waiting for autosave.
    const greeting = 'Пусть дома будет тепло и уютно!';
    await expect(page.locator('#card-form input[type=file]')).toHaveCount(0);
    await expect(page.locator('#card-form label small')).toHaveText(['до 30 знаков','до 160 знаков','до 30 знаков']);
    await page.locator('#recipient-name').fill('Варя');
    await page.locator('#signature').fill('Катя');
    await page.locator('#greeting-text').fill(greeting);
    await tap('[data-screen="editor"] .back');
    await screen('demo');
    await tap('#demo-personalize');
    assert.equal(await checkDraft('christmas','christmas-fairy-tale'),original);
    await expect(page.locator('#greeting-text')).toHaveValue(greeting);
    await tap('[data-action="change-design"]');
    await christmasCarousel();
    await tap('[data-screen="cards"] .back');
    assert.equal(await checkDraft('christmas','christmas-fairy-tale'),original);
    await expect(page.locator('#greeting-text')).toHaveValue(greeting);
    await tap('[data-action="change-design"]');
    await christmasCarousel();
    await tap('[data-theme-shift="1"]');
    await expect(current).toHaveAttribute('aria-label', 'Стеклянный ангел');
    await tap('#theme-next');
    await tap('#demo-personalize');
    assert.equal(await checkDraft('christmas', 'christmas-glass-angel'), original);
    await expect(page.locator('#greeting-text')).toHaveValue(greeting);
    await tap('#card-form [type="submit"]');
    await expect(page.locator('#finished-card')).toContainText(greeting);
    const checkout = page.locator('#preview-checkout');
    const config = await (await page.request.get('/api/config')).json();
    if (config.payments === 'test') {
      await checkout.tap();
      await page.locator('#buyer-email').fill('journey@example.com');
      await page.goBack();
      await screen('preview');
      await page.goForward();
      await screen('payment');
      await tap('[data-screen="payment"] .back');
      await screen('preview');
      await tap('[data-screen="preview"] .back');
      await screen('editor');
      await expect(page.locator('#greeting-text')).toHaveValue(greeting);
      await tap('#card-form [type="submit"]');
      await checkout.tap();
      await expect(page.locator('#buyer-email')).toHaveValue('journey@example.com');
      await tap('#pay-button');
      await page.waitForURL('**/test-bank/*');
      await page.getByRole('button', {name: 'Подтвердить тестовый заказ'}).tap();
      await page.waitForURL('**/orders/*');
      await expect(page.getByRole('heading', {name: 'Открытка готова'})).toBeVisible();
      const orderUrl=page.url();
      const button=name=>page.getByRole('button',{name,exact:true});
      await page.goBack();
      await expect(page.getByRole('heading',{name:'Сведения о заказе'})).toBeVisible();
      await expect(page.locator('main')).toContainText('Тестовая оплата');
      await expect(page.locator('main')).toContainText(greeting);
      await page.goForward();
      await expect(page).toHaveURL(orderUrl);
      await page.locator('.order-edit summary').tap();
      await expect(page.locator('.order-edit')).toHaveAttribute('open','');
      await page.goBack();
      await expect(page.locator('.order-edit')).not.toHaveAttribute('open','');
      await button('Поделиться подарком').tap();
      await expect(page.locator('dialog[open]')).toBeVisible();
      await page.goBack();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await expect(page).toHaveURL(orderUrl);
      await page.goForward();
      await button('Создать ссылку').tap();
      await expect(page.getByRole('heading',{name:'Ссылка готова',level:1})).toBeVisible();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await expect(page).toHaveURL(orderUrl);
      await expect(button('Скопировать ссылку')).toBeVisible();
      await page.goBack();
      await expect(page.getByRole('heading',{name:'Сведения о заказе'})).toBeVisible();
      await page.getByRole('link',{name:'Вернуться к заказу'}).tap();
      await expect(button('Скопировать ссылку')).toBeVisible();
      await expect(page.locator('.order-edit')).toHaveCount(0);
      await page.locator('.order-extra summary').tap();
      await expect(button('Скопировать сообщение')).toBeVisible();
      await button('Сведения о заказе').tap();
      await expect(page.locator('.order-details')).toContainText('Номер заказа');
      await expect(page.getByText('Помощь с заказом')).toBeVisible();
      await button('Вернуться к заказу').tap();
      await expect(button('Скопировать ссылку')).toBeVisible();
    } else {
      await expect(checkout).toBeDisabled();
    }

    // A shared style can have different art for New Year and birthdays.
    await page.goto('/catalog?holiday=new-year');
    await tap('[data-theme-shift="1"]');
    await expect(current.locator('img')).toHaveAttribute('src', /\/new-year\/anime\//);
    await tap('#theme-next');
    await expect(page.locator('#demo-card')).toHaveAttribute('data-greeting', 'new-year-anime');
    await tap('.preview-back');
    await expect(current.locator('img')).toHaveAttribute('src', /\/new-year\/anime\//);
    await tap('#theme-next');
    await tap('#demo-personalize');
    const newYear = await checkDraft('new-year', 'anime');
    await page.goBack();
    await screen('demo');
    await tap('#demo-personalize');
    assert.equal(await checkDraft('new-year', 'anime'), newYear);
    assert.deepEqual(errors, []);
    console.log('Mobile catalogue, browser history, draft editing and checkout verified');
  } finally {
    await context.close();
  }
}
