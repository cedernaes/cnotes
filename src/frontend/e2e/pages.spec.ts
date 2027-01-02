import path from "node:path"
import { expect, test } from "@playwright/test"
import { unzipSync } from "fflate"
import {
  changePageType,
  newPage,
  openOverview,
  placeCursor,
  resizeViewport,
  signedInPage,
  STATE,
  stopTyping,
  unique,
  waitForSynced,
  type EditorElement,
} from "./helpers"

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

  await page.goto("/")
  const pinned = page.getByTestId("pinned").getByRole("link", { name: new RegExp(title) })
  await expect(pinned).toContainText("2")

  await pinned.click()
  await page.getByRole("button", { name: "Clear checked (1)" }).click()
  await expect(page.getByTestId("editor").locator('ul[data-type="taskList"] > li')).toHaveCount(2)
  await expect(page.getByTestId("editor")).not.toContainText("Bröd")
})

test("Backspace in the middle of a checklist keeps the list in one piece", async ({ page }) => {
  await newPage(page, unique("Backspace"))
  const editor = page.getByTestId("editor")
  const lists = editor.locator(':scope > ul[data-type="taskList"]')
  const lines = lists.locator("p")
  await editor.click()
  await page.keyboard.type("[ ] Milk")
  for (const item of ["Bread", "Cheese"]) {
    await page.keyboard.press("Enter")
    await page.keyboard.type(item)
  }

  // The first Backspace on an empty item takes away the checkbox, and leaves a line to write on.
  const between = editor.locator(':scope > ul[data-type="taskList"] + p + ul')
  await placeCursor(editor, "Bread", "end")
  for (let i = 0; i <= "Bread".length; i++) await page.keyboard.press("Backspace")
  await expect(between).toHaveCount(1)
  await expect(lines).toHaveText(["Milk", "Cheese"])
  await page.keyboard.type("X")
  await expect(editor.locator(":scope > p").first()).toHaveText("X")

  // The next one removes the line. The cursor moves to the end of the item above.
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Backspace")
  await expect(lists).toHaveCount(1)
  await page.keyboard.type("!")
  await expect(lines).toHaveText(["Milk!", "Cheese"])

  // The same with text after the cursor, which ends up in the item above.
  await placeCursor(editor, "Cheese", "end")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Eggs")
  await placeCursor(editor, "Cheese", "start")
  await page.keyboard.press("Backspace")
  await expect(between).toHaveCount(1)
  await expect(lines).toHaveText(["Milk!", "Eggs"])
  await page.keyboard.press("Backspace")
  await expect(lists).toHaveCount(1)
  await expect(lines).toHaveText(["Milk!Cheese", "Eggs"])
})

test("Backspace closes the gap between two checklists", async ({ page }) => {
  await newPage(page, unique("Gap"))
  const editor = page.getByTestId("editor")
  const lists = editor.locator(':scope > ul[data-type="taskList"]')
  await editor.click()
  await page.keyboard.type("[ ] Milk")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Bread")

  // Enter on an empty item splits the list, with a paragraph in between.
  await placeCursor(editor, "Milk", "end")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Enter")
  await expect(lists).toHaveCount(2)
  await page.keyboard.press("Backspace")
  await expect(lists).toHaveCount(1)
  await expect(lists.locator("p")).toHaveText(["Milk", "Bread"])

  // Two lists without anything in between, as older pages may have.
  await page.keyboard.press("Enter")
  await page.keyboard.press("Enter")
  await editor.evaluate((el: EditorElement) => el.editor!.commands.deleteNode("paragraph"))
  await expect(lists).toHaveCount(2)
  await expect(editor.locator(":scope > p")).toHaveCount(1)
  await placeCursor(editor, "Bread", "start")
  await page.keyboard.press("Backspace")
  await expect(lists).toHaveCount(1)
  await expect(lists.locator("p")).toHaveText(["Milk", "Bread"])
})

test("Markdown shortcuts, subpages, move and delete", async ({ page }) => {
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

  const tree = await openOverview(page)
  await expect(
    tree.getByRole("listitem").filter({ hasText: parent }).getByRole("link", { name: child }),
  ).toBeVisible()

  // Move the child to the top level, then delete it.
  await tree.getByRole("link", { name: child }).click()
  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Move…" }).click()
  await page.getByLabel(/Move “/).selectOption({ label: "Top level" })
  await page.getByRole("button", { name: "Move", exact: true }).click()
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText(`Home/${child}`)

  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await expect(page).toHaveURL(/\/$/)
  await openOverview(page)
  await expect(tree.getByRole("link", { name: child })).toHaveCount(0)
  await page.getByRole("link", { name: /^Recently deleted/ }).click()
  const row = page.getByTestId("deleted").getByRole("link", { name: child })
  await expect(row).toContainText("30 days left")
  await row.click()
  await expect(page.getByText("Deleted · 30 days left")).toBeVisible()
  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Restore" }).click()
  await openOverview(page)
  await expect(tree.getByRole("link", { name: child })).toBeVisible()
})

