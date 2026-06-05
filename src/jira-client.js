export class JiraClient {
  constructor({ baseUrl, email, apiToken }) {
    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.email = email;
    this.apiToken = apiToken;
  }

  async createIssue(issue) {
    const response = await fetch(`${this.baseUrl}/rest/api/3/issue`, {
      method: "POST",
      headers: {
        "Authorization": `Basic ${Buffer.from(`${this.email}:${this.apiToken}`).toString("base64")}`,
        "Accept": "application/json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(issue)
    });

    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(`Jira create issue failed (${response.status}): ${JSON.stringify(body)}`);
    }

    return body;
  }
}

export function toAdfDocument(text) {
  return {
    type: "doc",
    version: 1,
    content: text
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => ({
        type: "paragraph",
        content: [{ type: "text", text: line }]
      }))
  };
}

function normalizeBaseUrl(baseUrl) {
  return baseUrl.replace(/\/+$/, "");
}
