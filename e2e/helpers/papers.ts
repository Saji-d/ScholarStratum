import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

export const ragas = /^Ragas: Automated Evaluation/i;

export async function saveRagas(page: Page) {
  await page.goto("/search?q=ragas");
  await expect(page.getByText("Ranking final")).toBeVisible();
  const card = page.getByRole("article").filter({ has: page.getByRole("button", { name: ragas }) });
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card.getByRole("button", { name: "Saved", exact: true })).toBeEnabled();
}
