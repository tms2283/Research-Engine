/** The same sentences for the empty desk and the agent prompt. */
export const FIRST_RUN_CONTRACT =
  "Current fact-checks may send a sanitized user question to public web search; local passages and learned state are not sent as search queries. Sending private source text to model providers requires allow_configured_providers and approval. Native scientific methods need structured input.";

export const GUIDED_CONTRACT = "Guided: propose; question-only current web checks are allowed, but do not ingest sources, change learned state, or send private passages to external providers without approval.";

export const DESK_DISCLAIMER =
  "This is not legal, medical, or financial advice. A citation trail can be incomplete.";
