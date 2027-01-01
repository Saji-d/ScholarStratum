import { readFile } from "node:fs/promises";
import { expect, test } from "./helpers/auth";
import { ragas, saveRagas } from "./helpers/papers";

test("manage, search, filter and export a saved paper", async ({ page, context, makeUser }) => {
  test.setTimeout(60_000);
  const alice = await makeUser("Alice");
  await alice.signIn(context);
  await saveRagas(page);
  await page.goto("/library");

  const paper = page.getByRole("button", { name: ragas });
  const detail = page.getByRole("complementary", { name: "Paper details" });
  const row = page.getByRole("listitem").filter({ has: paper });
  await paper.click();
  const reading = detail.getByRole("button", { name: "Reading", exact: true });
  await reading.click();
  await expect(reading).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await paper.click();
  await expect(reading).toHaveAttribute("aria-pressed", "true");

  await row.getByRole("button", { name: "Bookmark", exact: true }).click();
  await expect(row.getByRole("button", { name: "Remove bookmark" })).toHaveAttribute("aria-pressed", "true");

  const nav = page.getByRole("navigation", { name: "Library", exact: true });
  const collection = nav.getByRole("link", { name: /^Evaluation papers/ });
  const newCollection = nav.getByRole("textbox", { name: "New collection name" });
  await newCollection.fill("Evaluation papers");
  await newCollection.press("Enter");
  await expect(collection).toBeVisible();
  await collection.focus();
  await nav.getByRole("button", { name: "Rename" }).click();
  const collectionName = nav.getByRole("textbox", { name: "Collection name", exact: true });
  await collectionName.fill("Evaluation reading");
  await collectionName.press("Enter");

  const renamed = nav.getByRole("link", { name: /^Evaluation reading/ });
  await expect(renamed).toBeVisible();
  const membership = detail.getByRole("button", { name: /Evaluation reading/ });
  await membership.click();
  await expect(membership).toHaveAttribute("aria-pressed", "true");
  await renamed.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Evaluation reading" })).toBeVisible();
  await expect(paper).toBeVisible();
  await renamed.focus();
  page.once("dialog", (dialog) => dialog.accept());
  await nav.getByRole("button", { name: "Delete" }).click();
  await expect(renamed).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "All papers" })).toBeVisible();

  if (!(await detail.isVisible())) await paper.click();
  const note = "Review the evaluation metrics.";
  await detail.getByRole("textbox", { name: "New note" }).fill(note);
  await detail.getByRole("button", { name: "Add note" }).click();
  const noteRow = detail.getByRole("listitem").filter({ hasText: note });
  await expect(noteRow).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await noteRow.getByRole("button", { name: "Delete" }).click();
  await expect(noteRow).toHaveCount(0);

  const tag = detail.getByRole("combobox", { name: "Add tag" });
  await tag.fill("metrics");
  await tag.press("Enter");
  const removeTag = detail.getByRole("button", { name: "Remove tag metrics" });
  await expect(removeTag).toBeVisible();
  await nav.getByRole("link", { name: /^#metrics/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "#metrics" })).toBeVisible();
  await expect(paper).toBeVisible();
  await nav.getByRole("link", { name: /^All papers/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "All papers" })).toBeVisible();
  if (!(await detail.isVisible())) await paper.click();
  await removeTag.click();
  await expect(removeTag).toHaveCount(0);
  await expect(row.getByText("#metrics")).toHaveCount(0);

  for (const filter of ["Bookmarked", "Reading"]) {
    await nav.getByRole("link", { name: new RegExp(`^${filter} `) }).click();
    await expect(page.getByRole("heading", { level: 1, name: filter })).toBeVisible();
    await expect(paper).toBeVisible();
  }
  const query = page.getByRole("searchbox", { name: "Search your library" });
  await query.fill("zzno-matchzz");
  await query.press("Enter");
  await expect(page.getByText("No papers here")).toBeVisible();
  await expect(paper).toHaveCount(0);
  await query.fill("Ragas");
  await query.press("Enter");
  await expect(paper).toBeVisible();

  await row.getByRole("checkbox", { name: /^Select Ragas/ }).check();
  const exportGroup = page.getByRole("group", { name: "Export 1 selected" });
  for (const [format, marker] of [
    ["BibTeX", "@"],
    ["RIS", "ER  -"],
  ]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportGroup.getByRole("button", { name: format, exact: true }).click(),
    ]);
    const contents = await readFile(await download.path(), "utf8");
    expect(contents).toContain(marker);
    expect(contents).toMatch(/Ragas: Automated Evaluation/i);
  }
});

test("import a guest save into the same browser once", async ({ page, context, makeUser }) => {
  await saveRagas(page);
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Reading list" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove Ragas/i })).toBeVisible();

  const alice = await makeUser("Alice");
  await alice.signIn(context);
  await page.reload();
  const secondTab = await context.newPage();
  await secondTab.goto("/library");
  const repeatImport = secondTab.getByRole("button", { name: "Import 1 into my library" });
  await expect(repeatImport).toBeEnabled();

  await page.getByRole("button", { name: "Import 1 into my library" }).click();
  await expect(page.getByText("Imported 1; 0 skipped.")).toBeVisible();
  const paper = page.getByRole("button", { name: ragas });
  await expect(paper).toHaveCount(1);
  await repeatImport.click();
  await expect(secondTab.getByText("Imported 0; 1 skipped.")).toBeVisible();
  await expect(secondTab.getByRole("button", { name: ragas })).toHaveCount(1);
  await page.reload();
  await expect(page.getByText(/1 already in your library/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Import 0 into my library" })).toBeDisabled();
  await expect(paper).toHaveCount(1);
});
