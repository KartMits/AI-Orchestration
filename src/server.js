import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Orchestrator } from "./orchestrator.js";
import {
  getActiveLearnedRiskSignals,
  getMemberProfile,
  getMembers,
  insertRiskScore,
  openDatabase,
  reviewRiskScore
} from "./database.js";
import { scoreRisk } from "./risk-scoring.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "..");
const publicDir = join(projectRoot, "public");
const port = Number(process.env.PORT ?? 3000);
const db = await openDatabase();

await seedInitialRiskScores();

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);

    if (url.pathname === "/api/members" && request.method === "GET") {
      return sendJson(response, 200, getMembers(db, url.searchParams.get("q") ?? ""));
    }

    if (url.pathname === "/api/learned-risk-signals" && request.method === "GET") {
      return sendJson(response, 200, getActiveLearnedRiskSignals(db));
    }

    const memberMatch = url.pathname.match(/^\/api\/members\/([^/]+)$/);
    if (memberMatch && request.method === "GET") {
      const profile = getMemberProfile(db, memberMatch[1]);
      return profile ? sendJson(response, 200, profile) : sendJson(response, 404, { error: "Member not found" });
    }

    const scoreMatch = url.pathname.match(/^\/api\/members\/([^/]+)\/risk-score$/);
    if (scoreMatch && request.method === "POST") {
      const profile = getMemberProfile(db, scoreMatch[1]);
      if (!profile) return sendJson(response, 404, { error: "Member not found" });

      await createRiskScore(profile);
      return sendJson(response, 201, getMemberProfile(db, scoreMatch[1]));
    }

    const reviewMatch = url.pathname.match(/^\/api\/risk-scores\/([^/]+)\/review$/);
    if (reviewMatch && request.method === "POST") {
      const body = await readJsonBody(request);
      const validationError = validateReview(body);
      if (validationError) return sendJson(response, 400, { error: validationError });

      const updatedProfile = reviewRiskScore(db, reviewMatch[1], body);
      return updatedProfile ? sendJson(response, 200, updatedProfile) : sendJson(response, 404, { error: "Risk score not found" });
    }

    return serveStatic(url.pathname, response);
  } catch (error) {
    console.error(error);
    return sendJson(response, 500, { error: "Unexpected server error" });
  }
});

server.listen(port, () => {
  console.log(`Risk stratification app running at http://localhost:${port}`);
});

async function seedInitialRiskScores() {
  for (const member of getMembers(db)) {
    const profile = getMemberProfile(db, member.memberId);
    if (profile.riskScores.length === 0) {
      await createRiskScore(profile);
    }
  }
}

async function createRiskScore(profile) {
  const orchestrator = new Orchestrator({ defaultTimeoutMs: 5_000 });

  orchestrator.task({
    id: "build-risk-context",
    run() {
      return profile;
    }
  });

  orchestrator.task({
    id: "score-risk",
    dependsOn: ["build-risk-context"],
    run({ results }) {
      const context = results.get("build-risk-context");
      const learnedSignals = getActiveLearnedRiskSignals(db);
      return {
        riskScoreId: `RS-${context.member.memberId}-${randomUUID().slice(0, 8)}`,
        memberId: context.member.memberId,
        ...scoreRisk(context, learnedSignals)
      };
    }
  });

  const results = await orchestrator.run();
  const riskScore = results.get("score-risk");
  insertRiskScore(db, riskScore);
  return riskScore;
}

function validateReview(body) {
  if (!body || typeof body !== "object") return "Review body is required.";
  if (!["approved", "disapproved"].includes(body.status)) return "Review status must be approved or disapproved.";
  if (body.status === "disapproved" && !["Low", "Medium", "High"].includes(body.humanCorrectedRiskLevel)) {
    return "A corrected risk level is required when disapproving.";
  }
  if (body.status === "disapproved" && !body.reviewerComment?.trim()) {
    return "A reviewer comment is required when disapproving.";
  }

  body.reviewedBy = body.reviewedBy?.trim() || "demo-reviewer";
  body.reviewerComment = body.reviewerComment?.trim() || "Approved for demo.";
  return null;
}

async function readJsonBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function serveStatic(pathname, response) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const normalized = safePath.replace(/^\/+/, "");
  if (normalized.includes("..")) return sendJson(response, 400, { error: "Invalid path" });

  try {
    const file = await readFile(join(publicDir, normalized));
    response.writeHead(200, { "Content-Type": contentType(normalized) });
    response.end(file);
  } catch {
    sendJson(response, 404, { error: "Not found" });
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(value, null, 2));
}

function contentType(fileName) {
  return {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8"
  }[extname(fileName)] ?? "application/octet-stream";
}
