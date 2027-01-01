import { expect, it } from "vitest";
import { runGenerationEval } from "../../../eval/gen/run";

it("runs the deterministic corpus generation eval in CI", async () => {
  const result = await runGenerationEval("deterministic");
  expect(result).toMatchObject({
    cases: 25,
    citationCorrectness: 1,
    unsupportedClaimRate: 0,
    correctAbstentions: 5,
    falseAbstentions: 0,
  });
}, 30_000);
