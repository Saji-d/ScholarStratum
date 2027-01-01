import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/auth";
import { ragas, saveRagas } from "./helpers/papers";

const fixtures = path.resolve("src/lib/documents/fixtures");
const title = "Synthetic PDF paper";
const keyword = "deterministic page attribution";

function documentRow(page: Page, name: string) {
  return page
    .getByRole("region", { name: "Document library" })
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
}

async function upload(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 10_000 }),
    page.getByRole("button", { name: "Upload PDF", exact: true }).click(),
  ]);
  await chooser.setFiles(file);
}

async function search(page: Page, mode: "Semantic" | "Keyword", query: string) {
  const settings = page.getByText("Search settings", { exact: true });
  if (!(await page.getByRole("radio", { name: /^Hybrid/ }).isVisible())) await settings.click();
  await page.getByRole("radio", { name: new RegExp(`^${mode}\\b`) }).check();
  await settings.click();
  await page.getByRole("searchbox", { name: "Search query" }).fill(query);
  const response = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/documents" &&
      response.request().method() === "POST" &&
      Boolean(response.request().headers()["next-action"]),
  );
  await page.getByRole("button", { name: "Find evidence" }).click();
  return response;
}

test("upload, retrieve cited passages, inspect, deduplicate and delete a PDF", async ({ page, context, makeUser }) => {
  test.setTimeout(60_000);
  const alice = await makeUser("Alice");
  await alice.signIn(context);
  await page.goto("/documents");

  const file = path.join(fixtures, "paper.pdf");
  await upload(page, file);
  const row = documentRow(page, title);
  await expect(row.getByText("Ready", { exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("PDF added to your library.", { exact: true })).toBeVisible();
  await expect(page.getByText("PDF uploaded and queued for processing.")).toHaveCount(0);

  await search(page, "Keyword", "sample checks");
  const evidence = page.getByRole("region", { name: /search/i });
  const citation = page.getByRole("button", { name: /Open Synthetic PDF paper, .*pp?\. \d/i }).first();
  await expect(citation).toBeVisible();
  await expect(evidence.locator("mark").first()).toBeVisible();
  await evidence.getByText("Show full passage").first().click();
  await expect(evidence.locator("details[open] p").first()).toBeVisible();
  const passage = (await evidence.locator("details[open] p").first().innerText()).slice(0, 500);

  await page.getByLabel("Search in").selectOption("selected");
  await expect(page.getByRole("button", { name: "Find evidence" })).toBeDisabled();
  await page.getByRole("checkbox", { name: title }).check();
  await expect(page.getByText("1 selected", { exact: true })).toBeVisible();
  await search(page, "Semantic", passage);
  await expect(citation).toBeVisible();
  await citation.click();
  const reader = page.getByRole("region", { name: title, exact: true });
  await expect(reader.getByText(/PDF p\. \d/).first()).toBeVisible();
  await expect(reader.getByText(/Matched passage/)).toBeVisible();
  const pdf = reader.getByRole("link", { name: /Open PDF page/ });
  const href = await pdf.getAttribute("href");
  expect(href).toMatch(/#page=\d+$/);
  const opened = await page.request.get(href!);
  expect(opened.ok()).toBe(true);
  expect(opened.headers()["content-type"]).toContain("application/pdf");
  const previous = reader.getByRole("button", { name: "Previous page" });
  await ((await previous.isEnabled()) ? previous : reader.getByRole("button", { name: "Next page" })).click();
  const pageNumber = Number(href!.split("#page=")[1]);
  const nextPage = pageNumber > 1 ? pageNumber - 1 : pageNumber + 1;
  await expect(pdf).toHaveAttribute("href", new RegExp(`#page=${nextPage}$`));
  await reader.getByRole("button", { name: "Close" }).click();
  await expect(reader).toHaveCount(0);

  await upload(page, file);
  await expect(page.getByText("This PDF is already in your library. Its entry is selected.")).toBeVisible();
  await expect(row).toHaveCount(1);
  await expect(row.getByText("Selected", { exact: true })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: `Delete ${title}` }).click();
  await expect(row).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Find evidence" })).toBeDisabled();
  await expect(row).toHaveCount(0);
});

test("reject a renamed text file and mark a blank PDF as scanned", async ({ page, context, makeUser }) => {
  const alice = await makeUser("Alice");
  await alice.signIn(context);
  await page.goto("/documents");

  await upload(page, path.join(fixtures, "renamed.pdf"));
  await expect(page.getByText("Choose a PDF file.", { exact: true })).toBeVisible();
  await upload(page, path.join(fixtures, "blank.pdf"));
  await expect(page.getByText("Unsupported", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/This looks like a scanned or image-only PDF/)).toBeVisible();
});

test("Bob cannot see Alice's saved paper, PDF or evidence", async ({ page, context, browser, baseURL, makeUser }) => {
  test.setTimeout(60_000);
  const alice = await makeUser("Alice");
  await alice.signIn(context);
  await saveRagas(page);
  await page.goto("/library");
  await expect(page.getByRole("button", { name: ragas })).toBeVisible();

  await page.goto("/documents");
  const aliceUpload = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/documents");
  await upload(page, path.join(fixtures, "paper.pdf"));
  const { documentId: aliceDocument } = await (await aliceUpload).json();
  expect(aliceDocument).toEqual(expect.any(String));
  await expect(documentRow(page, title).getByText("Ready", { exact: true })).toBeVisible({ timeout: 25_000 });

  const bob = await makeUser("Bob");
  const bobContext = await browser.newContext({ baseURL, viewport: page.viewportSize()! });
  try {
    await bob.signIn(bobContext);
    const bobPage = await bobContext.newPage();
    await bobPage.goto("/library");
    await expect(bobPage.getByText("Your library is empty")).toBeVisible();
    await expect(bobPage.getByRole("button", { name: ragas })).toHaveCount(0);

    await bobPage.goto("/documents");
    await expect(bobPage.getByRole("button", { name: "Find evidence" })).toBeDisabled();
    await expect(documentRow(bobPage, title)).toHaveCount(0);

    // A matching PDF of Bob's own makes the search actionable. The equal-length title change preserves PDF offsets.
    const fixture = await readFile(path.join(fixtures, "paper.pdf"), "latin1");
    const bobTitle = "Alternate PDF paper";
    await upload(bobPage, {
      name: "bob.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(fixture.replace(title, bobTitle), "latin1"),
    });
    await expect(documentRow(bobPage, bobTitle).getByText("Ready", { exact: true })).toBeVisible({ timeout: 25_000 });
    const response = await search(bobPage, "Keyword", keyword);
    await expect(bobPage.getByRole("button", { name: /Open Alternate PDF paper/i }).first()).toBeVisible();
    await expect(bobPage.getByRole("button", { name: /Open Synthetic PDF paper/i })).toHaveCount(0);
    // Also check the action response because the UI filters out documents missing from its own library.
    expect(await response.text()).not.toContain(aliceDocument);
  } finally {
    await bobContext.close();
  }
});

test("mobile search and document library can be used independently", async ({ page, context, makeUser }) => {
  const alice = await makeUser("Alice");
  await alice.signIn(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/documents");

  const library = page.getByRole("button", { name: /Document library/ });
  await expect(page.getByRole("searchbox", { name: "Search query" })).toBeInViewport();
  await expect(library).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Upload PDF" })).toBeHidden();
  await library.focus();
  await page.keyboard.press("Enter");
  await expect(library).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Upload PDF" })).toBeVisible();
  await page.keyboard.press("Enter");
  await page.getByText("Search settings", { exact: true }).click();
  await expect(page.getByRole("radio", { name: /^Semantic/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Hybrid/ })).toBeVisible();
});
