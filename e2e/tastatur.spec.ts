import { expect, test, type Page } from '@playwright/test';

// 14 Karten ergeben zwei Gruppen zu je 7.
const WORDS = [
  'Bauherr',
  'Architekt',
  'Statiker',
  'Bauleiter',
  'Polier',
  'Zimmerer',
  'Vermesser',
  'Gutachter',
  'Bauzeichner',
  'Kalkulator',
  'Dachdecker',
  'Maurer',
  'Schreiner',
  'Spengler',
];
const deck = {
  schema: 'lernkarten-deck/v1',
  deck: { id: 'tastatur-test', title: 'Tastatur-Test' },
  cards: WORDS.map((back, i) => ({
    id: `t${i}`,
    type: 'typed',
    front: `Beruf Nummer ${i}?`,
    back,
  })),
};

const answerFor = async (page: Page) => {
  const front = await page.locator('.quiz article').innerText();
  return WORDS[Number(/Nummer (\d+)/.exec(front)![1])]!;
};

test('eine Gruppe nur mit der Tastatur lernen', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 't.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(deck)),
  });
  await page.getByRole('link', { name: 'Lernen', exact: true }).click();
  await page.getByLabel(/Schnelllernen/).check();
  await page.getByRole('button', { name: 'Schnelllernen: starten' }).click();

  // Auswahl: Taste 1–4 bzw. A–D, dann Enter = Weiter
  for (let i = 0; i < 7; i++) {
    await expect(page.locator('.study-title')).toContainText(`${i + 1}/7`);
    const answer = await answerFor(page);
    const options = await page.locator('.option').allInnerTexts();
    const index = options.findIndex((o) => o.includes(answer));
    await page.keyboard.press(i % 2 === 0 ? String(index + 1) : 'abcd'[index]!);
    await expect(page.locator('.verdict')).toHaveText('Richtig!');
    await page.keyboard.press('Enter');
  }

  // Zwischenseite: Der Button hat den Fokus, Enter startet das Eintippen.
  await expect(page.getByRole('heading', { name: 'Jetzt eintippen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Weiter' })).toBeFocused();
  await page.keyboard.press('Enter');

  // Tippen: Feld hat den Fokus, Enter prüft, Enter noch einmal geht weiter.
  for (let i = 0; i < 7; i++) {
    await expect(page.getByLabel('Deine Antwort')).toBeFocused();
    await page.keyboard.type(await answerFor(page));
    await page.keyboard.press('Enter');
    await expect(page.locator('.verdict')).toHaveText('Richtig!');
    await page.keyboard.press('Enter');
  }

  // Schlussseite: „Weiter mit Gruppe 2“ hat den Fokus und reagiert auf Enter.
  const next = page.getByRole('button', { name: 'Weiter mit Gruppe 2' });
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.study-title')).toContainText('1/7');

  // ? öffnet die Tastenhilfe, Esc schließt sie.
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Tastenkürzel' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
