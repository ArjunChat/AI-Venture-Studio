import { expect, openMenu, test } from './helpers';

test('every main menu entry works', async ({ page, errors }) => {
  await openMenu(page);
  await expect(page.getByRole('heading', { name: 'THE LAST FRONTIER' })).toBeVisible();
  await expect(page.getByText('SOME BORDERS ARE DRAWN ON MAPS. OTHERS ARE TESTED BY PEOPLE.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Continue/ })).toBeDisabled();

  await page.getByRole('button', { name: /^Character Selection/ }).click();
  for (const [n, line] of [['Nandita Rao', 'Intelligence Officer, age 30'], ['Rohan Deshmukh', 'Infantry Officer, age 26'], ['Vikram Rawat', 'Senior Non-Commissioned Officer, age 44']]) {
    await page.getByRole('radio', { name: n }).click(); await expect(page.getByRole('heading', { name: n })).toBeVisible(); await expect(page.getByText(line)).toBeVisible(); await expect(page.getByText('Loading model')).toBeHidden();
  }
  await page.getByRole('button', { name: /^Select Subedar/ }).click(); await expect(page.getByRole('button', { name: /^Character Selection/ })).toContainText('Vikram Rawat');

  await page.getByRole('button', { name: 'Credits' }).click(); await expect(page.getByRole('heading', { name: 'Credits' })).toBeVisible(); await page.getByRole('button', { name: 'Return to menu' }).click();
  await page.getByRole('button', { name: 'Exit' }).click(); await expect(page.getByText('safe to close the tab')).toBeVisible(); await page.getByRole('button', { name: 'Return to menu' }).click();
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible(); expect(errors).toEqual([]);
});

test('settings are applied and survive a reload', async ({ page, errors }) => {
  await openMenu(page); await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radiogroup', { name: 'Crouch' }).getByRole('radio', { name: 'Toggle' }).click();
  await page.getByRole('slider', { name: /Field of view/ }).fill('90'); await page.getByRole('slider', { name: /Music/ }).fill('0.2');
  await page.getByRole('button', { name: 'Return to menu' }).click(); await page.reload(); await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible({ timeout: 90_000 }); await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('radio', { name: 'Toggle' })).toBeChecked(); await expect(page.getByRole('slider', { name: /Field of view/ })).toHaveValue('90'); await expect(page.getByRole('slider', { name: /Music/ })).toHaveValue('0.2'); expect(errors).toEqual([]);
});
