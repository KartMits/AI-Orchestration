# Simple Orchestration Layer

A tiny, dependency-free Node.js orchestration layer for running local workflows with:

- Task registration
- Dependency ordering
- Circular dependency detection
- Retries
- Per-task timeouts
- Lifecycle events
- Shared results between tasks

## Requirements

- Node.js 24 or newer

## Run

```powershell
cd outputs/simple-orchestration-layer
node src/example.js
```

You can also run the syntax check:

```powershell
npm.cmd run check
```

`npm.cmd` is used on Windows if PowerShell script execution blocks `npm`.

## Basic Usage

```js
import { Orchestrator } from "./src/orchestrator.js";

const orchestrator = new Orchestrator({
  defaultTimeoutMs: 10_000,
  defaultRetries: 1
});

orchestrator
  .task({
    id: "fetch-account",
    async run({ input }) {
      return { id: input.accountId };
    }
  })
  .task({
    id: "send-report",
    dependsOn: ["fetch-account"],
    async run({ results }) {
      const account = results.get("fetch-account");
      return `Report sent for ${account.id}`;
    }
  });

const results = await orchestrator.run({ accountId: "acct_123" });
console.log(results.get("send-report"));
```

## Where To Extend

- Add parallel execution for tasks whose dependencies are already complete.
- Add persistence if workflows need resumability.
- Add queue integration if tasks should run across multiple workers.
- Add OpenTelemetry spans if this becomes production infrastructure.

Keep task functions small, idempotent where possible, and explicit about external side effects.

## End-to-End Risk Stratification Demo

This demo creates fake healthcare-style tables, joins them into member risk profiles, runs a mock AI risk scorer, simulates human review, and saves disapproved scores as feedback for later model or prompt improvement.

Run it from the project folder:

```powershell
npm.cmd run demo:risk
```

Input tables live in `data/`:

- `users.json`
- `hospital-admits.json`
- `wellness-records.json`
- `notes.json`

Generated outputs are written to `artifacts/`:

- `member-risk-profiles.json`
- `ai-risk-scores.json`
- `human-reviewed-risk-scores.json`
- `feedback-for-learning.json`

The scoring step is intentionally a deterministic mock AI. That keeps the demo local, repeatable, and safe. Later, you can replace `scoreRisk()` in `src/risk-stratification-demo.js` with a real model call while keeping the rest of the orchestration flow intact.

## SQLite + UI App

This version adds a local SQLite database, a small Node.js API, and a browser UI for reviewing synthetic members and risk stratification scores.

Run it from the project folder:

```powershell
npm.cmd run app
```

Then open:

```text
http://localhost:3000
```

The app lets you:

- Search synthetic members
- View demographics and address details
- View hospital admits
- View wellness records
- View contextual notes
- Review the latest AI/mock risk score
- Approve or disapprove the score
- Capture disapproved scores in `risk_score_feedback`

The SQLite file is created at:

```text
data/risk-stratification.sqlite
```

## Create Jira Epic And Stories

This project can create a Jira Epic and child Stories for the risk stratification functionality discussed in this prototype.

1. Copy `.env.example` to `.env`.
2. Fill in your Atlassian/Jira values:

```env
JIRA_BASE_URL=https://your-company.atlassian.net
JIRA_EMAIL=you@example.com
JIRA_API_TOKEN=your_atlassian_api_token
JIRA_PROJECT_KEY=PROJ
JIRA_CREATE_EPIC=true
JIRA_EPIC_ISSUE_TYPE=Epic
JIRA_STORY_ISSUE_TYPE=Story
JIRA_EPIC_SUMMARY=AI-assisted risk stratification review prototype
```

If you already have an Epic, set this instead of creating a new one:

```env
JIRA_CREATE_EPIC=false
JIRA_EXISTING_EPIC_KEY=PROJ-123
```

3. Run:

```powershell
npm.cmd run jira:create-stories
```

The script creates the Epic from `src/jira-stories.js`, then creates child Stories beneath that Epic using Jira's parent relationship. Keep `.env` private; it is ignored by Git.

