import { expect, test } from '@playwright/test';
import {
  markEmailVerified,
  newContext,
  publishArtifact,
  shareArtifact,
  signUp,
  uniqueEmail,
  uniqueTitle,
} from './helpers';

test('sends a comment to an agent and notifies the reviewer', async ({
  browser,
}) => {
  const ownerContext = await newContext(browser);
  const reviewerContext = await newContext(browser);
  const reviewerEmail = uniqueEmail('playwright-reviewer');
  const title = uniqueTitle('Playwright review loop');

  await signUp(ownerContext.request, {
    email: uniqueEmail('playwright-loop-owner'),
    name: 'Olive Owner',
  });
  await signUp(reviewerContext.request, {
    email: reviewerEmail,
    name: 'Rae Reviewer',
  });
  await markEmailVerified(reviewerEmail);
  const { result } = await publishArtifact(ownerContext.request, {
    title,
    visibility: 'private',
  });
  await shareArtifact(ownerContext.request, {
    artifactIdOrSlug: result.slug,
    email: reviewerEmail,
    role: 'commenter',
  });

  // The owner mentions the reviewer from the comment composer.
  const ownerPage = await ownerContext.newPage();
  await ownerPage.goto(`/artifacts/${result.slug}`);
  await ownerPage
    .getByRole('button', { name: 'Place a point comment' })
    .click();
  await ownerPage
    .getByRole('button', { name: 'Place comment on artifact' })
    .click({ position: { x: 320, y: 260 } });
  const composer = ownerPage.getByPlaceholder('What should change?');
  await composer.pressSequentially('Is this right, @ra');
  await expect(
    ownerPage.getByRole('option', { name: '@Rae Reviewer' }),
  ).toBeVisible();
  await composer.press('Enter');
  await expect(composer).toHaveValue('Is this right, @Rae Reviewer ');
  await ownerPage.getByRole('button', { name: 'Add', exact: true }).click();

  // The reviewer opens it from their inbox and replies.
  const reviewerPage = await reviewerContext.newPage();
  await expect(async () => {
    await reviewerPage.goto('/inbox');
    await expect(
      reviewerPage.getByRole('link', { name: 'Inbox, 1 unread' }),
    ).toBeVisible({ timeout: 5000 });
  }).toPass();
  await reviewerPage
    .getByRole('link', { name: /Olive Owner mentioned you/ })
    .click();
  await reviewerPage
    .getByPlaceholder('Reply or add others with @')
    .fill('Make the heading blue.');
  const reply = reviewerPage.waitForResponse((response) =>
    response.url().endsWith('/comments'),
  );
  await reviewerPage
    .getByRole('button', { name: 'Reply', exact: true })
    .click();
  expect((await reply).ok()).toBe(true);
  await expect(
    reviewerPage.getByRole('button', { name: /to agent/ }),
  ).toHaveCount(0);

  // The dashboard counts the open comment.
  await ownerPage.goto('/dashboard');
  await expect(ownerPage.getByText('1 open', { exact: true })).toBeVisible();

  // The owner sends it to the agent and follows the status.
  await ownerPage.goto('/inbox');
  await ownerPage.getByRole('link', { name: /Rae Reviewer replied/ }).click();
  await ownerPage
    .getByRole('button', { name: 'Send 1 comment to agent' })
    .click();
  await expect(
    ownerPage.getByText('1 comment waiting for your agent'),
  ).toBeVisible();

  const { handoffs } = await (
    await ownerContext.request.get('/api/handoffs')
  ).json();
  const handoffPath = `/api/handoffs/${handoffs[0].id}`;
  await expect(
    await ownerContext.request.post(`${handoffPath}/claim`, {
      data: { agentName: 'Claude' },
    }),
  ).toBeOK();
  await expect(
    ownerPage.getByText('Claude is working on 1 comment'),
  ).toBeVisible({ timeout: 15_000 });

  await expect(
    await ownerContext.request.post(`/api/artifacts/${result.slug}/revisions`, {
      data: {
        html: '<!doctype html><html><body><h1>Blue heading</h1></body></html>',
        summary: 'Made the heading blue.',
        authorName: 'Claude',
        handoffId: handoffs[0].id,
      },
    }),
  ).toBeOK();
  await expect(
    ownerPage
      .frameLocator('iframe')
      .getByRole('heading', { name: 'Blue heading' }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(ownerPage.getByText('Resolved (1)')).toBeVisible();

  await ownerPage.goto('/dashboard');
  await expect(ownerPage.getByRole('link', { name: title })).toBeVisible();
  await expect(ownerPage.getByText('1 open', { exact: true })).toHaveCount(0);

  await ownerContext.close();
  await reviewerContext.close();
});