test("a new page is saved once it has a name", async ({ page, browser }, info) => {
  // Alex sees what has been saved.
  const alex = await signedInPage(browser, "alex", info.project.name)
  await alex.page.goto("/pages")
  const tree = alex.page.getByRole("navigation", { name: "All pages" })
  const parent = unique("Travel")
  await newPage(page, parent)
  await expect(tree.getByRole("link", { name: parent })).toBeVisible()

  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Add subpage" }).click()
  const title = page.getByLabel("Page title")
  await expect(title).toHaveValue("")
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText(parent)
  const draftId = new URL(page.url()).pathname.split("/").pop()!
  await page.getByTestId("editor").click()
  await page.keyboard.type("[ ] Passports")
  await expect(page.getByText("Not saved yet.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Page actions" })).toHaveCount(0)
  await waitForSynced(page)
  await expect(tree.locator(`a[href*="${draftId}"]`)).toHaveCount(0)

  const name = unique("Packing")
  await title.fill(name)
  await expect(page.getByText("Not saved yet.")).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/p/${draftId}$`))
  await expect(title).toBeFocused()
  await waitForSynced(page)
  const link = tree.getByRole("listitem").filter({ hasText: parent }).getByRole("link", { name })
  await expect(link).toContainText("1")
  await link.click()
  await expect(alex.page.getByTestId("editor")).toContainText("Passports")
  await alex.context.close()
})

test("the left panel shows where a new page will end up", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const overview = page.getByRole("navigation", { name: "Page overview" })
  const parent = unique("Garden")
  await page.goto("/")
  await page.getByRole("button", { name: "+ New page" }).click()
  const unsaved = overview.getByText("Unsaved page")
  await expect(unsaved).toBeVisible()
  await page.getByLabel("Page title").fill(parent)
  await expect(unsaved).toHaveCount(0)

  await overview.getByRole("link", { name: parent }).hover()
  await overview.getByRole("button", { name: `Add subpage to ${parent}` }).click()
  const branch = overview.getByRole("listitem").filter({ hasText: parent })
  await expect(branch.getByRole("listitem")).toHaveText(["Unsaved page"])
  await expect(branch.getByRole("listitem")).toHaveAttribute("aria-current", "page")

  // It turns into the real page, in the same place.
  const child = unique("Seeds")
  await page.getByLabel("Page title").fill(child)
  await expect(branch.getByRole("listitem")).toHaveText([child])

  // Leaving it empty takes it away.
  await overview.getByRole("button", { name: `Add subpage to ${parent}` }).click()
  await expect(branch.getByRole("listitem")).toHaveText([child, "Unsaved page"])
  await overview.getByRole("link", { name: "Home", exact: true }).click()
  await expect(unsaved).toHaveCount(0)
})

test("leaving a new page without a name or content saves nothing", async ({ page }) => {
  const other = unique("Other page")
  await newPage(page, other)
  await page.goto("/")
  await page.getByRole("button", { name: "New page" }).click()
  await expect(page.getByLabel("Page title")).toBeFocused()
  const draftId = new URL(page.url()).pathname.split("/").pop()!
  const tree = await openOverview(page)
  await expect(page).toHaveURL(/\/pages$/)
  await expect(tree.getByRole("link", { name: other })).toBeVisible()
  await expect(tree.locator(`a[href*="${draftId}"]`)).toHaveCount(0)
})

test("leaving a new page with content asks for a name", async ({ page }) => {
  const tree = page.getByRole("navigation", { name: "All pages" })
  const dialog = page.getByRole("dialog", { name: "This page isn’t saved" })
  const start = async (text: string) => {
    await page.goto("/pages")
    await page.getByRole("button", { name: "New page" }).click()
    await page.getByTestId("editor").click()
    await page.keyboard.type(text)
    await stopTyping(page)
  }

  // Keep editing, also after going back in the browser.
  await start("Oats")
  const url = page.url()
  await page.getByRole("link", { name: "Pages", exact: true }).click()
  await dialog.getByRole("button", { name: "Keep editing" }).click()
  await expect(dialog).toHaveCount(0)
  await page.goBack()
  await expect(dialog).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(url)
  await expect(page.getByTestId("editor")).toHaveText("Oats")

  // Save, and continue to where you were going.
  await page.getByRole("link", { name: "Pages", exact: true }).click()
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled()
  const name = unique("Breakfast")
  await dialog.getByLabel("Give it a name to save it").fill(name)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(page).toHaveURL(/\/pages$/)
  await tree.getByRole("link", { name }).click()
  await expect(page.getByTestId("editor")).toHaveText("Oats")

  // Discard.
  await start("Nothing important")
  const draftId = new URL(page.url()).pathname.split("/").pop()!
  await page.getByRole("link", { name: "Pages", exact: true }).click()
  await dialog.getByRole("button", { name: "Discard" }).click()
  await expect(tree.getByRole("link", { name })).toBeVisible()
  await expect(tree.locator(`a[href*="${draftId}"]`)).toHaveCount(0)
})

test("page icon: search, pick, show everywhere and remove", async ({ page }) => {
  const title = unique("Kitchen")
  await newPage(page, title)
  await page.getByRole("button", { name: "Add icon" }).click()
  const picker = page.getByRole("dialog", { name: "Page icon" })
  // Swedish words work too, with or without the dots.
  await picker.getByLabel("Search icons").fill("kylskap")
  await expect(picker.getByRole("button", { pressed: false })).toHaveCount(1)
  await picker.getByRole("button", { name: "refrigerator" }).click()
  await expect(picker).toBeHidden()

  const icon = ".lucide-refrigerator"
  await expect(page.getByRole("navigation", { name: "Breadcrumb" }).locator(icon)).toBeVisible()
  const overview = await openOverview(page)
  await expect(overview.getByRole("link", { name: title }).locator(icon)).toBeVisible()
  await page.goto("/")
  const recent = page.getByTestId("recent").getByRole("link", { name: title })
  await expect(recent.locator(icon)).toBeVisible()
  await page.getByRole("link", { name: "Search" }).click()
  await page.getByRole("searchbox", { name: "Search" }).fill(title)
  const result = page.getByTestId("search-results").getByRole("link", { name: title })
  await expect(result.locator(icon)).toBeVisible()

  await result.click()
  await page.getByRole("button", { name: "Change icon" }).click()
  await picker.getByRole("button", { name: "Remove icon" }).click()
  await expect(page.getByRole("button", { name: "Add icon" })).toBeVisible()
})

test("page type: pick it on a new page, change it in the menu", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "New page" }).click()
  const types = page.getByRole("group", { name: "Page type" })
  await expect(types.getByRole("button", { name: "Text" })).toHaveAttribute("aria-pressed", "true")
  await types.getByRole("button", { name: "Recipe" }).click()
  await page.getByLabel("Page title").fill(unique("Meatballs"))
  // Still there once the page has a name, and the choice was saved with it.
  const recipe = types.getByRole("button", { name: "Recipe" })
  await expect(recipe).toHaveAttribute("aria-pressed", "true")

  await page.reload()
  await expect(page.getByTestId("editor")).toBeVisible()
  await expect(types).toHaveCount(0)
  await page.getByRole("button", { name: "Page actions" }).click()
  await expect(recipe).toHaveAttribute("aria-pressed", "true")
  await types.getByRole("button", { name: "Text" }).click()
  await page.getByRole("button", { name: "Page actions" }).click()
  await expect(types.getByRole("button", { name: "Text" })).toHaveAttribute("aria-pressed", "true")
})

test("recipes: nothing to clear or left to do; Start over unticks everything", async ({ page }) => {
  const title = unique("Pancakes")
  await newPage(page, title)
  const editor = page.getByTestId("editor")
  await editor.click()
  await page.keyboard.type("[ ] 3 eggs")
  await page.keyboard.press("Enter")
  await page.keyboard.type("6 dl milk")
  const boxes = editor.locator('input[type="checkbox"]')
  await boxes.first().check()
  const clear = page.getByRole("button", { name: "Clear checked (1)" })
  await expect(clear).toBeVisible()

  await changePageType(page, "Recipe")
  await expect(clear).toHaveCount(0)
  const row = (await openOverview(page)).getByRole("listitem").filter({ hasText: title })
  await expect(row).toBeVisible()
  await expect(row.getByTitle("1 left to do")).toHaveCount(0)

  await page.goBack()
  const startOver = page.getByRole("button", { name: "Start over" })
  await startOver.click()
  await expect(boxes.first()).not.toBeChecked()
  await expect(editor.locator("li p")).toHaveText(["3 eggs", "6 dl milk"])
  await expect(startOver).toHaveCount(0)
})

test("recipes: several ingredient and step lists", async ({ page }) => {
  await newPage(page, unique("Meatballs and sauce"))
  const editor = page.getByTestId("editor")
  const ingredients = editor.locator(':scope > ul[data-kind="ingredients"]')
  const steps = editor.locator(':scope > ul[data-kind="steps"]')
  const ingredientsButton = page.getByRole("button", { name: "Ingredients" })
  const stepsButton = page.getByRole("button", { name: "Steps" })

  // A list from before the page was a recipe keeps its lines.
  await editor.click()
  await page.keyboard.type("- 500 g mince")
  await page.keyboard.press("Enter")
  await page.keyboard.type("1 egg")
  await changePageType(page, "Recipe")
  await ingredientsButton.click()
  await expect(ingredients.locator("li p")).toHaveText(["500 g mince", "1 egg"])
  await expect(ingredientsButton).toHaveAttribute("aria-pressed", "true")

  // From inside one kind of list, the other button starts a new list below.
  await stepsButton.click()
  await page.keyboard.type("Mix")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Fry")
  await expect(steps.locator("li p")).toHaveText(["Mix", "Fry"])
  await expect(ingredients.locator("li")).toHaveCount(2)

  // A second pair, for the sauce.
  await ingredientsButton.click()
  await page.keyboard.type("2 dl cream")
  await stepsButton.click()
  await page.keyboard.type("Boil")
  await expect(ingredients).toHaveCount(2)
  await expect(steps).toHaveCount(2)

  await waitForSynced(page)
  await page.reload()
  await expect(steps.nth(1).locator("li p")).toHaveText(["Boil"])
  await expect(ingredients.nth(0).locator("li p")).toHaveText(["500 g mince", "1 egg"])
  // Pressed again, a list becomes a plain checklist.
  await placeCursor(editor, "Boil", "end")
  await stepsButton.click()
  await expect(steps).toHaveCount(1)
  await expect(editor).toContainText("Boil")
})

test("new recipe pages start with lists to fill in", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "New page" }).click()
  const editor = page.getByTestId("editor")
  const boxes = editor.locator('input[type="checkbox"]')
  const pick = (name: string) => page.getByRole("button", { name, exact: true }).click()
  await pick("Recipe")
  await expect(boxes).toHaveCount(2)
  await pick("Text")
  await expect(boxes).toHaveCount(0)
  await pick("Recipe")
  await expect(editor.locator("h2")).toHaveText(["Ingredients", "Steps"])

  // Nothing is written yet, so leaving asks nothing and saves nothing.
  await page.getByRole("link", { name: "Home", exact: true }).first().click()
  await expect(page).toHaveURL("/")

  await page.getByRole("button", { name: "New page" }).click()
  await pick("Recipe")
  await page.getByLabel("Page title").fill(unique("Waffles"))
  await page.keyboard.press("Enter")
  await page.keyboard.type("3 dl flour")
  await expect(editor.locator('ul[data-kind="ingredients"] p')).toHaveText(["3 dl flour"])

  // Once something is written, the type is only in the page menu, out of the way.
  await expect(page.getByRole("group", { name: "Page type" })).toHaveCount(0)
  // What's written stays when the type changes.
  await changePageType(page, "Text")
  await expect(editor.locator('ul[data-kind="ingredients"] p')).toHaveText(["3 dl flour"])
  await expect(editor.locator("h2")).toHaveCount(2)
})

test("recipe timers: added while writing, started while cooking", async ({ page }) => {
  await page.clock.install()
  const title = unique("Potatoes")
  await newPage(page, title)
  await page.getByRole("button", { name: "Recipe", exact: true }).click()
  const editor = page.getByTestId("editor")
  const steps = editor.locator('ul[data-kind="steps"] p')
  const rows = page.getByRole("region", { name: "Timers" }).getByRole("listitem")
  const names = rows.getByLabel("Timer name")
  const start = (label: string) => page.getByRole("button", { name: `Start timer: ${label}` })
  await steps.click()
  await page.keyboard.type("Boil for 20-25 minuter")
  await expect(start("20 min")).toBeVisible()
  await page.keyboard.press("Enter")
  await page.keyboard.type("Stir for 2 min")

  // Adding one puts it at the cursor, and starts nothing.
  await page.getByRole("button", { name: "Add timer", exact: true }).click()
  const form = page.getByRole("form", { name: "New timer" })
  await form.getByLabel("Name (optional)").fill("Sauce: stir now and then")
  await expect(form.getByRole("button", { name: "Add timer" })).toBeDisabled()
  await form.getByLabel("Hours").fill("0")
  await form.getByLabel("Minutes").fill("1")
  await form.getByLabel("Seconds").fill("30")
  await form.getByRole("button", { name: "Add timer" }).click()
  await expect(form).toHaveCount(0)
  await expect(steps.nth(1).getByRole("button")).toHaveText(["▷1 min 30 s"])
  await page.keyboard.type("and serve")
  await expect(steps.nth(1)).toContainText("and serve")
  await expect(rows).toHaveCount(0)

  // It's part of the recipe, so it's still there the next time.
  await waitForSynced(page)
  await page.reload()
  await start("20 min").click()
  await start("Sauce: stir now and then · 1 min 30 s").click()
  await expect(rows).toHaveCount(2)
  await expect(names.nth(0)).toHaveValue("Step 1")

  // The button shows that its timer is going, and pauses it instead of starting another.
  const sauce = steps.nth(1).getByRole("button")
  await expect(sauce).toHaveAttribute("data-state", "running")
  await sauce.click()
  await expect(sauce).toHaveAttribute("data-state", "paused")
  const waiting = await rows.nth(1).getByRole("timer").textContent()
  await page.clock.fastForward(5_000)
  await expect(rows.nth(1).getByRole("timer")).toHaveText(waiting!)
  await expect(sauce).toHaveText("1 min 30 s")
  await expect(rows).toHaveCount(2)
  await page.reload()
  await expect(sauce).toHaveAttribute("data-state", "paused")
  await sauce.click()
  await expect(sauce).toHaveAttribute("data-state", "running")
  await expect(rows).toHaveCount(2)
  await expect(names.nth(1)).toHaveValue("Sauce: stir now and then")
  await expect(rows.nth(0)).toContainText("of 20 min")
  await expect(rows.nth(1)).toContainText("of 1 min 30 s")
  await names.nth(0).fill("Potatoes")

  // They go on across screens and reloads, and a paused one waits.
  await rows.nth(0).getByRole("button", { name: "Pause timer" }).click()
  const paused = await rows.nth(0).getByRole("timer").textContent()
  await page.clock.fastForward(91_000)
  await expect(rows.nth(1).getByRole("timer")).toHaveText("Done")
  await expect(rows.nth(1)).toContainText(/Done0:0\d ago · 1 min 30 s/)
  await page.clock.fastForward(60_000)
  await expect(rows.nth(1)).toContainText(/Done1:0\d ago · 1 min 30 s/)
  await expect(sauce).toHaveAttribute("data-state", "done")
  await expect(sauce).toHaveText("1 min 30 s")
  await expect(rows.nth(0).getByRole("timer")).toHaveText(paused!)
  await page.goto("/")
  await expect(names.nth(0)).toHaveValue("Potatoes")
  await rows.nth(1).getByRole("button", { name: "Stop timer" }).click()
  await expect(rows).toHaveCount(1)
  await rows.nth(0).getByRole("link", { name: title }).click()
  await expect(page.getByLabel("Page title")).toHaveValue(title)
})

test("Home shows a recipe in progress until it's done or started over", async ({ page }) => {
  const title = unique("Stew")
  await newPage(page, title)
  await page.getByRole("button", { name: "Recipe", exact: true }).click()
  const lines = page.getByTestId("editor").locator("li p")
  await lines.nth(0).click()
  await page.keyboard.type("Carrots")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Beef")
  await lines.nth(2).click()
  await page.keyboard.type("Chop")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Boil")

  const boxes = page.getByTestId("editor").locator('input[type="checkbox"]')
  const card = page.getByTestId("cooking").getByRole("link", { name: new RegExp(title) })
  const goHome = async () => {
    await stopTyping(page)
    await page.getByRole("link", { name: "Home", exact: true }).last().click()
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  }
  await goHome()
  await expect(card).toHaveCount(0)
  await page.goBack()
  await boxes.nth(0).check()
  await boxes.nth(2).check()
  await goHome()
  await expect(card).toContainText("1 of 2 steps · 1 of 2 ingredients")
  await card.click()
  await boxes.nth(3).check()
  await goHome()
  await expect(page.getByTestId("recent")).toContainText(title)
  await expect(card).toHaveCount(0)

  await page.goBack()
  await boxes.nth(3).uncheck()
  await goHome()
  await card.click()
  await page.getByRole("button", { name: "Start over" }).click()
  await goHome()
  await expect(page.getByTestId("recent")).toContainText(title)
  await expect(card).toHaveCount(0)
})

test("recipe timers: change the name and length of one at the cursor", async ({ page }) => {
  await newPage(page, unique("Rice"))
  await changePageType(page, "Recipe")
  const step = page.getByTestId("editor").locator('ul[data-kind="steps"] p')
  const button = step.getByRole("button")
  const row = page.getByRole("region", { name: "Timers" }).getByRole("listitem")
  const add = page.getByRole("button", { name: "Add timer", exact: true })
  const edit = page.getByRole("button", { name: "Edit timer", exact: true })
  await step.click()
  await page.keyboard.type("Boil ")
  await add.click()
  await page.getByLabel("Minutes").fill("10")
  await page.getByRole("form").getByRole("button", { name: "Add timer" }).click()
  await page.keyboard.type("with a lid")
  await expect(add).toBeVisible()
  await button.click()

  // Going back to it with the arrow keys makes the toolbar button edit it.
  for (let i = 0; i <= "with a lid".length; i++) await page.keyboard.press("ArrowLeft")
  await edit.click()
  const form = page.getByRole("form", { name: "Edit timer" })
  await expect(form.getByLabel("Minutes")).toHaveValue("10")
  await form.getByLabel("Name (optional)").fill("Rice")
  await form.getByLabel("Hours").fill("1")
  await form.getByRole("button", { name: "Save timer" }).click()
  await expect(button).toHaveText("1 h 10 min")
  await expect(step).toContainText("with a lid")

  // The timer was already running, and follows along.
  await expect(row).toHaveCount(1)
  await expect(row.getByLabel("Timer name")).toHaveValue("Rice")
  await expect(row.getByRole("timer")).toHaveText(/^1:09:\d\d$/)
  await expect(button).toHaveAttribute("data-state", "running")

  await placeCursor(page.getByTestId("editor"), "Ingredients", "end")
  await expect(add).toBeVisible()
})

test("the page menu closes on a click outside it and on Escape", async ({ page }) => {
  await newPage(page, unique("Menu"))
  const button = page.getByLabel("Page actions")
  const menu = page.getByRole("menu")

  await button.click()
  await expect(menu).toBeVisible()
  await page.locator(".cnotes-editor").click()
  await expect(menu).toBeHidden()

  await button.click()
  await expect(menu).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(menu).toBeHidden()
  await expect(button).toBeFocused()

  await button.click()
  await menu.getByRole("menuitem", { name: "Pin to Home" }).click()
  await expect(menu).toBeHidden()
  await expect(page.getByText("Pinned", { exact: true })).toBeVisible()
})

test("# to #### make headings of level 1 to 4", async ({ page }) => {
  await newPage(page, unique("Headings"))
  const editor = page.getByTestId("editor")
  await editor.click()
  for (const level of [1, 2, 3, 4]) {
    await page.keyboard.type(`${"#".repeat(level)} Level ${level}`)
    await expect(editor.locator(`h${level}`)).toHaveText(`Level ${level}`)
    await page.keyboard.press("Enter")
  }
  await page.keyboard.type("Plain text")
  await expect(editor.locator(":scope > p").first()).toHaveText("Plain text")
  await page.reload()
  await expect(editor.locator("h4")).toHaveText("Level 4")
})

test("the heading button shows the level at the cursor and changes it", async ({ page }) => {
  await newPage(page, unique("Heading menu"))
  const editor = page.getByTestId("editor")
  const button = page.getByRole("button", { name: /^Heading/ })
  const menu = page.getByRole("menu", { name: "Heading" })
  await editor.click()
  for (const level of [1, 2, 3, 4]) {
    await page.keyboard.type(`${"#".repeat(level)} Level ${level}`)
    await expect(button).toHaveText(`H${level}`)
    await page.keyboard.press("Enter")
    await expect(button).toHaveText("H")
  }

  await placeCursor(editor, "Level 1", "end")
  await expect(button).toHaveText("H1")
  await button.click()
  await expect(menu.getByRole("menuitemradio", { checked: true })).toHaveText("Heading 1")
  await menu.getByRole("menuitemradio", { name: "Heading 3" }).click()
  await expect(menu).toHaveCount(0)
  await expect(editor.locator("h3")).toHaveText(["Level 1", "Level 3"])
  await expect(button).toHaveText("H3")

  // The cursor stays in the text, so you can go on writing.
  await button.click()
  await menu.getByRole("menuitemradio", { name: "Normal text" }).click()
  await page.keyboard.type("!")
  await expect(editor.locator(":scope > p").first()).toHaveText("Level 1!")
  await expect(button).toHaveText("H")

  await button.click()
  await page.getByLabel("Page title").click()
  await expect(menu).toHaveCount(0)
})

test("numbered lists: from the toolbar, from a bullet list and by typing", async ({ page }) => {
  await newPage(page, unique("Numbered list"))
  const editor = page.getByTestId("editor")
  const button = page.getByRole("button", { name: "Numbered list" })
  await editor.click()
  await button.click()
  await page.keyboard.type("Whisk")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Fry")
  await expect(editor.locator("ol > li")).toHaveText(["Whisk", "Fry"])
  await expect(button).toHaveAttribute("aria-pressed", "true")

  await page.getByRole("button", { name: "Bullet list" }).click()
  await expect(editor.locator("ul > li")).toHaveText(["Whisk", "Fry"])
  await expect(button).toHaveAttribute("aria-pressed", "false")
  await button.click()
  await expect(editor.locator("ol > li")).toHaveText(["Whisk", "Fry"])

  await button.click()
  await expect(editor.locator("ol > li")).toHaveText(["Whisk"])
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("1. Serve")
  await expect(editor.locator("ol").last()).toHaveText("Serve")
})

test("an emoji in the title becomes an icon", async ({ page }) => {
  const title = unique("Garden")
  await newPage(page, `🌱 ${title}`)
  await page.getByRole("button", { name: "Add icon" }).click()
  await page.getByRole("button", { name: "Use 🌱 from the title as icon" }).click()
  await expect(page.getByLabel("Page title")).toHaveValue(title)
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" })
  await expect(breadcrumb.locator(".lucide-sprout")).toBeVisible()
})

test("page overview: a screen on phones, left panel on wide screens", async ({ page }) => {
  const parent = unique("House")
  const child = unique("Boiler")
  await newPage(page, parent)
  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Add subpage" }).click()
  await page.getByLabel("Page title").fill(child)

  const overview = page.getByRole("navigation", { name: "Page overview" })
  await expect(overview).toHaveCount(0)
  const tree = await openOverview(page)
  await expect(tree.getByRole("link", { name: child })).toBeVisible()
  await tree.getByRole("link", { name: parent }).click()
  await expect(page.getByLabel("Page title")).toHaveValue(parent)

  await page.setViewportSize({ width: 1280, height: 800 })
  const childLink = overview.getByRole("link", { name: child })
  const parentLink = overview.getByRole("link", { name: parent })
  await expect(parentLink).toHaveAttribute("aria-current", "page")
  await expect(childLink).not.toHaveAttribute("aria-current")

  // Folding hides the subpage; opening it from elsewhere unfolds it again.
  const fold = overview.getByRole("button", { name: `Subpages of ${parent}` })
  await fold.click()
  await expect(childLink).toHaveCount(0)
  await page.reload()
  await expect(fold).toHaveAttribute("aria-expanded", "false")
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" })
  await breadcrumb.getByRole("button", { name: parent }).click()
  await breadcrumb.getByRole("link", { name: child }).click()
  await expect(childLink).toHaveAttribute("aria-current", "page")
})

test("drag pages to reorder them and to move them below another page", async ({ page }) => {
  // Tall enough for the pages of all tests, so that the panel never scrolls by itself.
  await page.setViewportSize({ width: 1280, height: 3000 })
  const overview = page.getByRole("navigation", { name: "Page overview" })
  const link = (name: string) => overview.getByRole("link", { name })
  const [a, b, c, sub] = ["Attic", "Basement", "Cellar", "Shelf"].map(unique) as [
    string,
    string,
    string,
    string,
  ]
  for (const title of [a, b, c]) await newPage(page, title)
  await link(c).hover()
  await overview.getByRole("button", { name: `Add subpage to ${c}` }).click()
  await page.getByLabel("Page title").fill(sub)
  await expect(page).not.toHaveURL(/new=/)
  const url = page.url()

  /** Drags a page to a point on another one's row, from 0 (top) to 1 (bottom). */
  const dragTo = async (name: string, target: string, part: number) => {
    await link(name).hover()
    await page.mouse.down()
    const x = (await link(name).boundingBox())!.x + 30
    // Tests running at the same time add pages, which can move the rows.
    await expect(async () => {
      const box = (await link(target).boundingBox())!
      await page.mouse.move(x, box.y + box.height * part, { steps: 5 })
      expect(await link(target).boundingBox()).toEqual(box)
    }).toPass()
  }
  const order = async () => {
    const titles = await overview.getByRole("link").allInnerTexts()
    return [a, b, c, sub].toSorted((x, y) => titles.indexOf(x) - titles.indexOf(y))
  }
  const line = page.getByTestId("drop-line")
  const dragged = page.getByTestId("dragged-page")

  // Between two pages: a line shows where. The subpage comes along.
  await dragTo(c, a, 0.05)
  await expect(line).toBeVisible()
  await expect(dragged).toHaveText(`${c}+1 subpage`)
  await page.mouse.up()
  await expect(line).toHaveCount(0)
  await expect.poll(order).toEqual([c, sub, a, b])

  // On a page: that page is highlighted.
  await dragTo(c, b, 0.5)
  await expect(line).toHaveCount(0)
  await expect(dragged).toContainText(`Into ${b}`)
  await page.mouse.up()
  await expect.poll(order).toEqual([a, b, c, sub])
  const branch = overview.getByRole("listitem").filter({ hasText: b })
  await expect(branch.first().getByRole("link")).toHaveText([b, c, sub])

  // Escape leaves everything as it was.
  await dragTo(a, sub, 0.5)
  await expect(dragged).toContainText(`Into ${sub}`)
  await page.keyboard.press("Escape")
  await expect(dragged).toHaveCount(0)
  await page.mouse.up()
  await expect.poll(order).toEqual([a, b, c, sub])

  // Dragging never opens a page, and the order is saved.
  expect(page.url()).toBe(url)
  await waitForSynced(page)
  await page.reload()
  await expect(link(sub)).toBeVisible()
  await expect.poll(order).toEqual([a, b, c, sub])
  await link(a).click()
  await expect(page.getByLabel("Page title")).toHaveValue(a)
})

test("the open page in the breadcrumb lists its subpages", async ({ page }) => {
  const parent = unique("Recipes")
  const child = unique("Pancakes")
  const url = await newPage(page, parent)
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" })
  // Nothing to list yet.
  await expect(breadcrumb.getByRole("button")).toHaveCount(0)
  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Add subpage" }).click()
  await page.getByLabel("Page title").fill(child)
  await page.goto(url)

  const current = breadcrumb.getByRole("button", { name: parent })
  const list = breadcrumb.getByRole("list", { name: "Subpages" })
  await current.click()
  await expect(list.getByRole("link")).toHaveText([child])
  await page.keyboard.press("Escape")
  await expect(list).toHaveCount(0)
  await expect(current).toBeFocused()
  await current.click()
  await page.getByTestId("editor").click()
  await expect(list).toHaveCount(0)

  await current.click()
  await list.getByRole("link", { name: child }).click()
  await expect(page.getByLabel("Page title")).toHaveValue(child)
  await expect(list).toHaveCount(0)
})

test("bottom bar on phones: stays on every tab, hides while writing", async ({ page }) => {
  await page.goto("/")
  const bar = page.getByRole("navigation", { name: "Main" })
  const active = bar.locator("[data-active]")
  await expect(active).toHaveText("Home")

  await page.getByRole("button", { name: "New page" }).click()
  // A new page starts with the cursor in the title.
  await expect(page.getByLabel("Page title")).toBeFocused()
  await expect(bar).toHaveCount(0)
  const title = unique("Bar")
  await page.getByLabel("Page title").fill(title)
  await page.getByTestId("editor").click()
  await page.keyboard.type("[ ] Milk")
  await expect(bar).toHaveCount(0)
  await stopTyping(page)
  await expect(active).toHaveText("Pages")
  // Ticking off a list doesn't bring up the keyboard, so the bar stays.
  await page.getByTestId("editor").locator('input[type="checkbox"]').focus()
  await expect(bar).toBeVisible()

  // Search is only a search field until you type, and remembers the query when you go back.
  await bar.getByRole("link", { name: "Search" }).click()
  const search = page.getByRole("searchbox", { name: "Search" })
  await expect(search).toBeFocused()
  await expect(active).toHaveText("Search")
  await expect(page.getByRole("main").getByRole("link")).toHaveCount(0)
  await search.fill(title)
  await page.getByTestId("search-results").getByRole("link", { name: title }).click()
  await expect(page.getByLabel("Page title")).toHaveValue(title)
  await page.goBack()
  await expect(search).toHaveValue(title)

  await bar.getByRole("link", { name: "Pages" }).click()
  await expect(active).toHaveText("Pages")
  await bar.getByRole("link", { name: "Home" }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(bar).toBeHidden()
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

test("hold and drag a page on a phone; swiping only scrolls", async ({ page }) => {
  const [a, b] = [unique("Recipes"), unique("Soup")]
  await newPage(page, a)
  await newPage(page, b)
  const tree = await openOverview(page)
  const link = (name: string) => tree.getByRole("link", { name })
  const dragged = page.getByTestId("dragged-page")
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    })
  const middle = async (name: string) => {
    const box = (await link(name).boundingBox())!
    return { x: box.x + 60, y: box.y + box.height / 2 }
  }

  // Moving right away is no drag.
  await link(b).scrollIntoViewIfNeeded()
  let from = await middle(b)
  await touch("touchStart", from.x, from.y)
  await touch("touchMove", from.x, from.y - 30)
  await page.waitForTimeout(600)
  await expect(dragged).toHaveCount(0)
  await touch("touchEnd")

  from = await middle(b)
  await touch("touchStart", from.x, from.y)
  await expect(dragged).toBeVisible()
  await touch("touchMove", from.x, from.y - 15)
  // Tests running at the same time add pages, which can move the rows.
  await expect(async () => {
    const to = await middle(a)
    await touch("touchMove", to.x, to.y)
    await expect(dragged).toContainText(`Into ${a}`, { timeout: 500 })
  }).toPass()
  await touch("touchEnd")
  await expect(dragged).toHaveCount(0)
  await expect(
    tree.getByRole("listitem").filter({ hasText: a }).getByRole("link", { name: b }),
  ).toBeVisible()
  await expect(page).toHaveURL(/\/pages$/)

  // A tap still opens the page.
  await link(b).tap()
  await expect(page.getByLabel("Page title")).toHaveValue(b)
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

  await stopTyping(page)
  await page.getByRole("link", { name: "Search" }).click()
  const search = page.getByRole("searchbox", { name: "Search" })
  await expect(search).toBeFocused()
  // The server indexes after a short debounce.
  await expect(async () => {
    await search.fill("")
    await search.fill(word.slice(4, 14).replace("ö", "o"))
    await expect(
      page.getByTestId("search-results").getByRole("link", { name: new RegExp(title) }),
    ).toBeVisible({
      timeout: 2000,
    })
  }).toPass({ timeout: 20_000 })
  await expect(page.getByTestId("search-results").locator("mark").first()).toBeVisible()
})

test("ticking a checklist item only ticks it: no keyboard, no scrolling", async ({ page }) => {
  await newPage(page, unique("Long list"))
  const editor = page.getByTestId("editor")
  await editor.click()
  await page.keyboard.type("[ ] Item 1")
  for (let i = 2; i <= 40; i++) {
    await page.keyboard.press("Enter")
    await page.keyboard.type(`Item ${i}`)
  }
  // The last edit is at the bottom. Close the keyboard and go back to the top.
  await stopTyping(page)
  await page.evaluate(() => window.scrollTo(0, 0))

  const item = editor.locator('ul[data-type="taskList"] > li').nth(1)
  await item.locator('input[type="checkbox"]').tap()
  await expect(item).toHaveAttribute("data-checked", "true")
  await expect(editor).not.toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)

  await item.locator('input[type="checkbox"]').tap()
  await expect(item).toHaveAttribute("data-checked", "false")
  await expect(editor).not.toBeFocused()
})

test("writing continues from the checklist item you last ticked", async ({ page }) => {
  await newPage(page, unique("Groceries"))
  const editor = page.getByTestId("editor")
  const items = editor.locator('ul[data-type="taskList"] > li')
  await editor.click()
  await page.keyboard.type("[ ] Milk")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Bread")

  // While you're writing, ticking another item doesn't move the cursor.
  await items.nth(0).locator('input[type="checkbox"]').tap()
  await expect(items.nth(0)).toHaveAttribute("data-checked", "true")
  await page.keyboard.type(" rolls")
  await expect(items.nth(1)).toHaveText(/Bread rolls$/)

  await stopTyping(page)
  await items.nth(0).locator('input[type="checkbox"]').tap()
  await expect(items.nth(0)).toHaveAttribute("data-checked", "false")
  await page.getByRole("button", { name: "Bold" }).tap()
  // The cursor is in place a frame after the editor gets focus.
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent))
    .toBe("Milk")
  await page.keyboard.type(" 2 l")
  await expect(items.nth(0).locator("p")).toHaveText("Milk 2 l")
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

test("Home lists pages you opened, and pages others changed since", async ({
  page,
  browser,
}, info) => {
  const title = unique("Pancakes")
  const url = await newPage(page, title)
  await waitForSynced(page)
  await page.goto("/")
  const recent = page.getByTestId("recent").getByRole("link", { name: title })
  const news = page.getByTestId("news").getByRole("link", { name: title })
  await expect(recent).toBeVisible()
  await expect(news).toHaveCount(0)

  const alex = await signedInPage(browser, "alex", info.project.name)
  await alex.page.goto(url)
  await alex.page.getByTestId("editor").click()
  await alex.page.keyboard.type("3 eggs")
  await expect(news).toContainText("by Alex")
  // Your own change isn't news to you.
  await alex.page.goto("/")
  await expect(alex.page.getByTestId("recent").getByRole("link", { name: title })).toBeVisible()
  await expect(alex.page.getByTestId("news").getByRole("link", { name: title })).toHaveCount(0)
  await alex.context.close()

  await news.click()
  await expect(page.getByTestId("editor")).toContainText("3 eggs")
  await page.goto("/")
  await expect(recent).toBeVisible()
  await expect(news).toHaveCount(0)

  // Pinned pages have their own place at the top.
  await recent.click()
  await page.getByRole("button", { name: "Page actions" }).click()
  await page.getByRole("menuitem", { name: "Pin to Home" }).click()
  await page.goto("/")
  await expect(page.getByTestId("pinned").getByRole("link", { name: title })).toBeVisible()
  await expect(recent).toHaveCount(0)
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
  const [, frontMatter, body] = md.split(/^---\n/m)
  expect(frontMatter).toContain(`title: "${title}"\n`)
  expect(frontMatter).toMatch(/^created: \d{4}-\d\d-\d\dT[\d:.]+Z\ncreated_by: ".+"$/m)
  expect(body).toBe(`\n## Week\n\n- [ ] Mjölk\n- [x] Ost\n\nBuy at **ICA**\n`)
})
