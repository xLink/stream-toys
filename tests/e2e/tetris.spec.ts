import { test, expect } from '@playwright/test';

test.describe('Tetris', () => {
  test('index page loads', async ({ page }) => {
    await page.goto('/tetris');
    await expect(page).toHaveURL(/\/tetris/);
  });

  test('board renders with cells', async ({ page }) => {
    await page.goto('/tetris');
    await expect(page.locator('[data-testid="cell-0-0"]')).toBeVisible({ timeout: 10000 });
  });

  test('cells have pokemon data attributes', async ({ page }) => {
    await page.goto('/tetris');
    await page.waitForSelector('[data-testid="cell-0-0"]', { timeout: 10000 });
    const cell = page.locator('[data-testid="cell-0-0"]');
    await expect(cell).toHaveAttribute('data-pokemon', /.+/);
  });

  test('board has multiple rows', async ({ page }) => {
    await page.goto('/tetris');
    await page.waitForSelector('[data-row]', { timeout: 10000 });
    const rows = page.locator('[data-row]');
    expect(await rows.count()).toBeGreaterThan(1);
  });

  test('ctrl+f focuses search and escape leaves it', async ({ page }) => {
    await page.goto('/tetris');
    await page.waitForSelector('[data-testid="cell-0-0"]', { timeout: 10000 });
    const search = page.getByPlaceholder('Search Pokémon...');

    await page.keyboard.press('Control+f');
    await expect(search).toBeFocused();

    await page.keyboard.type('pika');
    await expect(search).toHaveValue('pika');

    // ctrl+f while already searching keeps focus in the input
    await page.keyboard.press('Control+f');
    await expect(search).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(search).not.toBeFocused();
    await expect(search).toHaveValue('');

    await page.keyboard.press('Control+f');
    await expect(search).toBeFocused();
  });
});
