import path from "node:path"
import { expect, test } from "@playwright/test"
import { unzipSync } from "fflate"
import { newPage, resizeViewport, signedInPage, STATE, unique, waitForSynced } from "./helpers"

test.use({ storageState: STATE.sara })

test("shopping list: checklist, pin, open count, clear checked", async ({ page }) => {
  const title = unique("Weekly shopping")
  await newPage(page, title)
  const editor = page.getByTestId("editor")
  await editor.click()
  await page.keyboard.type("[ ] Mjölk")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Bröd")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Diskmaskinstabletter")
  await expect(editor.locator('ul[data-type="taskList"] > li')).toHaveCount(3)

  await editor
    .locator('ul[data-type="taskList"] > li')
    .nth(1)
    .locator('input[type="checkbox"]')
    .check()
  await expect(page.getByRole("button", { name: "Clear checked (1)" })).toBeVisible()

  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Pin to Home" }).click()

  await page.getByRole("link", { name: "Home" }).click()
  const pinned = page.getByTestId("pinned").getByRole("link", { name: new RegExp(title) })
  await expect(pinned).toContainText("2")

  await pinned.click()
  await page.getByRole("button", { name: "Clear checked (1)" }).click()
  await expect(page.getByTestId("editor").locator('ul[data-type="taskList"] > li')).toHaveCount(2)
  await expect(page.getByTestId("editor")).not.toContainText("Bröd")
})

test("Markdown shortcuts, subpages, move and archive", async ({ page }) => {
  const parent = unique("Home appliances")
  await newPage(page, parent)
  const editor = page.getByTestId("editor")
  await editor.click()
  await page.keyboard.type("## Kitchen")
  await page.keyboard.press("Enter")
  await page.keyboard.type("- Dishwasher: **Bosch** SMS4")
  await expect(editor.locator("h2")).toHaveText("Kitchen")
  await expect(editor.locator("ul li strong")).toHaveText("Bosch")

  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Add subpage" }).click()
  const child = unique("Dishwasher manual")
  await page.getByLabel("Page title").fill(child)
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText(parent)

  await page.goto("/pages")
  const tree = page.getByTestId("page-tree")
  await expect(
    tree.locator("li", { hasText: parent }).getByRole("link", { name: child }),
  ).toBeVisible()

  // Move the child to the top level, then archive it.
  await tree.getByRole("link", { name: child }).click()
  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Move…" }).click()
  await page.getByLabel(/Move “/).selectOption({ label: "Top level" })
  await page.getByRole("button", { name: "Move", exact: true }).click()
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveCount(0)

  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Archive" }).click()
  await expect(page).toHaveURL(/\/pages$/)
  await expect(page.getByTestId("page-tree").getByRole("link", { name: child })).toHaveCount(0)
  await page.getByRole("button", { name: /Show archived/ }).click()
  await expect(page.getByRole("link", { name: child })).toBeVisible()
})

test("closing the on-screen keyboard hides the cursor", async ({ page }) => {
  await newPage(page, unique("Keyboard"))
  const editor = page.getByTestId("editor")
  await editor.click()
  await page.keyboard.type("First line")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Second line")

  // The keyboard shrinks the viewport while it's open. A browser toolbar showing doesn't count.
  const { height } = page.viewportSize()!
  await resizeViewport(page, height - 56)
  await resizeViewport(page, height)
  await resizeViewport(page, height - 300)
  await expect(editor).toBeFocused()
  await resizeViewport(page, height)
  await expect(editor).not.toBeFocused()
  expect(await page.evaluate(() => window.getSelection()?.rangeCount)).toBe(0)

  // Tapping the editor again puts the cursor where you tap.
  await editor
    .locator("p")
    .first()
    .tap({ position: { x: 2, y: 8 } })
  await page.keyboard.type("X")
  await expect(editor.locator("p").first()).toHaveText("XFirst line")
})

test("the keyboard capitalizes sentences, but not bullet list and checklist items", async ({
  page,
}) => {
  await newPage(page, unique("Capitals"))
  const editor = page.getByTestId("editor")
  await editor.click()
  await expect(editor).toHaveAttribute("autocapitalize", "sentences")
  await page.keyboard.type("Intro")
  await page.keyboard.press("Enter")
  await page.keyboard.type("- ")
  await expect(editor).toHaveAttribute("autocapitalize", "none")
  await page.keyboard.type("mjölk")
  await page.keyboard.press("Enter")
  await expect(editor).toHaveAttribute("autocapitalize", "none")
  await page.keyboard.press("Enter")
  await expect(editor).toHaveAttribute("autocapitalize", "sentences")
  await page.keyboard.type("[ ] bröd")
  await expect(editor).toHaveAttribute("autocapitalize", "none")

  // Tapping sets it before the editor gets focus, when the keyboard opens.
  await editor.evaluate((el) => {
    el.addEventListener("focus", () => {
      el.dataset.onFocus = el.getAttribute("autocapitalize")!
    })
    el.blur()
  })
  await editor.getByText("Intro").tap()
  await expect(editor).toHaveAttribute("data-on-focus", "sentences")
  await editor.evaluate((el) => el.blur())
  await editor.getByText("bröd", { exact: true }).tap()
  await expect(editor).toHaveAttribute("data-on-focus", "none")
})

