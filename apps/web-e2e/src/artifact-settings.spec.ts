import { expect, test } from '@playwright/test';
import {
  newContext,
  publishArtifact,
  signUp,
  uniqueEmail,
  uniqueTitle,
} from './helpers';

test('renames an artifact and deletes it from the dashboard and its page', async ({
  browser,
}) => {
  const context = await newContext(browser);
  const page = await context.newPage();
  const title = uniqueTitle('Playwright rename');
  const otherTitle = uniqueTitle('Playwright delete');
  const newTitle = uniqueTitle('Playwright renamed');

  await signUp(context.request, {
    email: uniqueEmail('playwright-settings'),
    name: 'Playwright Settings',
  });
  const published = await publishArtifact(context.request, { title });
  await publishArtifact(context.request, { title: otherTitle });

  await page.goto('/dashboard');
  await page.getByRole('button', { name: `Rename or delete ${title}` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill(newTitle);
  await dialog.getByRole('button', { name: 'Rename' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: newTitle })).toBeVisible();

  await page
    .getByRole('button', { name: `Rename or delete ${otherTitle}` })
    .click();
  await dialog.getByRole('button', { name: 'Delete...' }).click();
  await dialog.getByRole('button', { name: 'Keep it' }).click();
  await dialog.getByRole('button', { name: 'Delete...' }).click();
  await dialog.getByRole('button', { name: 'Delete forever' }).click();
  await expect(page.getByRole('heading', { name: otherTitle })).toHaveCount(0);

  const artifactPath = `/artifacts/${published.result.slug}`;
  const visitorContext = await newContext(browser);
  const visitorPage = await visitorContext.newPage();
  await visitorPage.goto(artifactPath);
  await expect(visitorPage.locator('iframe')).toBeVisible();
  await expect(
    visitorPage.getByRole('button', { name: 'Open artifact settings' }),
  ).toHaveCount(0);

  await page.goto(artifactPath);
  await page.getByRole('button', { name: 'Open artifact settings' }).click();
  await expect(dialog.getByLabel('Name')).toHaveValue(newTitle);
  await dialog.getByRole('button', { name: 'Delete...' }).click();
  await dialog.getByRole('button', { name: 'Delete forever' }).click();
  await page.waitForURL('**/dashboard');

  await visitorPage.reload();
  await expect(
    visitorPage.getByRole('heading', { name: 'No artifact found' }),
  ).toBeVisible();

  await context.close();
  await visitorContext.close();
});
