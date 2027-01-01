const ragasWork = {
  id: "https://openalex.org/W4387156782",
  doi: "https://doi.org/10.48550/arxiv.2309.15217",
  title: "Ragas: Automated Evaluation of Retrieval Augmented Generation",
  publication_year: 2023,
  authorships: [
    { author: { display_name: "Shahul Es", orcid: null } },
    { author: { display_name: "Jithin James", orcid: null } },
    { author: { display_name: "Luis Espinosa-Anke", orcid: null } },
    { author: { display_name: "Steven Schockaert", orcid: null } },
  ],
  primary_location: { source: { display_name: "ORCA Online Research @Cardiff (Cardiff University)" } },
  best_oa_location: {
    landing_page_url: "https://orca.cardiff.ac.uk/id/eprint/166780",
    pdf_url: "https://orca.cardiff.ac.uk/id/eprint/166780/1/_EACL_2024__demo_RAGAs-2.pdf",
    license: null,
  },
  open_access: { is_oa: true, oa_url: "https://orca.cardiff.ac.uk/id/eprint/166780/1/_EACL_2024__demo_RAGAs-2.pdf" },
  cited_by_count: 1004,
  abstract_inverted_index: { We: [0], introduce: [1], RAGAS: [2], for: [3], "evaluation.": [4] },
  topics: [{ display_name: "Retrieval augmented generation" }],
  ids: { doi: "https://doi.org/10.48550/arXiv.2309.15217", arxiv: "https://arxiv.org/abs/2309.15217" },
};
const longWork = {
  ...ragasWork,
  id: "https://openalex.org/W999999001",
  doi: "https://doi.org/10.5555/long-title-fixture",
  title:
    "A Very Long Research Title About Retrieval Systems, Evaluation Methods, and the Challenges of Reliable Generation Across Multiple Domains",
  publication_year: 2023,
  authorships: [
    "Alexandria Remarkably-Long-Surname Researcher",
    "Morgan Another-Extremely-Lengthy-Name",
    "Taylor Extended-Author-Name",
  ].map((display_name) => ({ author: { display_name } })),
  ids: { doi: "https://doi.org/10.5555/long-title-fixture" },
};
const topicWorks = [ragasWork, longWork];
export { topicWorks, ragasWork };
