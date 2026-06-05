import { readFile } from "node:fs/promises";

export async function parseJiraWorkItemsFromSpec(filePath) {
  const markdown = await readFile(filePath, "utf8");
  const epic = parseEpic(markdown);
  const stories = parseStories(markdown);

  if (!epic) {
    throw new Error(`Could not find a proposed Epic in ${filePath}. Expected heading: "### Epic: ..."`);
  }

  if (stories.length === 0) {
    throw new Error(`Could not find proposed Stories in ${filePath}. Expected headings: "### Story: ..."`);
  }

  return { epic, stories };
}

function parseEpic(markdown) {
  const epicSection = sectionAfterHeading(markdown, "## Proposed Epic");
  if (!epicSection) return null;

  const match = epicSection.match(/^### Epic:\s*(.+)$/m);
  if (!match) return null;

  const summary = match[1].trim();
  const afterHeading = epicSection.slice(match.index + match[0].length).trim();
  const description = stripFollowingHeading(afterHeading, 3).trim();

  return {
    summary,
    description
  };
}

function parseStories(markdown) {
  const storySection = sectionAfterHeading(markdown, "## Proposed Stories");
  if (!storySection) return [];

  const chunks = storySection
    .split(/^### Story:\s*/m)
    .slice(1)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  return chunks.map((chunk) => {
    const [summaryLine, ...bodyLines] = chunk.split(/\r?\n/);
    const body = stripFollowingHeading(bodyLines.join("\n"), 2).trim();
    const [userStoryText, acceptanceText = ""] = body.split(/^Acceptance criteria:\s*$/m);

    return {
      summary: summaryLine.trim(),
      userStory: userStoryText.trim(),
      acceptanceCriteria: acceptanceText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith("- "))
        .map((line) => line.slice(2).trim()),
      description: formatStoryDescription(userStoryText.trim(), acceptanceText.trim())
    };
  });
}

function formatStoryDescription(userStory, acceptanceCriteriaMarkdown) {
  return [
    "User story:",
    userStory,
    "",
    "Acceptance criteria:",
    acceptanceCriteriaMarkdown
  ].join("\n");
}

function sectionAfterHeading(markdown, heading) {
  const headingPattern = escapeRegExp(heading);
  const match = markdown.match(new RegExp(`^${headingPattern}\\s*$`, "m"));
  if (!match) return null;

  return stripFollowingHeading(markdown.slice(match.index + match[0].length), 2).trim();
}

function stripFollowingHeading(markdown, level) {
  const nextHeadingPattern = new RegExp(`^#{1,${level}}\\s+`, "m");
  const match = markdown.match(nextHeadingPattern);
  return match ? markdown.slice(0, match.index) : markdown;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
