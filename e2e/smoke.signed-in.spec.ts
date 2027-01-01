import { expect, test } from "./helpers/auth";

test("signed-in pages fit the viewport and label their inputs", async ({ page, context, makeUser }) => {
  const alice = await makeUser("Alice");
  await alice.signIn(context);

  await page.goto("/library");
  await expect(page.getByRole("heading", { level: 1, name: "All papers" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search your library" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "New collection name" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Select all" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0);

  await page.goto("/documents");
  await expect(page.getByRole("button", { name: "Upload PDF" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search query" })).toBeVisible();
  for (const name of ["Semantic", "Keyword baseline", "All ready documents", "Selected documents"]) {
    await expect(page.getByRole("radio", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0);
});

test("anonymous visitors are prompted to sign in and cannot upload", async ({ page, request }) => {
  await page.goto("/documents");
  await expect(page.getByRole("heading", { name: "Sign in to research your PDFs" })).toBeVisible();
  const response = await request.post("/api/documents");
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ error: "auth" });
});
