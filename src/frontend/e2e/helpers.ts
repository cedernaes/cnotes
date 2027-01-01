import { expect, type Browser, type Page } from "@playwright/test"
import * as OTPAuth from "otpauth"

export const PASSWORD = "correct horse battery"
export const STATE = {
  sara: "test-results/.auth/sara.json",
  alex: "test-results/.auth/alex.json",
}

export function totp(secret: string, offsetSteps = 0): string {
  return OTPAuth.TOTP.generate({
    secret: OTPAuth.Secret.fromBase32(secret),
    timestamp: Date.now() + offsetSteps * 30_000,
  })
}

export function unique(prefix: string): string {
  return `${prefix} ${crypto.randomUUID().slice(0, 8)}`
}

export async function signedInPage(browser: Browser, who: keyof typeof STATE, project: string) {
  const { devices } = await import("@playwright/test")
  const device = project === "android" ? devices["Pixel 7"] : devices["iPhone 15"]
  const context = await browser.newContext({
    ...device,
    baseURL: "http://localhost:3100",
    storageState: STATE[who],
  })
  const page = await context.newPage()
  return { context, page }
}

/** Creates a page from Home and returns its URL. */
export async function newPage(page: Page, title: string): Promise<string> {
  await page.goto("/")
  await page.getByRole("button", { name: "New page" }).click()
  await expect(page).toHaveURL(/\/p\//)
  await page.getByLabel("Page title").fill(title)
  return page.url()
}

/** Leaves the text field, as closing the on-screen keyboard does. Brings back the bottom bar. */
export async function stopTyping(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
}

/** Opens the side panel on a phone and returns the page overview in it. */
export async function openOverview(page: Page) {
  await stopTyping(page)
  await page.getByRole("button", { name: "Pages", exact: true }).click()
  return page.getByRole("navigation", { name: "Page overview" })
}

export async function waitForSynced(page: Page) {
  await expect(page.getByTestId("sync-status")).toHaveAttribute("data-state", "synced", {
    timeout: 15_000,
  })
}

/**
 * Sets the viewport's height and waits until the page has seen it. The page gets one resize event
 * per frame, so a quick shrink and grow could otherwise pass without the page seeing either.
 */
export async function resizeViewport(page: Page, height: number) {
  const resized = await page.evaluateHandle((height) => {
    const vv = window.visualViewport!
    return {
      seen: new Promise<void>((resolve) => {
        vv.addEventListener("resize", function onResize() {
          if (Math.round(vv.height * vv.scale) !== height) return
          vv.removeEventListener("resize", onResize)
          resolve()
        })
      }),
    }
  }, height)
  await page.setViewportSize({ width: page.viewportSize()!.width, height })
  await resized.evaluate((r) => r.seen)
}
