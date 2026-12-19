# AI development workflow

This document defines how AI tools collaborate on САДИБА without creating competing implementations or losing project context.

## Source of truth

Read these sources in this order before planning work:

1. `docs/VISION.md` — owner-approved product direction.
2. `DECISIONS.md` — accepted decisions and explicit constraints. Check the newest entries before proposing a change.
3. `AUDIT.md` — actual implementation boundaries and known gaps.
4. `docs/ROADMAP-v2.md` and `ROADMAP.md` — current sequence and dependencies.
5. `PROGRESS.md` — what is actually complete, in progress, or unverified.
6. The relevant source files, tests, data catalogs, and GitHub issue for the current task.

If documents conflict, do not silently choose. Report the conflict and follow the owner-approved vision and newest accepted decision; ask the owner when a product decision is required.

## Roles

### GPT-6 — technical director and orchestrator
- Converts the vision and audit into small, testable tasks.
- Checks dependencies, architecture, data provenance, simulation invariants, and scope.
- Reviews Copilot's implementation and independent Grok findings.
- Maintains task order and asks the owner only for product decisions, credentials, destructive actions, or other high-impact approvals.

### GitHub Copilot — sole implementation agent
- Owns code changes for an assigned task.
- Works on a task branch and opens a pull request; never commits directly to `main`.
- Implements only the issue's stated scope and acceptance criteria.
- Runs the required checks and reports exact commands/results.
- Updates relevant documentation and `PROGRESS.md` when implementation status changes.

### Grok — independent reviewer and research challenger
- Reviews the task brief, relevant architecture, proposed formulas, assumptions, and PR diff.
- Looks for missing edge cases, unrealistic agricultural/economic assumptions, performance risks, and contradictions.
- Returns findings with severity, evidence, and suggested tests.
- Does not edit the repository or implement the same task as Copilot.
- Until a supported, secured API integration is explicitly configured, Grok review is a manual hand-off using the prompt template below.

### GitHub Actions — repeatable quality gate
- Runs typecheck, lint, tests, and production build for pull requests.
- A green workflow is necessary but does not replace product, simulation, data-source, or visual review.

## Standard task loop

1. GPT checks the source-of-truth documents and current code; it does not create duplicate audits.
2. GPT creates or refines one GitHub issue with scope, non-goals, dependencies, acceptance criteria, and tests.
3. Copilot implements that issue on a dedicated branch and opens a PR.
4. GitHub Actions runs the CI workflow.
5. Grok independently reviews the brief and PR diff when the task affects simulation rules, agronomy, economy, world data, architecture, or performance.
6. GPT checks the diff, CI results, tests, documentation, data provenance, save compatibility, and Grok findings.
7. Copilot addresses accepted review findings in the same PR.
8. The owner approves high-impact product decisions and the final merge. Do not auto-merge.

## Mandatory engineering rules

- One independently reviewable task per PR; avoid broad rewrites and unrelated refactors.
- Never change `main` directly. Do not merge a PR or enable auto-merge without the owner's explicit approval.
- Preserve current gameplay and save compatibility unless the issue explicitly authorizes a versioned migration.
- Simulation rules belong in `src/core`; UI presents state and dispatches commands. Do not duplicate business rules in UI.
- Keep deterministic simulation behavior and test repeatability, resource balances, reservations, and event ordering.
- No resource, worker, machine, route, crop yield, market price, or geographic fact may appear from nowhere.
- Every factual numeric agronomic/economic input needs a source and date, or an explicit `ASSUMPTION` marker with rationale.
- Do not present synthetic parcel data as cadastral truth.
- Preserve the map-first, management-only game: no player avatar, walking, or manual driving.
- Preserve Ukrainian player-facing text, phone and desktop parity, lazy loading, and current accessibility/performance checks.
- Do not add politics or achievements features; follow the owner-approved `docs/VISION.md` and newest decisions.
- Do not alter tests, thresholds, timeouts, or skip tests merely to obtain a green run.
- Do not commit secrets, tokens, API keys, private datasets, or personal information. The repository is public. Use secured GitHub Actions secrets only when an owner-approved integration actually needs them.

## Required checks

For every code PR, run:

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

For UI, map, startup, or farming-loop changes, also follow `.github/copilot-instructions.md` and the relevant visual/e2e checklist. Record any check that could not run as **not verified**, never as passed.

## Grok review hand-off

Copy the following prompt to Grok and include only the relevant issue, source files, and PR diff. Do not paste credentials or secrets.

> You are the independent technical and domain reviewer for the Ukrainian agricultural strategy simulator САДИБА. Do not implement code and do not rewrite the project. Review the supplied product vision, accepted decisions, audit excerpts, task acceptance criteria, and PR diff. Identify contradictions, missing edge cases, unrealistic agronomic/economic assumptions, resource-conservation violations, determinism/save-migration risks, scalability/performance risks, and missing tests. Separate confirmed defects from hypotheses. For every finding provide severity (critical/high/medium/low), exact file/section evidence, impact, and a concrete test or correction. Do not invent real-world data or sources. If a parameter lacks evidence, recommend marking it ASSUMPTION. Return a concise review report and an explicit verdict: approve, approve with notes, or request changes.

## Resumability

After each completed task, update the existing `PROGRESS.md` and the relevant roadmap entry. Record:
- issue and PR links;
- changed systems and files;
- checks actually run and their results;
- checks not run and why;
- remaining blockers and the exact next task.

At the start of a new session, resume from open issues, open PRs, CI status, and `PROGRESS.md`. Do not repeat completed audits unless new code or evidence materially changes the conclusions.

## Automation boundary

CI and routine read-only reviews may run automatically. Code changes are made by Copilot in PRs. Merges, destructive operations, changes to game direction, external paid services, account permissions, and secrets require owner approval. A chat session cannot guarantee an unattended, never-ending agent process; use GitHub issues, branches, PRs, CI, and the progress log as durable checkpoints.
