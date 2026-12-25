import { expect, test } from '@playwright/test';
import {
  getPasswordResetToken,
  newContext,
  signUp,
  uniqueEmail,
} from './helpers';

test('resets a forgotten password', async ({ browser }) => {
  const email = uniqueEmail('playwright-reset');
  const newPassword = 'docscn-playwright-new-password';
  const signUpContext = await newContext(browser);
  await signUp(signUpContext.request, { email, name: 'Playwright Reset' });
  await signUpContext.close();

  const context = await newContext(browser);
  const page = await context.newPage();

  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await page.waitForURL('**/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText(`If ${email} has an account`)).toBeVisible();

  const resetPath = `/reset-password?token=${await getPasswordResetToken(email)}`;
  await page.goto(resetPath);
  await page.getByLabel('New password').fill(newPassword);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Your password is changed.')).toBeVisible();

  await page.getByRole('main').getByRole('link', { name: 'Sign in' }).click();
  await page.waitForURL('**/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(newPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/dashboard');

  await page.goto(resetPath);
  await page.getByLabel('New password').fill(newPassword);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(
    page.getByText('This link is invalid or has expired.'),
  ).toBeVisible();

  await context.close();
});
