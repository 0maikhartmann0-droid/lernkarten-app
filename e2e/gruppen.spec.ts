import { expect, test, type Page } from '@playwright/test';

const WORDS = [
  'Bauherr',
  'Architekt',
  'Statiker',
  'Bauleiter',
  'Polier',
  'Zimmerer',
  'Prüfingenieur',
  'Vermesser',
  'Gutachter',
  'Bauzeichner',
  'Kalkulator',
];
const deck = {
  schema: 'lernkarten-deck/v1',
  deck: { id: 'gruppen-test', title: 'Gruppen-Test', subject: 'Test' },
  cards: WORDS.map((back, i) => ({
    id: `c${i}`,
    type: 'typed',
    front: `Rolle Nummer ${i}?`,
    back,
  })),
};

const answerFor = async (page: Page) => {
  const front = await page.locator('.quiz article').innerText();
  return WORDS[Number(/Nummer (\d+)/.exec(front)![1])]!;
};

const next = (page: Page) => page.locator('.feedback-actions .primary').click();

test('Gruppe läuft erst als Auswahl, dann zum Eintippen; Falsches kommt wieder', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'g.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(deck)),
  });
  await page.getByRole('link', { name: 'Lernen', exact: true }).click();
  await expect(page.getByText('0 von 11 Karten sicher')).toBeVisible();
  await page.getByLabel(/Schnelllernen/).check();
  await page.getByRole('button', { name: 'Schnelllernen: starten' }).click();

  for (let i = 0; i < 11; i++) {
    await expect(page.locator('.stage')).toHaveText('Auswahl');
    await expect(page.locator('.study-title')).toContainText(`${i + 1}/11`);
    const answer = await answerFor(page);
    await page.locator('.option', { hasText: answer }).click();
    await next(page);
  }

  await expect(page.getByRole('heading', { name: 'Jetzt eintippen' })).toBeVisible();
  await page.getByRole('button', { name: 'Weiter' }).click();

  for (let i = 0; i < 11; i++) {
    await expect(page.locator('.stage')).toHaveText('Tippen');
    await expect(page.locator('.study-title')).toContainText(`${i + 1}/11`);
    await expect(page.locator('.run-heading .score')).toHaveText(
      `${i} beantwortet · ${i === 0 ? 0 : i - 1} richtig`,
    );
    const answer = await answerFor(page);
    await page.getByLabel('Deine Antwort').fill(i === 0 ? 'falsch' : answer);
    await page.getByRole('button', { name: 'Prüfen' }).click();
    await next(page);
  }

  // Die falsch getippte Karte kommt wieder zum Tippen, nicht als Auswahl.
  await expect(page.getByRole('heading', { name: 'Noch einmal eintippen' })).toBeVisible();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.stage')).toHaveText('Tippen');
  await expect(page.locator('.study-title')).toContainText('1/1');
  await page.getByLabel('Deine Antwort').fill('wieder falsch');
  await page.getByRole('button', { name: 'Prüfen' }).click();
  await expect(page.locator('.solution-line')).toContainText('Lösung:');
  await next(page);

  // Zweimal in Folge falsch: einmal Auswahl als Hilfe, danach wieder tippen.
  await expect(page.getByRole('heading', { name: 'Kleine Hilfe: auswählen' })).toBeVisible();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.stage')).toHaveText('Hilfe');
  await page.locator('.option', { hasText: await answerFor(page) }).click();
  await next(page);
  await expect(page.getByRole('heading', { name: 'Noch einmal eintippen' })).toBeVisible();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByLabel('Deine Antwort').fill(await answerFor(page));
  await page.getByRole('button', { name: 'Prüfen' }).click();
  await next(page);

  await expect(page.getByRole('heading', { name: 'Gruppe 1 geschafft' })).toBeVisible();
  await expect(page.getByText('davon 1 erst im zweiten Anlauf')).toBeVisible();
  await page.getByRole('button', { name: 'Zur Übersicht' }).click();
  await expect(page.getByText('11 Karten · 11 gelernt')).toBeVisible();
  await expect(page.locator('.chapter .status')).toHaveText('Gelernt');
});
