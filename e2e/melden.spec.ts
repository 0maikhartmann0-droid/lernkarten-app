import { expect, test } from '@playwright/test';

const deck = {
  schema: 'lernkarten-deck/v1',
  deck: { id: 'melden-test', title: 'Melden-Test' },
  cards: [
    { id: 'm1', type: 'typed', front: 'Teilsicherheitsbeiwert ständige Last?', back: '1,35' },
    { id: 'm2', type: 'typed', front: 'Teilsicherheitsbeiwert veränderliche Last?', back: '1,5' },
  ],
};

test('Frage melden: Dialog, Speichern und Markierung in der Kartenübersicht', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(deck)),
  });
  await page.getByRole('link', { name: 'Lernen', exact: true }).click();
  await page.getByLabel(/Schnelllernen/).check();
  await page.getByRole('button', { name: 'Schnelllernen: starten' }).click();

  const front = (await page.locator('.quiz article').innerText()).trim();
  await page.getByRole('button', { name: 'Frage melden' }).click();
  const dialog = page.getByRole('dialog', { name: 'Frage melden' });
  await dialog.getByLabel('Antwort falsch').check();
  await dialog.getByLabel('Anmerkung (optional)').fill('Bitte prüfen');
  await dialog.getByRole('button', { name: 'Melden' }).click();
  await expect(page.getByText('Frage gemeldet.')).toBeVisible();
  await expect(dialog).toHaveCount(0);

  await page.goto('/#/karten/melden-test');
  await expect(page.getByText('⚑ gemeldet')).toHaveCount(1);
  await expect(page.getByText('⚑ Antwort falsch: Bitte prüfen')).toBeVisible();
  await page.getByLabel(/Nur gemeldete Karten/).check();
  await expect(page.locator('.card-row')).toHaveCount(1);
  await expect(page.locator('.card-row')).toContainText(front);
  await page.getByRole('button', { name: 'Erledigt' }).click();
  await expect(page.getByText('⚑ gemeldet')).toHaveCount(0);
});