test("photos inline and file attachments", async ({ page }) => {
  await newPage(page, unique("Warranty"))
  await page.getByTestId("editor").click()
  await page.getByTestId("photo-input").setInputFiles(path.resolve("public/apple-touch-icon.png"))
  const img = page.getByTestId("editor").locator("img")
  await expect(img).toBeVisible()
  await expect(img).toHaveJSProperty("complete", true)
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)

  await page.getByTestId("file-input").setInputFiles({
    name: "Bosch manual.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 test"),
  })
  const chip = page.getByTestId("editor").locator("a[data-file-attachment]")
  await expect(chip).toContainText("Bosch manual.pdf")
  const download = await (await page.request.get((await chip.getAttribute("href"))!)).text()
  expect(download).toBe("%PDF-1.4 test")
})

test("search finds words inside pages, including parts of Swedish compound words", async ({
  page,
}) => {
  const title = unique("Cleaning")
  await newPage(page, title)
  await page.getByTestId("editor").click()
  const word = `Tvättmaskinsrengöring${Math.random().toString(36).slice(2, 6)}`
  await page.keyboard.type(`Use ${word} monthly`)
  await waitForSynced(page)

  await page.getByRole("link", { name: "Search" }).click()
  // The server indexes after a short debounce.
  await expect(async () => {
    await page.getByLabel("Search").fill("")
    await page.getByLabel("Search").fill(word.slice(4, 14).replace("ö", "o"))
    await expect(
      page.getByTestId("search-results").getByRole("link", { name: new RegExp(title) }),
    ).toBeVisible({
      timeout: 2000,
    })
  }).toPass({ timeout: 20_000 })
  await expect(page.getByTestId("search-results").locator("mark").first()).toBeVisible()
})

test("two people edit the same page live", async ({ page, browser }, info) => {
  const title = unique("Packing list")
  const url = await newPage(page, title)
  await page.getByTestId("editor").click()
  await page.keyboard.type("[ ] Passports")
  await waitForSynced(page)

  const alex = await signedInPage(browser, "alex", info.project.name)
  await alex.page.goto(url)
  const alexEditor = alex.page.getByTestId("editor")
  await expect(alexEditor).toContainText("Passports")

  await alexEditor.locator("li", { hasText: "Passports" }).click()
  await alex.page.keyboard.press("End")
  await alex.page.keyboard.press("Enter")
  await alex.page.keyboard.type("Chargers")
  await expect(page.getByTestId("editor")).toContainText("Chargers")
  // Sara sees Alex's cursor.
  await expect(page.locator(".collaboration-carets__label", { hasText: "Alex" })).toBeVisible()
  // And the title edit reaches Alex too.
  await page.getByLabel("Page title").fill(`${title} (Italy)`)
  await expect(alex.page.getByLabel("Page title")).toHaveValue(`${title} (Italy)`)
  await alex.context.close()
})

test("edits made offline sync when back online", async ({ page, context, browser }, info) => {
  const title = unique("Offline list")
  const url = await newPage(page, title)
  await page.getByTestId("editor").click()
  await page.keyboard.type("[ ] Coffee")
  await waitForSynced(page)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

  await context.setOffline(true)
  await expect(page.getByTestId("sync-status")).toHaveAttribute("data-state", "offline")
  // The app still opens offline from the cached shell and local data.
  await page.reload()
  await expect(page.getByTestId("editor")).toContainText("Coffee")
  await page.getByTestId("editor").locator("li", { hasText: "Coffee" }).click()
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Oat milk")
  await expect(page.getByTestId("sync-status")).toContainText("Offline")

  await context.setOffline(false)
  await waitForSynced(page)

  const alex = await signedInPage(browser, "alex", info.project.name)
  await alex.page.goto(url)
  await expect(alex.page.getByTestId("editor")).toContainText("Oat milk")
  await alex.context.close()
})

test("export contains the pages as Markdown", async ({ page }) => {
  const title = unique("Export check")
  await newPage(page, title)
  const editor = page.getByTestId("editor")
  await editor.click()
  await page.keyboard.type("## Week")
  await page.keyboard.press("Enter")
  await page.keyboard.type("[ ] Mjölk")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Ost")
  await editor
    .locator('ul[data-type="taskList"] > li')
    .nth(1)
    .locator('input[type="checkbox"]')
    .check()
  await page.keyboard.press("Enter")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Buy at ")
  await page.keyboard.press("ControlOrMeta+b")
  await page.keyboard.type("ICA")
  await waitForSynced(page)

  const res = await page.request.get("/api/export")
  expect(res.headers()["content-type"]).toBe("application/zip")
  const files = unzipSync(new Uint8Array(await res.body()))
  const md = new TextDecoder().decode(files[`${title}.md`])
  expect(md).toBe(`# ${title}\n\n## Week\n\n- [ ] Mjölk\n- [x] Ost\n\nBuy at **ICA**\n`)
})
