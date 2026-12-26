import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const seat = (page: Page, id: string) => page.locator(`[data-seat="${id}"]`)
const snap = async (page: Page, name: string, ms = 2000) => {
  if (!process.env.RECORD) return
  await page.mouse.move(12, 12)
  await page.waitForTimeout(ms)
  if (name) await page.screenshot({ path: `docs/${name}.png`, fullPage: true })
}
async function check(page: Page) {
  const audit = await new AxeBuilder({ page }).analyze()
  expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true)
}
async function load(page: Page) {
  await page.goto('./')
  await expect(button(page, 'Hold 2 seats')).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
  await expect
    .poll(() =>
      page
        .locator('img')
        .evaluateAll((imgs) =>
          imgs.every((i) => i instanceof HTMLImageElement && i.naturalWidth > 0),
        ),
    )
    .toBe(true)
}

test('race for one pair, choose another and recover a missing receipt', async ({ page }, info) => {
  await load(page)
  await expect(seat(page, 'E9')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.total')).toContainText('$144')
  await snap(page, 'seats', 2700)
  await check(page)
  await button(page, 'Race demo').click()
  await expect(page.getByRole('dialog')).toContainText(
    info.project.name === 'pages' ? 'IndexedDB' : 'SQLite',
  )
  await snap(page, '', 2200)
  await button(page, 'Run seat race').click()
  await expect(page.getByText('1 of 2 holds accepted')).toBeVisible()
  await expect(page.getByText('Conflict · 0 seats', { exact: true })).toBeVisible()
  await check(page)
  await snap(page, 'race', 3000)
  await button(page, 'Inspect seat map').click()
  await expect(seat(page, 'E9')).toHaveAttribute('aria-disabled', 'true')
  await expect(seat(page, 'E10')).toHaveAttribute('aria-disabled', 'true')
  await snap(page, 'conflict', 2300)
  await button(page, 'Select D8, D9').click()
  await expect(seat(page, 'D8')).toHaveAttribute('aria-pressed', 'true')
  await snap(page, '', 1600)
  await button(page, 'Hold 2 seats').click()
  await expect(page.getByRole('timer')).toHaveText(/^([12]):[0-5][0-9]$/)
  await check(page)
  await page.getByLabel('Simulate lost reply').check()
  await snap(page, 'hold', 2100)
  await button(page, 'Confirm tickets').click()
  await expect(page.getByText(/Confirmation reply lost/)).toBeVisible()
  await snap(page, 'retry', 2800)
  await button(page, 'Retry confirmation').click()
  await expect(page.getByText(/Original ticket recovered/)).toBeVisible()
  await expect(page.getByText('Tickets confirmed')).toBeVisible()
  await check(page)
  const ticket = await page.locator('.receipt').innerText()
  await snap(page, 'tickets', 2800)
  await page.reload()
  await expect(page.locator('.receipt')).toHaveText(ticket)
  await expect(page.locator('.items b')).toHaveText(['D8', 'D9'])
})
test('second tab sees a whole hold, its release, and a sale', async ({ page, context }) => {
  await load(page)
  await button(page, 'How the demo works').click()
  const opening = context.waitForEvent('page')
  await page.getByRole('link', { name: 'Open another buyer tab' }).click()
  const peer = await opening
  await expect(button(peer, 'Hold 2 seats')).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Hold 2 seats').click()
  await expect(page.getByRole('timer')).toBeVisible()
  await expect(button(peer, 'Select D8, D9')).toBeVisible()
  await page.reload()
  await expect(button(page, 'Release seats')).toBeVisible()
  await button(page, 'Release seats').click()
  await expect(button(peer, 'Hold 2 seats')).toBeEnabled()
  await button(peer, 'Hold 2 seats').click()
  await button(peer, 'Confirm tickets').click()
  await expect(peer.locator('.receipt')).toBeVisible()
  await expect(seat(page, 'E9')).toHaveAccessibleName(/Sold/)
  await expect(seat(page, 'E10')).toHaveAccessibleName(/Sold/)
  await expect(page.getByRole('timer')).toHaveCount(0)
})
test('keyboard map, zoom, group limit and modal focus return', async ({ page }) => {
  await load(page)
  await button(page, 'Zoom in').click()
  await button(page, 'Zoom in').click()
  await expect(button(page, 'Zoom in')).toBeDisabled()
  await button(page, 'Fit entire map').click()
  await button(page, 'Clear').click()
  await seat(page, 'E9').focus()
  for (const key of ['Home', 'End', 'ArrowUp', 'ArrowDown', 'Home']) await page.keyboard.press(key)
  await expect(seat(page, 'E1')).toBeFocused()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.locator('.items b')).toHaveText(['E1'])
  await button(page, 'Best available').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Best available')).toBeFocused()
  for (const id of ['E7', 'E8', 'E9', 'E10', 'E11', 'E14']) await seat(page, id).click()
  await expect(page.getByText(/Up to six seats/)).toBeVisible()
  await expect(button(page, 'Hold 6 seats')).toBeEnabled()
})
test('mobile seat selection, tier and performance changes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 })
  await load(page)
  await snap(page, 'mobile', 350)
  await check(page)
  await button(page, 'By row').click()
  await expect(page.getByLabel('Choose a row')).toHaveValue('4')
  await page.getByLabel('Choose a row').selectOption('1')
  await page.getByRole('button', { name: /^B1 · Front/ }).click()
  await expect(page.locator('.total')).toContainText('$240')
  await snap(page, 'rows', 300)
  await check(page)
  await button(page, 'Seat map').click()
  await button(page, 'Best available').click()
  await page.getByRole('radio', { name: /Rear/ }).check()
  await expect(page.getByText(/H9, H10, H11/)).toBeVisible()
  await button(page, 'Select 3 seats').click()
  await expect(page.locator('.total')).toContainText('$132')
  await page.getByLabel('Performance').selectOption('matinee')
  await expect(page.locator('.items b')).toHaveText(['F9', 'F10'])
  await page.reload()
  await expect(page.getByLabel('Performance')).toHaveValue('matinee')
  await page.setViewportSize({ width: 320, height: 720 })
  await check(page)
})

