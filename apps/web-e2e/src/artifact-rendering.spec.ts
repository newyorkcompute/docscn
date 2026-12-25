import { expect, test } from '@playwright/test';
import {
  newContext,
  publishArtifact,
  signUp,
  uniqueEmail,
  uniqueTitle,
} from './helpers';

const pixel =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('renders embedded assets and keeps page state in comment mode', async ({
  browser,
}) => {
  const context = await newContext(browser);
  const title = uniqueTitle('Playwright rendering');

  await signUp(context.request, {
    email: uniqueEmail('playwright-rendering'),
    name: 'Playwright Rendering',
  });

  const published = await publishArtifact(context.request, {
    title,
    html: `<!doctype html><html><head><script src="https://cdn.example.com/lib.js"></script></head><body><h1>${title}</h1><img alt="pixel" src="${pixel}"><button onclick="this.textContent = Number(this.textContent) + 1">0</button><script>document.documentElement.dataset.markup = '<body></body>';</script></body></html>`,
  });

  const page = await context.newPage();
  await page.route('https://cdn.example.com/lib.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "document.documentElement.dataset.cdn = 'loaded';",
    }),
  );
  await page.goto(`/artifacts/${published.result.slug}`);

  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('heading', { name: title })).toBeVisible();
  await expect(frame.locator('html')).toHaveAttribute('data-cdn', 'loaded');
  await expect(frame.locator('html')).toHaveAttribute(
    'data-markup',
    '<body></body>',
  );
  await expect
    .poll(() =>
      frame
        .getByAltText('pixel')
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBe(1);
  expect(await frame.locator('html').evaluate(() => window.origin)).toBe(
    'null',
  );

  await frame.getByRole('button', { name: '0' }).click();
  await page.getByRole('button', { name: 'Annotate an element' }).click();
  await expect(frame.locator('html')).toHaveAttribute(
    'data-docscn-annotation-mode',
    'element',
  );
  await expect(frame.getByRole('button', { name: '1' })).toBeVisible();

  await context.close();
});
