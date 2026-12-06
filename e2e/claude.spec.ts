import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const deck = {
  schema: 'lernkarten-deck/v1',
  deck: { id: 'claude-test', title: 'Claude-Test' },
  cards: [
    { id: 'c1', type: 'typed', front: 'Teilsicherheitsbeiwert ständig?', back: '1,35' },
    { id: 'c2', type: 'typed', front: 'Teilsicherheitsbeiwert veränderlich?', back: '1,4' },
    { id: 'c3', type: 'tf', front: 'Holz ist brennbar.', answer: true },
  ],
};

test('Für Claude speichern, Antwort einfügen, Vorschau und Lernstand bleibt', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'c.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(deck)),
  });

  // Eine Karte lernen (Lernstand entsteht) und eine melden – im Quiz mit Richtig/Falsch
  await page.getByRole('link', { name: 'Karteikarten' }).click();
  await page.getByRole('button', { name: /Antwort zeigen/ }).click();
  await page.getByRole('button', { name: 'Frage melden' }).click();
  await page.getByRole('dialog').getByLabel('Antwort falsch').check();
  await page.getByRole('dialog').getByRole('button', { name: 'Melden' }).click();
  await page.getByRole('button', { name: /Gut/ }).click();

  // Export als Datei
  await page.goto('/#/deck/claude-test');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Für Claude als Datei speichern' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^claude-test-fuer-claude-\d{4}-\d{2}-\d{2}\.json$/);
  const data = JSON.parse(readFileSync((await download.path())!, 'utf8'));
  expect(data.anleitung).toContain('Behalte die "id"');
  expect(data.meldungen).toHaveLength(1);
  expect(Object.keys(data.lernstand)).toHaveLength(1);

  // „Claude“ ändert die Antwort von c2, streicht c3 und ergänzt c4
  const reply = {
    schema: data.schema,
    deck: data.deck,
    cards: [
      data.cards[0],
      { ...data.cards[1], back: '1,5' },
      { id: 'c4', type: 'typed', front: 'kmod NKL 1, kurz?', back: '0,9' },
    ],
  };
  await page.goto('/');
  await page.getByRole('button', { name: 'Antwort von Claude einfügen' }).click();
  await page
    .getByLabel('Antwort mit Deck (JSON)')
    .fill(
      `Hier ist das Deck:\n\`\`\`json\n${JSON.stringify(reply, null, 2)}\n\`\`\`\nGeändert: c2`,
    );
  await page.getByRole('dialog').getByRole('button', { name: 'Importieren' }).click();

  const preview = page.getByRole('dialog', { name: 'Deck aktualisieren?' });
  await expect(preview).toContainText('+1 neu, 1 geändert, 1 entfernt, Lernstand bleibt erhalten');
  await expect(preview).toContainText('1 Karte(n) fehlen in der Datei');
  await expect(preview.getByLabel(/Lernstand von 1 Karte/)).toBeChecked();
  await expect(preview.getByLabel(/1 offene Meldung/)).toBeChecked();
  await preview.getByRole('button', { name: 'Aktualisieren' }).click();
  await expect(page.getByText(/„Claude-Test“ aktualisiert/)).toBeVisible();

  // c1 bleibt gelernt, Meldung erledigt
  await page.goto('/#/karten/claude-test');
  await expect(page.locator('.card-row')).toHaveCount(3);
  await expect(page.getByText('⚑ gemeldet')).toHaveCount(0);
  await expect(page.locator('.card-row', { hasText: 'ständig' })).toContainText('morgen fällig');
});
