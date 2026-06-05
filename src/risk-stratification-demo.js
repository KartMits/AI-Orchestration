import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Orchestrator } from "./orchestrator.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "..");
const dataDir = join(projectRoot, "data");
const artifactsDir = join(projectRoot, "artifacts");

const orchestrator = new Orchestrator({
  defaultTimeoutMs: 10_000,
  defaultRetries: 0
});

orchestrator.on("task:start", ({ taskId }) => console.log(`[start] ${taskId}`));
orchestrator.on("task:success", ({ taskId }) => console.log(`[done]  ${taskId}`));
orchestrator.on("task:failure", ({ taskId, error }) => console.error(`[fail]  ${taskId}: ${error.message}`));

orchestrator.task({
  id: "load-fake-tables",
  async run() {
    const [users, hospitalAdmits, wellnessRecords, notes] = await Promise.all([
      readJson("users.json"),
      readJson("hospital-admits.json"),
      readJson("wellness-records.json"),
      readJson("notes.json")
    ]);

    return { users, hospitalAdmits, wellnessRecords, notes };
  }
});

orchestrator.task({
  id: "validate-tables",
  dependsOn: ["load-fake-tables"],
  run({ results }) {
    const tables = results.get("load-fake-tables");
    const memberIds = new Set(tables.users.map((user) => user.memberId));
    const relatedRows = [
      ...tables.hospitalAdmits.map((row) => ["hospital_admits", row.memberId]),
      ...tables.wellnessRecords.map((row) => ["wellness_records", row.memberId]),
      ...tables.notes.map((row) => ["notes", row.memberId])
    ];

    const orphanedRows = relatedRows.filter(([, memberId]) => !memberIds.has(memberId));

    if (orphanedRows.length > 0) {
      throw new Error(`Found rows for unknown members: ${JSON.stringify(orphanedRows)}`);
    }

    return { valid: true, memberCount: memberIds.size };
  }
});

orchestrator.task({
  id: "build-member-profiles",
  dependsOn: ["load-fake-tables", "validate-tables"],
  run({ results }) {
    const { users, hospitalAdmits, wellnessRecords, notes } = results.get("load-fake-tables");
    const admitsByMember = new Map(hospitalAdmits.map((admit) => [admit.memberId, admit]));
    const wellnessByMember = new Map(wellnessRecords.map((record) => [record.memberId, record]));
    const notesByMember = groupBy(notes, "memberId");

    return users.map((user) => ({
      ...user,
      hospitalAdmits: admitsByMember.get(user.memberId) ?? null,
      wellnessRecord: wellnessByMember.get(user.memberId) ?? null,
      notes: notesByMember.get(user.memberId) ?? []
    }));
  }
});

orchestrator.task({
  id: "mock-ai-risk-stratification",
  dependsOn: ["build-member-profiles"],
  run({ results }) {
    const profiles = results.get("build-member-profiles");

    return profiles.map((profile) => {
      const risk = scoreRisk(profile);

      return {
        riskScoreId: `RS-${profile.memberId}`,
        memberId: profile.memberId,
        memberName: `${profile.firstName} ${profile.lastName}`,
        riskLevel: risk.level,
        numericScore: risk.score,
        confidence: risk.confidence,
        rationale: risk.rationale,
        status: "pending_human_review",
        reviewedBy: null,
        reviewedAt: null
      };
    });
  }
});

orchestrator.task({
  id: "simulate-human-review",
  dependsOn: ["mock-ai-risk-stratification"],
  run({ results }) {
    const riskScores = results.get("mock-ai-risk-stratification");

    return riskScores.map((score) => {
      if (score.memberId === "M005") {
        return {
          ...score,
          status: "disapproved",
          humanCorrectedRiskLevel: "High",
          reviewerComment: "Diabetes trend and missed counseling make this higher risk than the model assigned.",
          reviewedBy: "clinical-reviewer-01",
          reviewedAt: new Date().toISOString()
        };
      }

      return {
        ...score,
        status: "approved",
        humanCorrectedRiskLevel: score.riskLevel,
        reviewerComment: "Looks reasonable for demo data.",
        reviewedBy: "clinical-reviewer-01",
        reviewedAt: new Date().toISOString()
      };
    });
  }
});

