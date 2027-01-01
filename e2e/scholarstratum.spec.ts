import { expect, test } from "@playwright/test";

test("discovery merges duplicate records and shows source status", async ({ page }) => {
  await page.goto("/search?q=ragas");
  await expect(page.getByText("Ranking final")).toBeVisible();
  await expect(page.getByText(/OpenAlex ·/)).toBeVisible();
  await expect(page.getByText(/arXiv ·/)).toBeVisible();
  const matches = page.getByRole("article").filter({ hasText: "RAGAS: Automated Evaluation" });
  await expect(matches).toHaveCount(1);
  await expect(matches.getByText("OpenAlex", { exact: true }).first()).toBeVisible();
  await expect(matches.getByText("arXiv", { exact: true }).first()).toBeVisible();
});

test("DOI lookup presents exact match", async ({ page }) => {
  await page.goto("/search?q=10.48550%2FarXiv.2309.15217");
  await expect(page.getByRole("heading", { name: "Exact match" })).toBeVisible();
});

test("filters round trip through URL", async ({ page }) => {
  await page.goto("/search?q=ragas");
  await page.getByLabel("From year").fill("2023");
  await page.getByLabel("To year").fill("2024");
  await page.getByLabel("Open access only").check();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/from=2023/);
  await expect(page).toHaveURL(/to=2024/);
  await expect(page).toHaveURL(/oa=1/);
});

test("provider failure preserves available results", async ({ page }) => {
  await page.goto("/search?q=zzfailarxivzz");
  await expect(page.getByText(/arXiv · failed/)).toBeVisible();
  await expect(page.getByText("Ranking final")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(2);
});

test("detail panel responds to viewport and Escape", async ({ page, isMobile }) => {
  await page.goto("/search?q=ragas");
  const title = page.getByRole("button", { name: /Ragas: Automated Evaluation/i }).first();
  if (!isMobile) {
    await expect(
      page.getByLabel("Paper details").getByRole("heading", { name: /Ragas: Automated Evaluation/i }),
    ).toBeVisible();
    await expect(title).not.toBeFocused();
  }
  await title.click();
  if (isMobile) {
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(title).toBeFocused();
  } else {
    await expect(page.getByLabel("Paper details")).toContainText("Abstract");
  }
});

test("guest reading list add, remove, clear and exports", async ({ page }) => {
  await page.goto("/search?q=ragas");
  const card = page.getByRole("article").filter({ hasText: "RAGAS: Automated Evaluation" }).first();
  await card.getByRole("button", { name: "Save" }).click();
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Reading list" })).toBeVisible();
  await expect(page.getByText("RAGAS: Automated Evaluation", { exact: false }).first()).toBeVisible();
  const bib = page.waitForEvent("download");
  await page.getByRole("button", { name: "BibTeX" }).click();
  expect((await (await bib).createReadStream()).readable).toBeTruthy();
  const ris = page.waitForEvent("download");
  await page.getByRole("button", { name: "RIS" }).click();
  expect((await (await ris).createReadStream()).readable).toBeTruthy();
  await page.getByRole("button", { name: /Remove Ragas/i }).click();
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
});

test("theme persists after reload", async ({ page }) => {
  await page.goto("/");
  const root = page.locator("html");
  const before = await root.getAttribute("data-theme");
  await page.getByRole("button", { name: /Switch to/ }).click();
  const after = await root.getAttribute("data-theme");
  expect(after).not.toBe(before);
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", after!);
});

test("responsive navigation has no horizontal overflow", async ({ page }) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ["/", "/search?q=ragas", "/library", "/sign-in", "/documents"]) {
      await page.goto(path);
      expect(
        await page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth),
        `${width}px ${path}`,
      ).toBe(true);
    }
  }
});

test("sign-in explains unavailable providers", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByText(/being set up for this deployment/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Google|GitHub/ })).toHaveCount(0);
});

test("private library headers and safe callback redirect", async ({ request, page }) => {
  const response = await request.get("/library");
  expect(response.headers()["cache-control"]).toMatch(/private.*no-store/);
  await page.goto("/auth/callback?next=%2F%2Fevil.com");
  await expect(page).not.toHaveURL(/evil\.com/);
});

test("main pages have one h1 and skip link focuses main", async ({ page }) => {
  for (const path of ["/", "/search?q=ragas", "/library", "/sign-in", "/documents"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toHaveCount(1);
    const skip = page.getByRole("link", { name: /skip to content/i });
    await skip.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
  }
});

test("paper citations are grouped behind Cite", async ({ page }) => {
  await page.goto("/search?q=ragas");
  const card = page.locator("[data-final-results] article").first();
  await expect(card.getByRole("link", { name: /^Read / })).toBeVisible();
  await expect(card.getByRole("link", { name: "Download RIS" })).toBeHidden();
  await card.getByText("Cite", { exact: true }).click();
  await expect(card.getByRole("button", { name: "Copy BibTeX" })).toBeVisible();
  const download = page.waitForEvent("download");
  await card.getByRole("link", { name: "Download RIS" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.ris$/);
});
