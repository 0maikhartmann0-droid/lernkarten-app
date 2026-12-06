import { expect, test } from '@playwright/test';

test('Großes Bild wird beim Import verkleinert, „Was fehlt im Bild?“ deckt auf', async ({
  page,
}) => {
  await page.goto('/');
  // Ein 2400 × 1200 px großes, verrauschtes PNG (lässt sich schlecht komprimieren)
  const big = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2400;
    canvas.height = 1200;
    const context = canvas.getContext('2d')!;
    const pixels = context.createImageData(2400, 1200);
    for (let i = 0; i < pixels.data.length; i++) pixels.data[i] = (i * 7919) % 251;
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png');
  });
  const deck = {
    schema: 'lernkarten-deck/v1',
    deck: { id: 'bild-test', title: 'Bild-Test' },
    cards: [
      {
        id: 'c1',
        type: 'basic',
        front: 'Was fehlt im Bild?',
        back: 'Die Zange',
        image: big,
        imageHide: [40, 20, 25, 30],
      },
    ],
  };
  await page.locator('input[type=file]').setInputFiles({
    name: 'bild.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(deck)),
  });
  await expect(page.getByText('„Bild-Test“ importiert')).toBeVisible();
  await expect(page.getByText('1 Bild(er) auf höchstens 1200 px verkleinert')).toBeVisible();

  await page.getByRole('link', { name: 'Karteikarten' }).click();
  const image = page.locator('.card-image');
  await expect(image).toBeVisible();
  const stored = await image.evaluate((img: HTMLImageElement) => ({
    src: img.src.slice(0, 16),
    width: img.naturalWidth,
    height: img.naturalHeight,
  }));
  expect(stored).toEqual({ src: 'data:image/webp;', width: 1200, height: 600 });

  const hidden = page.locator('.image-hide');
  await expect(hidden).toHaveText('?');
  await expect(hidden).toHaveAttribute('aria-label', 'Verdeckter Bereich – was fehlt?');
  await page.getByRole('button', { name: /Antwort zeigen/ }).click();
  await expect(page.locator('.image-hide.shown')).toBeVisible();
  await expect(page.getByText('Die Zange')).toBeVisible();
});
