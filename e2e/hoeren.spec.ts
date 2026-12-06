import { expect, test, type Page } from '@playwright/test';

const deck = {
  schema: 'lernkarten-deck/v1',
  deck: { id: 'hoer-test', title: 'Hör-Test', chapters: ['Kosten', 'Recht'] },
  cards: [
    {
      id: 'c1',
      type: 'typed',
      front: 'Welche **KG** für Bauwerk?',
      back: 'KG 300',
      chapter: 'Kosten',
    },
    {
      id: 'c2',
      type: 'mc',
      front: 'Welche Leistungsphasen?',
      choices: ['LPH 1', 'LPH 2-4', 'LPH 8', 'LPH 9'],
      answer: 1,
      chapter: 'Recht',
    },
  ],
};

/** Ersetzt die Sprachausgabe: merkt sich die Texte und meldet das Ende sofort. */
async function fakeSpeech(page: Page, lang: string) {
  await page.addInitScript((voiceLang) => {
    const spoken: string[] = [];
    (window as unknown as { spoken: string[] }).spoken = spoken;
    class Utterance {
      text: string;
      lang = '';
      rate = 1;
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const synth = {
      speak(u: Utterance) {
        spoken.push(u.text);
        setTimeout(() => u.onend?.(), 50);
      },
      cancel() {},
      getVoices: () => [
        { lang: voiceLang, name: 'Testa', voiceURI: 'testa', localService: true, default: true },
      ],
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: Utterance,
      configurable: true,
    });
    localStorage.setItem('lernkarten-settings', JSON.stringify({ listenPause: 3 }));
  }, lang);
}

async function importDeck(page: Page) {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'h.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(deck)),
  });
  await expect(page.getByText('„Hör-Test“ importiert')).toBeVisible();
}

const spoken = (page: Page) =>
  page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);

test('Hörmodus liest Frage, Pause, Antwort und lässt sich steuern', async ({ page }) => {
  await fakeSpeech(page, 'de-DE');
  await importDeck(page);
  await page.goto('/#/deck/hoer-test');
  await page.getByRole('link', { name: 'Hören' }).click();
  await expect(page.getByRole('heading', { name: 'Hören' })).toBeVisible();
  await expect(page.getByText('Karte 1 von 2 · Kosten')).toBeVisible();

  await page.getByRole('button', { name: '▶ Start' }).click();
  await expect(page.getByText('Denkpause …')).toBeVisible();
  expect(await spoken(page)).toEqual(['Welche K G für Bauwerk?']);
  // Nach 3 s Pause die Antwort – als Sprechtext ausgeschrieben
  await expect.poll(() => spoken(page), { timeout: 6000 }).toContain('K G dreihundert');
  await expect(page.locator('.listen-answer')).toHaveText('KG 300');

  // Zweite Karte (MC): nur die richtige Antwort
  await expect.poll(() => spoken(page), { timeout: 6000 }).toContain('Welche Leistungsphasen?');
  await expect
    .poll(() => spoken(page), { timeout: 6000 })
    .toContain('Leistungsphase zwei bis vier');
  await expect(page.getByText('Fertig – alle Karten gehört.')).toBeVisible({ timeout: 6000 });
  await expect(page.getByRole('button', { name: '▶ Von vorn' })).toBeVisible();

  // Zurück, Nochmal, Pause
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page.getByText('Karte 1 von 2')).toBeVisible();
  await page.getByRole('button', { name: 'Nochmal' }).click();
  await expect(page.getByRole('button', { name: '⏸ Pause' })).toBeVisible();
  await page.getByRole('button', { name: '⏸ Pause' }).click();
  await expect(page.getByRole('button', { name: '▶ Start' })).toBeVisible();

  // Filter Kapitel
  await page.getByLabel('Kapitel').selectOption('Recht');
  await expect(page.getByText('Karte 1 von 1 · Recht')).toBeVisible();
  await expect(page.getByText('Keine deutsche Stimme', { exact: false })).toHaveCount(0);
});

test('Ohne deutsche Stimme erscheint der Hinweis für Android', async ({ page }) => {
  await fakeSpeech(page, 'en-US');
  await importDeck(page);
  await page.goto('/#/hoeren/hoer-test');
  await expect(page.locator('.notice', { hasText: 'keine deutsche Stimme' })).toContainText(
    'Android: Einstellungen → Sprachausgabe → Google-Sprachausgabe → Deutsch herunterladen',
  );
});
