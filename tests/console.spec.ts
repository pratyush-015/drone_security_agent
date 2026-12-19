import { test, expect } from '@playwright/test'
test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Patrol overview' })).toBeVisible()
})
test('evidence, review state and replay boundaries', async ({ page }) => {
  await page.locator('.event').first().click()
  await expect(page.locator('dialog')).toContainText('60s since 00:00:00')
  await page.getByRole('button', { name: 'Frame 13', exact: true }).click()
  await expect(page.locator('dialog')).toContainText('Person [P1]')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Acknowledge' }).click()
  await page.keyboard.press('Escape')
  await page.locator('nav button').last().click()
  await page.getByLabel('Needs review only').check()
  await expect(page.locator('.alert-row')).toHaveCount(1)
  await page.locator('nav button').first().click()
  await page.getByLabel('Previous frame').click()
  await expect(page.locator('.event')).toHaveCount(8)
  await expect(page.locator('.summary')).not.toContainText('person lingered')
  await page.getByLabel('Next frame').click()
  await expect(page.locator('.event').first()).toContainText('Acknowledged')
})
test('frame filters, details and export', async ({ page }) => {
  await page.getByText('View frame index').click()
  await page.getByLabel('Filter by object').selectOption('truck')
  await page.getByLabel('From').fill('23:58:45')
  await page.getByLabel('To', { exact: true }).fill('00:01:00')
  await expect(page.locator('.result')).toHaveCount(3)
  const download = page.waitForEvent('download')
  await page.getByText('Export JSON').click()
  expect((await download).suggestedFilename()).toBe('perch-frames.json')
  await page.locator('.result').last().click()
  await page.getByText('Jump to frame 8').click()
  await expect(page.locator('.frame-counter')).toContainText('08')
})
test('emergency playback and settings', async ({ page }) => {
  await page.getByLabel('Replay speed').selectOption('4')
  await page.getByText('Night patrol').click()
  await page.getByText('Safety incident').click()
  await expect(page.locator('.feed')).toContainText('Possible fire', { timeout: 8000 })
  await expect(page.locator('.feed')).toContainText('Low drone battery')
  await page.getByLabel('Settings', { exact: true }).click()
  await page.getByLabel('Low battery at or below').selectOption('10')
  await page.getByText('Save settings').click()
  await expect(page.locator('.feed')).not.toContainText('Low drone battery')
})
test('custom simultaneous alerts survive reopening as a saved patrol', async ({ page }) => {
  await page.getByText('Add frame').click()
  await page.getByText('Restricted entry + low battery').click()
  await page.getByText('Process frame').click()
  await expect(page.locator('.feed')).toContainText('Restricted zone entry')
  await expect(page.locator('.feed')).toContainText('Low drone battery')
  await page.reload()
  await page.getByText('Night patrol').click()
  await page.getByText('Custom patrol').click()
  await expect(page.locator('.screen')).toContainText('Worker [P3]')
})
test('local questions and follow-up frame citations', async ({ page }) => {
  await page.route('**/api/ask', (route) => route.fulfill({ json: { configured: false } }))
  await page.reload()
  await page.getByText('Ask analyst').click()
  await page.getByText('When did the truck enter?').click()
  await expect(page.locator('.conversation')).toContainText('23:57:15')
  await page.getByLabel('Question', { exact: true }).fill('Where was it?')
  await page.getByLabel('Send question').click()
  await expect(page.locator('.conversation')).toContainText('Loading bay')
  await page.getByText('Frame 2', { exact: true }).first().click()
  await expect(page.locator('dialog')).toContainText('Blue Ford')
})
test('mock Groq summary then failure falls back to local evidence', async ({ page }) => {
  await page.route('**/api/ask', (route) => route.fulfill({ json: { configured: false } }))
  await page.reload()
  await page.getByLabel('Settings', { exact: true }).click()
  await page.getByLabel('Optional session key').fill('gsk_only_test_placeholder')
  await page.getByText('Save settings').click()
  await page.route('https://api.groq.com/**', (route) =>
    route.fulfill({
      json: {
        choices: [
          { message: { content: JSON.stringify({ text: 'Two visits recorded.', frames: [2, 16] }) } },
        ],
      },
    }),
  )
  await page.getByText('Ask analyst').click()
  await page.getByText('Summarize this patrol').click()
  await expect(page.locator('.conversation')).toContainText('Two visits recorded.')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('gsk_')
  await page.route('https://api.groq.com/**', (route) => route.fulfill({ status: 429 }))
  await page.getByText('When did the truck enter?').click()
  await expect(page.locator('.conversation')).toContainText('Groq unavailable')
  await expect(page.locator('.conversation')).toContainText('23:57:15')
})
test('phone, tablet and desktop fit the viewport', async ({ page }) => {
  for (const width of [360, 390, 768, 900, 1280, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    for (const i of [0, 1, 2]) {
      await page.locator('nav button').nth(i).click()
      expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width)
    }
  }
})
