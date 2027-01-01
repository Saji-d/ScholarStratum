# ScholarStratum retrieval benchmark v3

Frozen on 2027-01-02. The 105 labels in [questions.json](questions.json) have SHA-256
`92c9ef07687312636606aa9331606c2a4d0b0520501c72c3b014cb9718a1c420`.

The corpus contains 10 versioned CC BY 4.0 arXiv PDFs. Five carry over from M2, and five add work on retrieval-augmented generation, attention, cosmic microwave background simulation, and wind forecasting. The additions total 16,733,899 bytes. The [manifest](../corpus/MANIFEST.json) records versions, licenses, and file hashes. [Corpus attribution](../corpus/README.md) lists the authors and source pages. The M2 reader still consumes the original `papers` list. V3 uses that list and `v3Additions`.

## Split policy

Each paper supplies evidence to exactly one split. Each question that needs evidence from multiple papers draws only from papers assigned to that split. Negative questions about a specific paper belong to that paper’s split. The general out-of-scope questions were allocated evenly.

| Split       | Papers                                                      | Use                                             |
| ----------- | ----------------------------------------------------------- | ----------------------------------------------- |
| Dev         | Ragas, ARES, Self-RAG, GraphRAG                             | Experiment with retrieval and inspect failures. |
| Calibration | DARTH, PARK, FusionRAG                                      | Choose parameters and abstention cutoffs.       |
| Holdout     | s4cmb, Cost-Effective Attention, Enforcing tail calibration | Evaluate once after tuning decisions are fixed. |

All three holdout PDFs are new to v3. A later evaluation can index the full ten-paper corpus for retrieval distractors, while excluding holdout queries and evidence labels from tuning. For a document-blind development run, index only the applicable development or calibration papers until the final evaluation. The committed labels are visible to anyone who opens the file.

## Label counts

| Category               |    Dev | Calibration | Holdout |   Total |
| ---------------------- | -----: | ----------: | ------: | ------: |
| Factual                |      9 |           5 |       5 |      19 |
| Technical              |      8 |           6 |       7 |      21 |
| Paraphrase             |      4 |           3 |       4 |      11 |
| Numerical              |      6 |           6 |       4 |      16 |
| Conflicting findings   |      1 |           1 |       1 |       3 |
| Methodology comparison |      2 |           1 |       1 |       4 |
| Multi-document         |      1 |           2 |       1 |       4 |
| Hard negative          |      6 |           6 |       6 |      18 |
| Unanswerable           |      3 |           3 |       3 |       9 |
| **Total**              | **40** |      **33** |  **32** | **105** |

There are 78 answerable labels and 27 negative labels. Each evidence object uses the M2 fields `document`, `pages`, and `snippet`. Page indices are zero-based physical PDF pages. Methodology comparisons and multi-document questions require an array of evidence objects from distinct papers. Negative questions have `gold: null`. Hard negatives ask for plausible but unsupported experiments, settings, or measurements. General unanswerable questions ask about topics outside the corpus.

## Authoring and validation

An agent wrote the questions and selected evidence from the corpus. The labels have had no independent human review. To reduce lexical shortcuts, the agent phrased paraphrases in different terms from the source passage, kept exact quotations in gold labels, and wrote paper-specific hard negatives that share vocabulary with relevant passages. Some factual and numerical questions use paper or method names to specify the experiment. No retrieval results informed question selection.

The conflicting-findings questions cover reversals across metrics or domains documented in the papers. Claims from studies with differing protocols were kept in context. Exact snippets anchor the intended evidence, but other passages may also support an answer. Automated validation checks the labels’ structure, counts, document separation, source hashes, and literal snippets. Semantic sufficiency and absence of evidence for negatives are author judgments.

Run from the repository root:

```sh
pnpm eval:v3:validate
sha256sum eval/v3/questions.json
```

The script runs the application PDF extractor locally and exits nonzero if any gold snippet is absent from a listed page. It does not call a model, score retrieval, write to a database, or update the historical M2 outputs.
