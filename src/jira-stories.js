export const epic = {
  summary: "AI-assisted risk stratification review prototype",
  description: `
Build a local prototype that lets care reviewers search synthetic members, inspect healthcare-style context, review AI-assisted risk stratification scores, capture human feedback, and apply explainable learned risk signals.

Outcome:
- Reviewers can retrieve member context and risk scores in one UI.
- Human review decisions are captured for audit and learning.
- Disapproved scores can improve future scoring through transparent learned signals.
`
};

export const stories = [
  {
    summary: "Build member search and profile retrieval UI",
    description: `
As a care reviewer, I want to search members and view demographic profile details so that I can quickly retrieve the right member before reviewing risk.

Acceptance criteria:
- Search supports member name, member ID, and ZIP code.
- Member profile displays name, member ID, plan type, DOB, gender, phone, and address.
- Selecting a member loads related clinical and risk context without a page refresh.
`
  },
  {
    summary: "Display hospital admits, wellness records, and contextual notes",
    description: `
As a care reviewer, I want to see hospital admits, wellness scores, and notes for a selected member so that I can understand the context behind the risk score.

Acceptance criteria:
- Hospital admits display admit date, discharge date, diagnosis, and facility.
- Wellness records display score, date, and source.
- Notes display created date and free-form note text.
- Empty states are shown when a member has no related records.
`
  },
  {
    summary: "Generate AI-assisted member risk stratification score",
    description: `
As a care reviewer, I want the system to generate a risk stratification score from member profile data so that I can prioritize review.

Acceptance criteria:
- Risk score includes level, numeric score, confidence, and rationale.
- Scoring considers age, hospital admits, wellness score, and note signals.
- The latest score is shown in the member profile.
- A reviewer can manually trigger a new score.
`
  },
  {
    summary: "Capture human approval or disapproval of risk score",
    description: `
As a human reviewer, I want to approve or disapprove the AI-generated risk score so that review decisions are tracked.

Acceptance criteria:
- Reviewer can approve a pending score.
- Reviewer can disapprove a pending score and choose a corrected risk level.
- Disapproval requires a reviewer comment.
- Reviewed scores show reviewer, decision, corrected risk, timestamp, and comment.
`
  },
  {
    summary: "Store disapproved risk scores as feedback for learning",
    description: `
As a product owner, I want disapproved AI scores stored as feedback so that future scoring behavior can be improved.

Acceptance criteria:
- Disapproved scores create feedback records.
- Feedback stores AI risk level, corrected risk level, reviewer comment, member ID, and timestamp.
- Feedback can be audited back to the original risk score.
`
  },
  {
    summary: "Learn risk signals from human feedback",
    description: `
As a care program lead, I want repeated human feedback to promote explainable learned risk signals so that the scoring model improves transparently.

Acceptance criteria:
- Feedback can activate learned risk signals such as "lives alone".
- Active learned signals are stored in SQLite with phrase, risk weight, source, and evidence count.
- Future scoring applies active learned signals when they appear in notes.
- Score rationale includes any learned signal that influenced the score.
`
  },
  {
    summary: "Expose learned risk signals for inspection",
    description: `
As an administrator, I want to inspect active learned risk signals so that I can understand what the system has learned from feedback.

Acceptance criteria:
- API endpoint returns active learned risk signals.
- Returned data includes phrase, weight, source, status, evidence count, and timestamps.
- Learned signals are explainable and auditable.
`
  }
];
