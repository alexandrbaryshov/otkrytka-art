import { catalog, editionsFor, templateFor } from '../public/templates.js';
import { query } from './db.mjs';
import { fail } from './domain.mjs';

export async function listings() {
  const { rows } = await query('SELECT * FROM catalog_listing');
  return catalog.map(({ id, label }) => {
    const row = rows.find(item => item.theme === id);
    return { id, label, edition: row.edition, revision: row.revision, editions: editionsFor(id).map(item => item.version) };
  });
}
export async function publicCatalog() {
  const { rows } = await query('SELECT theme,edition FROM catalog_listing WHERE edition IS NOT NULL');
  return catalog.map(item => {
    const row = rows.find(entry => entry.theme === item.id);
    return row && templateFor(item.id, row.edition);
  }).filter(Boolean);
}
export async function chooseEdition(tx, id, requested, previous) {
  if (previous?.theme === id && (requested === undefined || requested === (previous.templateVersion ?? 1))) {
    return templateFor(id, previous.templateVersion);
  }
  const { rows } = await tx.query('SELECT edition FROM catalog_listing WHERE theme=$1 FOR SHARE', [id]);
  const active = rows[0]?.edition;
  if (!active || (requested !== undefined && requested !== active)) {
    fail(409, 'Это оформление изменилось. Вернитесь в каталог и выберите актуальную версию.');
  }
  return templateFor(id, active);
}
export async function setListing(id, edition, revision) {
  if (!editionsFor(id).length) fail(404, 'Оформление недоступно.');
  if (edition !== null && !templateFor(id, edition)) fail(400, 'Такой версии оформления нет.');
  if (!Number.isSafeInteger(revision)) fail(400, 'Обновите список версий.');
  const result = await query('UPDATE catalog_listing SET edition=$2, revision=revision+1 WHERE theme=$1 AND revision=$3 RETURNING revision', [id, edition, revision]);
  if (!result.rows.length) fail(409, 'Каталог изменился. Проверьте новую версию перед публикацией.');
  return result.rows[0];
}
