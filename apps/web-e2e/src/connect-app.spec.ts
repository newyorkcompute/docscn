import { createHash, randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { uniqueEmail } from './helpers';
import { testBaseURL } from './test-env';

const callbackUrl = 'http://localhost:33418/callback';

/** Repeats a click that came before the page could react to it. */
async function clickUntilSent(page: Page, buttonName: string, path: string) {
  await expect(async () => {
    await Promise.all([
      page.waitForRequest(`**${path}`, { timeout: 1000 }),
      page
        .getByRole('button', { name: buttonName, exact: true })
        .click({ timeout: 1000 }),
    ]);
  }).toPass({ timeout: 10_000 });
}

test('connects an app while creating an account, then disconnects it', async ({
  page,
  request,
}) => {
  const registration = await request.post('/api/auth/oauth2/register', {
    data: {
      client_name: 'Playwright app',
      redirect_uris: [callbackUrl],
      token_endpoint_auth_method: 'none',
    },
  });
  expect(registration.status()).toBe(201);
  const { client_id: clientId } = await registration.json();
  await page.route(`${callbackUrl}**`, (route) =>
    route.fulfill({ body: 'Back in the app' }),
  );

  const authorizeUrl = `/api/auth/oauth2/authorize?${new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: callbackUrl,
    scope: 'docscn offline_access',
    prompt: 'consent',
    state: 'playwright-state',
    code_challenge: createHash('sha256')
      .update(randomBytes(32).toString('base64url'))
      .digest('base64url'),
    code_challenge_method: 'S256',
    resource: `${testBaseURL}/mcp`,
  })}`;

  await page.goto(authorizeUrl);
  await expect(page.getByText('Then you can connect your app.')).toBeVisible();
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Create account' })
    .click();
  await page.getByLabel('Name').fill('Connecting person');
  const email = uniqueEmail('connect-app');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('docscn-playwright-password');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(
    page.getByRole('heading', {
      name: 'Let Playwright app use your docscn account?',
    }),
  ).toBeVisible();
  await expect(page.getByRole('main').getByText(email)).toBeVisible();
  await expect(page.getByText('localhost:33418')).toBeVisible();
  await clickUntilSent(page, 'Connect', '/api/auth/oauth2/consent');

  await expect(page.getByText('Back in the app')).toBeVisible();
  const callback = new URL(page.url());
  expect(callback.searchParams.get('code')).toBeTruthy();
  expect(callback.searchParams.get('state')).toBe('playwright-state');

  await page.goto('/settings');
  await expect(page.getByText(`${testBaseURL}/mcp`)).toBeVisible();
  await clickUntilSent(
    page,
    'Disconnect Playwright app',
    '/api/connected-apps/*',
  );
  await expect(page.getByText('Playwright app')).toHaveCount(0);
});
