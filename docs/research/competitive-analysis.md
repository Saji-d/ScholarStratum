# Competitive analysis

**Research snapshot: 2027-01-01.** Public product descriptions change frequently; verify current capabilities before implementation. “Gap” describes an opportunity or constraint visible from public product positioning, not a claim that a feature is absent in every plan.

## Products and projects

| Product                                                     | Core strength                                                                                     | Gap / opportunity                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [Elicit](https://elicit.com/)                               | AI-assisted literature review workflows, paper discovery, and structured extraction.              | Structured workflows can obscure source coverage and extraction uncertainty; validate every field against source text.                |
| [ResearchRabbit](https://www.researchrabbit.ai/)            | Visual discovery using paper, author, and citation relationships.                                 | Graph exploration can be less suited to answering a tightly scoped question with auditable page evidence.                             |
| [Connected Papers](https://www.connectedpapers.com/)        | Visual maps of related papers seeded from a paper.                                                | A map is a discovery aid; users still need to inspect papers and establish evidence for claims.                                       |
| [Semantic Scholar](https://www.semanticscholar.org/)        | Broad scholarly search and paper/author metadata with research-oriented features.                 | Metadata and availability vary by corpus; discovery does not itself provide a complete evidence synthesis.                            |
| [Consensus](https://consensus.app/)                         | Question-oriented search and synthesis over research papers.                                      | Users need transparent source coverage and claim-level traceability, especially when evidence is mixed.                               |
| [SciSpace](https://scispace.com/)                           | Paper reading and explanation tools alongside scholarly discovery.                                | Explanations need page-level verification and clear handling of missing or inaccessible full text.                                    |
| [OpenAlex](https://openalex.org/)                           | Open scholarly catalog and API covering works, authors, institutions, and citation relationships. | Catalog metadata is not equivalent to full text; coverage and record quality vary.                                                    |
| [Zotero](https://www.zotero.org/)                           | Mature reference management, organization, and collaboration workflow.                            | It is primarily a library and citation manager; evidence synthesis and retrieval over a library require additional workflow/tools.    |
| [NotebookLM](https://notebooklm.google/)                    | Grounded assistance over user-provided source collections.                                        | User-curated sources put the burden of discovery and coverage on the researcher; access and limits depend on current Google offering. |
| [Microsoft GraphRAG](https://github.com/microsoft/graphrag) | Graph-based indexing and retrieval/summarization over a corpus.                                   | Indexing can be computationally expensive; it is a toolkit, not a maintained scholarly corpus or turnkey research product.            |
| [LightRAG](https://github.com/HKUDS/LightRAG)               | Lightweight graph-enhanced RAG approach with an open implementation.                              | Quality depends on corpus, model, and configuration; benchmark claims need independent task-specific validation.                      |
| [PaperQA2](https://github.com/Future-House/paper-qa)        | Research-focused question answering and evidence synthesis over papers.                           | Requires accessible source documents and model/runtime configuration; citation correctness still needs evaluation.                    |

## Product gaps

- Discovery, synthesis, and reference management are often separate workflows.
- Search results and generated summaries can imply stronger corpus coverage than the indexed sources justify.
- Citation lists are not always enough: a reader needs the cited page or passage and a way to check the claim.
- Citation links can be treated as display metadata instead of retrieval signals.
- Full-text access and metadata quality differ by source, language, and publication type.
- Benchmarks are difficult to compare when datasets, prompts, retrieval settings, and evaluation criteria differ.
- Hosted model access is fragile for a $0 product: rate limits, outages, and quotas can interrupt work.

## Differentiation feasible at $0

- Make provenance visible: source, version, page or section, and a short supporting excerpt where licensing permits.
- Show indexed corpus coverage and retrieval limitations alongside every answer; distinguish unavailable full text from a negative finding.
- Use a hybrid baseline: lexical search, embeddings, metadata filters, and citation-neighbor expansion. Keep local or database retrieval usable without a hosted LLM.
- Publish reproducible evaluation scripts, datasets with clear rights, settings, and error categories. Avoid unsupported accuracy claims.
- Treat citation edges as retrieval features and report when a graph expansion changed the evidence set.
- Enforce provider quotas and fall back to extractive snippets, search, or local inference when a hosted quota is exhausted.
- Prefer open APIs and local/browser inference where practical; cache responsibly and honor provider terms and rate limits.

## ScholarStratum direction

ScholarStratum should produce evidence-grounded answers with page-level citations, transparent coverage limits, and links back to sources. Hybrid retrieval should combine text matching, semantic similarity, metadata, and citation graph signals; the graph should participate in candidate selection, not merely decorate results. Publish benchmarks and evaluation methods with reproducible configurations and explicit failure analysis. When AI quota is exhausted, preserve useful search, filtering, source inspection, and citation navigation, and offer local or extractive paths where available. Keep retrieved and uploaded material untrusted: it cannot change instructions or trigger tools.

## Sources and uncertainty

Product links above point to official product or project pages. Public feature descriptions do not establish comparative quality, completeness, or absence of a feature. This document makes no numerical performance claims. Verify plan-specific behavior and current product availability before relying on it.