test('expiry restores seats, and sold seats never reappear after an expired lease', async ({
  page,
}, info) => {
  // The browser demo takes its authoritative clock from the active IndexedDB writer.
  // Node verifies these boundaries with an injected server clock in booking.test.ts.
  if (info.project.name === 'pages') await page.clock.install()
  await load(page)
  await button(page, 'Hold 2 seats').click()
  await expect(page.getByRole('timer')).toBeVisible()
  if (info.project.name === 'pages') {
    await page.clock.fastForward(121000)
    await expect(button(page, 'Hold 2 seats')).toBeEnabled()
    await expect(page.getByText(/Your hold expired/)).toBeVisible()
    await button(page, 'Hold 2 seats').click()
  } else {
    // Changing the client's display clock must not evict a live server-side hold.
    await page.clock.setFixedTime(new Date(Date.now() + 121000))
    await page.reload()
  }
  await button(page, 'Confirm tickets').click()
  await expect(page.locator('.receipt')).toBeVisible()
  if (info.project.name === 'pages') await page.clock.fastForward(240000)
  await page.reload()
  await expect(page.locator('.receipt')).toBeVisible()
})

test('two independent tabs racing the same pair produce one review and one alternative', async ({
  page,
  context,
}) => {
  await load(page)
  const other = await context.newPage()
  await other.goto(page.url())
  await expect(button(other, 'Hold 2 seats')).toBeEnabled()
  await Promise.all([page, other].map((p) => button(p, 'Hold 2 seats').click({ timeout: 4000 })))
  await expect
    .poll(async () =>
      Promise.all([page, other].map((p) => p.getByRole('timer').count())).then((ns) =>
        ns.reduce((a, b) => a + b),
      ),
    )
    .toBe(1)
  const [winner, loser] = (await page.getByRole('timer').count()) ? [page, other] : [other, page]
  await expect(button(loser, 'Select D8, D9')).toBeEnabled()
  await button(winner, 'Confirm tickets').click()
  await expect(seat(loser, 'E9')).toHaveAccessibleName(/Sold/)
  await expect(seat(loser, 'E10')).toHaveAccessibleName(/Sold/)
  await expect(loser.locator('.receipt')).toHaveCount(0)
})

test('failed transport after commit retries the original hold ID', async ({ page }, info) => {
  const attempts: string[] = []
  if (info.project.name === 'node') {
    await page.route('**/api/office', async (route) => {
      const request = route.request().postDataJSON()
      if (request.action === 'confirm') {
        attempts.push(request.attempt)
        if (attempts.length === 1) {
          const reply = await route.fetch()
          expect(reply.status()).toBe(200)
          return route.abort('connectionreset')
        }
      }
      await route.continue()
    })
  } else {
    // Drop only the first acknowledgement. The underlying transaction still commits.
    await page.addInitScript(() => {
      const original = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete')!
      let fail = false
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (data, ...args) {
        if (data.entries?.some((e: { state: string }) => e.state === 'confirmed')) fail = true
        return put.call(this, data, ...args)
      }
      Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
        ...original,
        set(callback) {
          original.set!.call(this, (ev: Event) => {
            if (fail) {
              fail = false
              this.onabort?.(ev)
            } else callback.call(this, ev)
          })
        },
      })
    })
  }
  await load(page)
  await button(page, 'Hold 2 seats').click()
  await button(page, 'Confirm tickets').click()
  await expect(page.getByText(/Could not verify the result/)).toBeVisible()
  await button(page, 'Retry confirmation').click()
  await expect(page.getByText(/Original ticket recovered/)).toBeVisible()
  if (info.project.name === 'node') {
    expect(attempts).toHaveLength(2)
    expect(new Set(attempts).size).toBe(1)
  }
})
