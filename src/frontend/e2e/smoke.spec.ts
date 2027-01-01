import { expect, test } from "@playwright/test"
import { openOverview, STATE } from "./helpers"

test.describe("signed out", () => {
  test("shows the sign-in screen and the manifest", async ({ page, request }) => {
    await page.goto("/")
    await expect(page.getByRole("heading", { name: "Sign in to cnotes" })).toBeVisible()
    const manifest = await (await request.get("/manifest.webmanifest")).json()
    expect(manifest).toMatchObject({ name: "cnotes", display: "standalone", start_url: "/" })
  })

  test("rejects a wrong password", async ({ page }) => {
    await page.goto("/")
    await page.getByLabel("Username").fill("sara")
    await page.getByLabel("Password").fill("not the password")
    await page.getByRole("button", { name: "Continue" }).click()
    await expect(page.getByRole("alert")).toHaveText("Wrong username or password")
  })
})

test.describe("signed in", () => {
  test.use({ storageState: STATE.sara })

  test("home loads without errors and navigation works", async ({ page }) => {
    const errors: string[] = []
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text())
    })
    page.on("pageerror", (err) => errors.push(err.message))

    await page.goto("/")
    await expect(page.getByRole("heading", { name: "Pinned" })).toBeVisible()
    await expect(page.getByTestId("sync-status")).toHaveAttribute("data-state", "synced")

    await openOverview(page)
    await page.getByRole("link", { name: "Settings" }).click()
    await expect(page.getByText("Signed in as Sara (sara)")).toBeVisible()
    await page.getByRole("link", { name: "About cnotes" }).click()
    await expect(page.getByRole("link", { name: "Source code" })).toHaveAttribute(
      "href",
      "https://github.com/cedernaes/cnotes",
    )

    // Deep link straight into a route.
    await page.goto("/archived")
    await expect(page.getByRole("heading", { name: "Archived pages" })).toBeVisible()
    // CSP violations, hydration errors and failed requests show up here.
    expect(errors).toEqual([])
  })
})
