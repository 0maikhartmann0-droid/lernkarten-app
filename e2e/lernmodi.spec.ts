import { expect, test, type Page } from '@playwright/test';

const deck = {
  schema: 'lernkarten-deck/v1',
  deck: { id: 'modi-test', title: 'Modi-Test', subject: 'Holzbau', chapters: ['Holz', 'Statik'] },
  cards: [
    ...['Fichte', 'Kiefer', 'Lärche'].map((back, i) => ({
      id: `s${i}`,
      type: 'typed',
      front: `Statik Frage ${i}?`,
      back,
      chapter: 'Statik',
    })),
    ...['Buche', 'Eiche', 'Esche'].map((back, i) => ({
      id: `h${i}`,
      type: 'typed',
      front: `Holz Frage ${i}?`,
      back,
      chapter: 'Holz',
    })),
  ],
};
const ANSWERS: Record<string, string> = {
  'Statik Frage 0?': 'Fichte',
  'Statik Frage 1?': 'Kiefer',
  'Statik Frage 2?': 'Lärche',
  'Holz Frage 0?': 'Buche',
  'Holz Frage 1?': 'Eiche',
  'Holz Frage 2?': 'Esche',
};
const answerFor = async (page: Page) =>
  ANSWERS[(await page.locator('.quiz article').innerText()).trim()]!;

test('Kapitelübersicht, Prüfungstermin und „Nur Fehler“ aus einem Kapitel', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(deck)),
  });
  await page.getByRole('link', { name: 'Lernen', exact: true }).click();

  // Reihenfolge aus deck.chapters, nicht aus den Karten
  await expect(page.locator('.chapter h3')).toHaveText(['Holz', 'Statik']);
  await expect(page.locator('.overview-line')).toHaveText('0 von 6 Karten sicher');

  // Prüfungstermin in 12 Tagen
  await page.getByText('Prüfungstermin').click();
  const date = new Date();
  date.setDate(date.getDate() + 12);
  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  await page.getByLabel('Datum').fill(iso);
  await expect(page.locator('.overview-line')).toHaveText(
    '0 von 6 Karten sicher · Prüfung in 12 Tagen',
  );

  // Kapitel Statik direkt lernen: Auswahl, dann Tippen; eine Karte zweimal falsch, dann richtig
  await page.getByRole('button', { name: 'Statik lernen' }).click();
  for (let i = 0; i < 3; i++) {
    await expect(page.locator('.study-title')).toContainText(`${i + 1}/3`);
    await page.locator('.option', { hasText: await answerFor(page) }).click();
    await page.locator('.feedback-actions .primary').click();
  }
  await page.getByRole('button', { name: 'Weiter' }).click();
  for (let i = 0; i < 3; i++) {
    await expect(page.locator('.study-title')).toContainText(`${i + 1}/3`);
    const answer = await answerFor(page);
    await page.getByLabel('Deine Antwort').fill(answer === 'Kiefer' ? 'Tanne' : answer);
    await page.getByRole('button', { name: 'Prüfen' }).click();
    await page.locator('.feedback-actions .primary').click();
  }
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByLabel('Deine Antwort').fill('Kiefer');
  await page.getByRole('button', { name: 'Prüfen' }).click();
  await page.locator('.feedback-actions .primary').click();
  await expect(page.getByRole('heading', { name: 'Gruppe 2 · Statik geschafft' })).toBeVisible();
  await page.getByRole('button', { name: 'Zur Übersicht' }).click();

  // Kiefer war beim ersten Tippen falsch, wurde aber danach richtig getippt: gelernt.
  const statik = page.locator('.chapter', { hasText: 'Statik' });
  await expect(statik.locator('.status')).toHaveText('Gelernt');
  await expect(page.locator('.chapter', { hasText: 'Holz' }).locator('.status')).toHaveText('Neu');

  // Nur Fehler: keine offen
  await page.getByLabel(/Nur Fehler und Schwachstellen/).check();
  await page.getByRole('button', { name: /Nur Fehler und Schwachstellen: starten/ }).click();
  await expect(page.getByText('Keine Fehler oder Schwachstellen – gut so.')).toBeVisible();

  // Langfristig: neue Karten kommen aus dem ersten Kapitel mit neuen Karten (Holz)
  await page.getByLabel(/Langfristig lernen/).check();
  await page.getByRole('button', { name: 'Langfristig lernen: starten' }).click();
  await expect(page.locator('.run-heading')).toContainText('Neue Karten · Holz');
});
