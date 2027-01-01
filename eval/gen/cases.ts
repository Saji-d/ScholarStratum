import questions from "../questions.json";

// Four answerable questions per paper, plus all five held-out negatives.
const ids = [
  "q02",
  "q03",
  "q05",
  "q06",
  "q09",
  "q10",
  "q12",
  "q14",
  "q16",
  "q17",
  "q19",
  "q21",
  "q23",
  "q24",
  "q26",
  "q28",
  "q30",
  "q31",
  "q33",
  "q34",
  "q41",
  "q42",
  "q43",
  "q44",
  "q45",
];

export const cases = ids.map((id) => {
  const entry = questions.find((question) => question.id === id);
  if (!entry) throw new Error(`Missing corpus question ${id}`);
  return entry;
});
