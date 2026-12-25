import { createHash } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { newContext, signUp, uniqueEmail, uniqueTitle } from './helpers';

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function publishSite(
  request: APIRequestContext,
  sources: Record<string, string | Buffer>,
) {
  const files = await Promise.all(
    Object.entries(sources).map(async ([path, content]) => {
      const data = Buffer.from(content);
      const sha256 = createHash('sha256').update(data).digest('hex');
      const upload = await request.put(`/api/site-blobs/${sha256}`, { data });

      await expect(upload).toBeOK();
      return { path, sha256 };
    }),
  );
  const response = await request.post('/api/sites', { data: { files } });

  await expect(response).toBeOK();
  return (await response.json()) as { result: { slug: string; url: string } };
}

test('publishes a docs site people can browse and search', async ({
  browser,
}) => {
  const ownerContext = await newContext(browser);
  const title = uniqueTitle('Playwright docs');

  await signUp(ownerContext.request, {
    email: uniqueEmail('playwright-docs'),
    name: 'Playwright Docs',
  });

  const { result } = await publishSite(ownerContext.request, {
    'index.md': `# ${title}\n\n[Read the setup guide](guide/setup.md#install)\n\n![pixel](images/pixel.png)\n\n<img src="missing.png" onerror="document.title = 'hacked'">`,
    'guide/setup.md':
      '# Setup\n\n## Install\n\nCalibrate the flux capacitor.\n\n## Upgrade\n\nRun it again.',
    'images/pixel.png': onePixelPng,
  });

  const visitorContext = await newContext(browser);
  const page = await visitorContext.newPage();
  await page.goto(result.url);

  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect
    .poll(() =>
      page
        .getByAltText('pixel')
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBe(1);
  await expect(page).toHaveTitle(title);
  await expect(
    page.getByRole('button', { name: 'Open sharing settings' }),
  ).toHaveCount(0);

  await page.getByRole('link', { name: 'Read the setup guide' }).click();
  await expect(page).toHaveURL(`${result.url}/guide/setup#install`);
  await expect(
    page.getByRole('navigation', { name: 'Pages' }).getByRole('link', {
      name: 'Setup',
    }),
  ).toHaveAttribute('aria-current', 'page');

  // A new page opens at its top, also from links at the end of a long page.
  await page.setViewportSize({ width: 1280, height: 300 });
  await page.getByRole('link', { name: `Previous ${title}` }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(
    page.getByRole('navigation', { name: 'Pages' }).getByRole('link', {
      name: title,
    }),
  ).toHaveAttribute('aria-current', 'page');
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.getByRole('button', { name: 'Search docs' }).click();
  await page.getByRole('combobox', { name: 'Search docs' }).fill('flux');
  await expect(page.getByRole('option', { name: /Install/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${result.url}/guide/setup#install`);
  await expect(page.getByText('Calibrate the flux capacitor.')).toBeVisible();

  const ownerPage = await ownerContext.newPage();
  await ownerPage.goto('/dashboard');
  await ownerPage.getByRole('link', { name: title }).click();
  await expect(ownerPage).toHaveURL(result.url);
  await expect(
    ownerPage.getByRole('button', { name: 'Open sharing settings' }),
  ).toBeVisible();

  await visitorContext.close();
  await ownerContext.close();
});
