import { expect, test } from '@playwright/test';

test('lets a visitor try commenting on the home page', async ({ page }) => {
  await page.goto('/');

  // Outside the report, the comment opens next to the words.
  await page.getByText('Mark it up.').click({ clickCount: 3 });
  await page.getByRole('button', { exact: true, name: 'Comment' }).click();

  const composer = page.getByRole('form', { name: 'Try a comment' });
  await composer.getByRole('textbox').fill('Say what docscn is first.');
  await composer.getByRole('button', { name: 'Add' }).click();

  const card = page.getByRole('group', { name: 'Comment 3' });
  await expect(card).toContainText('Mark it up.');
  await expect(card).toContainText('Say what docscn is first.');
  await expect(
    page.getByRole('button', { name: 'Your comment 3' }),
  ).toBeFocused();
  await card.getByRole('button', { name: 'Close comment' }).click();
  await expect(card).toBeHidden();

  // On the report, it joins the list beside the page.
  const review = page.getByRole('region', { name: 'A page under review' });
  await review.getByRole('button', { name: 'comment on this report' }).click();
  await expect(composer).toContainText('No data was lost.');
  await composer.getByRole('textbox').fill('How do we know?');
  await composer.getByRole('button', { name: 'Add' }).click();
  await expect(review.getByRole('listitem').last()).toContainText(
    'How do we know?',
  );
  await expect(review).toContainText('Claude is working on 3 comments');

  await review.getByRole('button', { name: 'Delete comment 4' }).click();
  await expect(review).toContainText('Claude is working on 2 comments');

  await page.reload();
  await expect(page.getByRole('button', { name: /^Your comment/ })).toHaveCount(
    0,
  );
});

test('leaves the install command free to copy by hand', async ({ page }) => {
  await page.goto('/');
  const comment = page.getByRole('button', { exact: true, name: 'Comment' });

  await page.getByText('Your agent made a page.').click({ clickCount: 3 });
  await expect(comment).toBeVisible();
  await page.getByText('/install -fsS').click({ clickCount: 3 });
  await expect(comment).toBeHidden();
});
