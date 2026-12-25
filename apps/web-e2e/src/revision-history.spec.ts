import { expect, test } from '@playwright/test';
import {
  newContext,
  publishArtifact,
  signUp,
  uniqueEmail,
  uniqueTitle,
} from './helpers';

test('loads an earlier revision only when it is selected', async ({
  browser,
}) => {
  const context = await newContext(browser);
  await signUp(context.request, {
    email: uniqueEmail('playwright-revisions'),
    name: 'Playwright Reviser',
  });
  const published = await publishArtifact(context.request, {
    title: uniqueTitle('Playwright revisions'),
    html: '<!doctype html><html><body><h1>First draft</h1></body></html>',
  });
  const revised = await context.request.post(
    `/api/artifacts/${published.result.slug}/revisions`,
    {
      data: {
        html: '<!doctype html><html><body><h1>Second draft</h1></body></html>',
        summary: 'Second draft.',
        authorName: 'Playwright',
      },
    },
  );
  await expect(revised).toBeOK();

  const page = await context.newPage();
  const documentResponse = await page.goto(
    `/artifacts/${published.result.slug}`,
  );
  const heading = page.frameLocator('iframe').getByRole('heading');

  await expect(heading).toHaveText('Second draft');
  expect(await documentResponse?.text()).not.toContain('First draft');

  await page.getByRole('button', { name: /Open revision history/ }).click();

  const revisionRequest = '**/api/artifacts/*/revisions/*';
  await page.route(revisionRequest, (route) => route.abort());
  await page.getByRole('button', { name: /^v1/ }).click();
  await expect(page.getByText('Could not load v1. Try again.')).toBeVisible();
  await expect(heading).toHaveText('Second draft');

  await page.unroute(revisionRequest);
  await page.getByRole('button', { name: /^v1/ }).click();
  await expect(heading).toHaveText('First draft');
  await expect(page.getByText('Could not load v1. Try again.')).toBeHidden();

  await page.getByRole('button', { name: /^v2/ }).click();
  await expect(heading).toHaveText('Second draft');
  await context.close();
});
