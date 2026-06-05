import { JiraClient, toAdfDocument } from "./jira-client.js";
import { loadDotEnv } from "./env.js";
import { parseJiraWorkItemsFromSpec } from "./spec-parser.js";

loadDotEnv();

const config = loadConfig();
const { epic, stories } = await parseJiraWorkItemsFromSpec(config.specPath);

if (config.dryRun) {
  console.log(`Dry run from ${config.specPath}`);
  console.log(`Epic: ${epic.summary}`);
  console.log("");
  stories.forEach((story, index) => {
    console.log(`${index + 1}. ${story.summary}`);
    console.log(`   ${story.userStory}`);
    console.log(`   Acceptance criteria: ${story.acceptanceCriteria.length}`);
  });
  process.exit(0);
}

const client = new JiraClient(config);
let epicKey = config.existingEpicKey;

if (config.createEpic && !epicKey) {
  console.log(`Creating Jira epic in project ${config.projectKey}...`);
  const createdEpic = await client.createIssue({
    fields: {
      project: { key: config.projectKey },
      summary: config.epicSummary || epic.summary,
      description: toAdfDocument(config.epicDescription || epic.description),
      issuetype: { name: config.epicIssueType }
    }
  });

  epicKey = createdEpic.key;
  console.log(`Created epic ${epicKey}: ${config.epicSummary || epic.summary}`);
}

console.log(`Creating ${stories.length} Jira ${config.storyIssueType} issues in project ${config.projectKey}...`);

for (const story of stories) {
  const fields = {
    project: { key: config.projectKey },
    summary: story.summary,
    description: toAdfDocument(story.description),
    issuetype: { name: config.storyIssueType }
  };

  if (epicKey) {
    fields.parent = { key: epicKey };
  }

  const issue = {
    fields
  };

  const created = await client.createIssue(issue);
  const parentText = epicKey ? ` under ${epicKey}` : "";
  console.log(`Created ${created.key}${parentText}: ${story.summary}`);
}

function loadConfig() {
  const dryRun = process.argv.includes("--dry-run");
  const required = {
    baseUrl: process.env.JIRA_BASE_URL,
    email: process.env.JIRA_EMAIL,
    apiToken: process.env.JIRA_API_TOKEN,
    projectKey: process.env.JIRA_PROJECT_KEY
  };

  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (!dryRun && missing.length > 0) {
    throw new Error(`Missing Jira environment variables: ${missing.join(", ")}`);
  }

  if (!dryRun) {
    validateNoPlaceholders(required);
  }

  return {
    ...required,
    specPath: process.env.JIRA_SPEC_PATH || "docs/risk-stratification-spec.md",
    dryRun,
    createEpic: process.env.JIRA_CREATE_EPIC !== "false",
    epicIssueType: process.env.JIRA_EPIC_ISSUE_TYPE || "Epic",
    storyIssueType: process.env.JIRA_STORY_ISSUE_TYPE || process.env.JIRA_ISSUE_TYPE || "Story",
    epicSummary: process.env.JIRA_EPIC_SUMMARY,
    epicDescription: process.env.JIRA_EPIC_DESCRIPTION,
    existingEpicKey: process.env.JIRA_EXISTING_EPIC_KEY
  };
}

function validateNoPlaceholders(config) {
  const placeholders = [
    ["JIRA_BASE_URL", config.baseUrl, "https://your-company.atlassian.net"],
    ["JIRA_EMAIL", config.email, "you@example.com"],
    ["JIRA_API_TOKEN", config.apiToken, "your_atlassian_api_token"],
    ["JIRA_PROJECT_KEY", config.projectKey, "PROJ"]
  ];

  const invalid = placeholders
    .filter(([, actual, placeholder]) => actual === placeholder)
    .map(([name]) => name);

  if (invalid.length > 0) {
    throw new Error(`Replace placeholder Jira values in .env before creating issues: ${invalid.join(", ")}`);
  }
}