orchestrator.task({
  id: "write-outputs",
  dependsOn: ["build-member-profiles", "mock-ai-risk-stratification", "simulate-human-review"],
  async run({ results }) {
    await mkdir(artifactsDir, { recursive: true });

    const profiles = results.get("build-member-profiles");
    const riskScores = results.get("mock-ai-risk-stratification");
    const reviewedScores = results.get("simulate-human-review");
    const feedback = reviewedScores
      .filter((score) => score.status === "disapproved")
      .map((score) => ({
        feedbackId: `FB-${score.riskScoreId}`,
        riskScoreId: score.riskScoreId,
        memberId: score.memberId,
        aiRiskLevel: riskScores.find((riskScore) => riskScore.riskScoreId === score.riskScoreId).riskLevel,
        humanCorrectedRiskLevel: score.humanCorrectedRiskLevel,
        reviewerComment: score.reviewerComment,
        createdAt: score.reviewedAt
      }));

    await Promise.all([
      writeJson(join(artifactsDir, "member-risk-profiles.json"), profiles),
      writeJson(join(artifactsDir, "ai-risk-scores.json"), riskScores),
      writeJson(join(artifactsDir, "human-reviewed-risk-scores.json"), reviewedScores),
      writeJson(join(artifactsDir, "feedback-for-learning.json"), feedback)
    ]);

    return {
      profileCount: profiles.length,
      riskScoreCount: riskScores.length,
      approvedCount: reviewedScores.filter((score) => score.status === "approved").length,
      disapprovedCount: feedback.length,
      outputDir: artifactsDir
    };
  }
});

const results = await orchestrator.run();
const summary = results.get("write-outputs");

console.log("\nRisk stratification demo complete:");
console.log(JSON.stringify(summary, null, 2));
console.log("\nOpen the artifacts folder to inspect the generated tables and feedback dataset.");

async function readJson(fileName) {
  const raw = await readFile(join(dataDir, fileName), "utf8");
  return JSON.parse(raw.replace(/^\uFEFF/, ""));
}

async function writeJson(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function groupBy(rows, key) {
  const grouped = new Map();

  for (const row of rows) {
    const groupKey = row[key];
    const group = grouped.get(groupKey) ?? [];
    group.push(row);
    grouped.set(groupKey, group);
  }

  return grouped;
}

function scoreRisk(profile) {
  const admits = profile.hospitalAdmits?.admitCountLast12Months ?? 0;
  const wellnessScore = profile.wellnessRecord?.score ?? "Average";
  const noteText = profile.notes.map((note) => note.noteText.toLowerCase()).join(" ");

  let score = 0;
  const reasons = [];

  if (profile.age >= 75) {
    score += 2;
    reasons.push("age 75 or older");
  } else if (profile.age >= 65) {
    score += 1;
    reasons.push("age 65 or older");
  }

  if (admits >= 3) {
    score += 4;
    reasons.push("three or more admits in the last 12 months");
  } else if (admits >= 1) {
    score += admits + 1;
    reasons.push(`${admits} admit(s) in the last 12 months`);
  }

  if (wellnessScore === "Bad") {
    score += 3;
    reasons.push("bad wellness score");
  } else if (wellnessScore === "Average") {
    score += 1;
    reasons.push("average wellness score");
  }

  const concerningTerms = ["missed", "barriers", "confusion", "oxygen", "trending up"];
  const matchedTerms = concerningTerms.filter((term) => noteText.includes(term));

  if (matchedTerms.length > 0) {
    score += matchedTerms.length;
    reasons.push(`notes mention ${matchedTerms.join(", ")}`);
  }

  const level = score >= 7 ? "High" : score >= 4 ? "Medium" : "Low";
  const confidence = Math.min(0.95, 0.55 + score * 0.05);

  return {
    level,
    score,
    confidence: Number(confidence.toFixed(2)),
    rationale: reasons.length > 0 ? reasons.join("; ") : "no major risk factors found"
  };
}

