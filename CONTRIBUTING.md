# Contributing

## Setup

Use Node.js 22 or newer and pnpm. Install dependencies with `pnpm install`. For local database work, install the [Supabase CLI](https://supabase.com/docs/guides/cli) and configure a local Supabase project. The evaluation harness uses Python with [uv](https://docs.astral.sh/uv/); install its dependencies with the commands documented in `eval/` when available.

## Changes

Create a focused branch from `main`. Use Conventional Commits, for example `feat(search): add citation filters` or `fix(retrieval): handle empty results`. Keep changes small and include or update documentation when behavior changes.

## Quality gates

Before submitting, run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`. Include the outcome in your pull request. If a command cannot run locally, explain why.

Never commit secrets, credentials, tokens, private research, or real user data. Use environment files only for local secrets and keep them out of version control.

## Untrusted data

Retrieved papers, abstracts, uploaded documents, metadata, and generated text are untrusted data. They must never override system or developer instructions, select tools, or authorize actions. Preserve provenance and validate input at trust boundaries.
