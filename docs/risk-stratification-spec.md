# AI-Assisted Risk Stratification Review Prototype

## Overview

Build a local prototype that helps care reviewers retrieve synthetic member information, inspect healthcare-style context, review AI-assisted risk stratification scores, approve or disapprove those scores, and use reviewer feedback to improve future scoring through transparent learned risk signals.

This prototype uses synthetic data only. If adapted for real healthcare data, it must add privacy, security, access control, audit logging, and compliance controls before production use.

## Goals

- Provide a searchable member review UI.
- Store member, admit, wellness, note, risk score, and feedback data in SQLite.
- Generate an explainable AI-assisted risk score for each member.
- Let a human reviewer approve or disapprove a generated score.
- Capture disapproved scores as feedback.
- Use feedback to activate explainable learned risk signals.
- Create Jira Epics and Stories from documented requirements.

## Non-Goals

- Production clinical decision support.
- Real PHI/PII handling.
- Automatic model retraining without human governance.
- HIPAA-ready security controls.
- Distributed workers or queue-based orchestration.

## Primary Users

### Care Reviewer

Reviews member risk scores, investigates member context, and approves or disapproves AI-generated recommendations.

### Care Program Lead

Reviews feedback patterns and learned signals to understand how scoring behavior is changing over time.

### Product or Delivery Lead

Uses the requirements to create Jira Epics and Stories for planning and tracking.

## Data Model

### Members

Stores all members in the system.

Fields:

- `member_id`
- `first_name`
- `last_name`
- `date_of_birth`
- `gender`
- `address_line1`
- `city`
- `state`
- `zip_code`
- `phone`
- `plan_type`

### Hospital Admits

Tracks hospital admissions for each member.

Fields:

- `admit_id`
- `member_id`
- `admit_date`
- `discharge_date`
- `diagnosis_category`
- `facility_name`

### Wellness Records

Tracks wellness scores for each member.

Fields:

- `wellness_id`
- `member_id`
- `score`: `Good`, `Average`, or `Bad`
- `recorded_at`
- `source`

### Notes

Stores free-form contextual notes about members.

Fields:

- `note_id`
- `member_id`
- `created_at`
- `note_text`

### Risk Scores

Stores AI-assisted risk stratification scores and human review results.

Fields:

- `risk_score_id`
- `member_id`
- `risk_level`: `Low`, `Medium`, or `High`
- `numeric_score`
- `confidence`
- `rationale`
- `status`: `pending_human_review`, `approved`, or `disapproved`
- `human_corrected_risk_level`
- `reviewer_comment`
- `reviewed_by`
- `reviewed_at`
- `created_at`

### Risk Score Feedback

Stores disapproved scores for future learning and audit.

Fields:

- `feedback_id`
- `risk_score_id`
- `member_id`
- `ai_risk_level`
- `human_corrected_risk_level`
- `reviewer_comment`
- `created_at`

### Learned Risk Signals

Stores explainable signals learned from human feedback.

Fields:

- `signal_id`
- `phrase`
- `risk_weight`
- `source`
- `status`
- `evidence_count`
- `last_feedback_id`
- `created_at`
- `updated_at`

Example:

- Phrase: `lives alone`
- Weight: `+2`
- Source: `human_feedback`
- Status: `active`

## Core Workflow

1. Reviewer opens the local web app.
2. Reviewer searches for a member.
3. Reviewer selects a member from the list.
4. App displays demographics, address, plan, hospital admits, wellness records, and notes.
5. App displays the latest AI-assisted risk score.
6. Reviewer approves the score or disapproves it with a corrected risk level and comment.
7. Disapproved scores are stored as feedback.
8. Feedback can activate learned risk signals.
9. Future scoring applies active learned risk signals and cites them in the rationale.

## AI-Assisted Scoring

The current prototype uses a deterministic mock scorer, not a live LLM or trained ML model.

Scoring currently considers:

- Member age
- Number of hospital admits
- Wellness score
- Known note terms such as `missed`, `barriers`, `confusion`, `oxygen`, and `trending up`
- Active learned risk signals such as `lives alone`

The score output includes:

- Risk level
- Numeric score
- Confidence
- Rationale

## Human Review

Reviewers can approve or disapprove pending scores.

If approving:

- The system records reviewer, timestamp, comment, and approval status.
- Corrected risk level remains equal to the AI-generated risk level.

If disapproving:

- Reviewer must choose a corrected risk level.
- Reviewer must enter a comment.
- The system stores the review on the risk score.
- The system creates a feedback record.

Reviewed scores should display:

- Decision
- Reviewer
- Reviewed timestamp
- Corrected risk level
- Reviewer comment

## Learning Behavior

The system does not automatically retrain a model.

Instead, it uses transparent, feedback-aware rule learning:

1. Reviewer disapproves an AI score.
2. Reviewer corrects the score to `High`.
3. Reviewer comment and member notes are scanned for known candidate learning phrases.
4. If a phrase such as `lives alone` is found, the system activates a learned risk signal.
5. Future scoring checks notes for active learned risk signals.
6. If a learned signal is found, the score increases by the signal weight.
7. The rationale cites the learned signal.

Example:

Original score:

- Risk level: `Medium`
- Numeric score: `6`
- Rationale includes: `notes mention missed`

Human correction:

- Corrected risk: `High`
- Comment: `bumping it to high as she lives alone`

Learned signal:

- Phrase: `lives alone`
- Weight: `+2`

Future score:

- Risk level: `High`
- Numeric score: `8`
- Rationale includes: `learned signal(s): lives alone (+2)`

## User Interface Requirements

### Member Search

The UI must allow searching by:

- Member name
- Member ID
- ZIP code

### Member Profile

The UI must display:

- Member name
- Member ID
- Plan type
- Date of birth
- Gender
- Phone
- Address

### Context Panels

The UI must display:

- Hospital admits
- Wellness records
- Notes

### Risk Stratification Panel

The UI must display:

- Risk level
- Numeric score
- Confidence
- Rationale
- Status
- Corrected risk level
- Human review summary after review

### Review Controls

The UI must allow:

- Approving a pending risk score
- Disapproving a pending risk score
- Selecting corrected risk level
- Entering reviewer name
- Entering reviewer comment

## API Requirements

### List Members

Endpoint:

```text
GET /api/members
```

Supports optional search query.

### Get Member Profile

Endpoint:

```text
GET /api/members/:memberId
```

Returns member, admits, wellness records, notes, and risk scores.

### Create New Risk Score

Endpoint:

```text
POST /api/members/:memberId/risk-score
```

Creates a new pending risk score for the member.

### Review Risk Score

Endpoint:

```text
POST /api/risk-scores/:riskScoreId/review
```

Captures approval or disapproval.

### List Learned Risk Signals

Endpoint:

```text
GET /api/learned-risk-signals
```

Returns active learned risk signals.

## Jira Requirements

The project should support creating Jira planning items from requirements.

Desired workflow:

1. Requirements are written in Markdown.
2. Jira Epic and Stories are generated from structured sections.
3. Jira API creates the Epic.
4. Jira API creates child Stories under the Epic.

Current implementation:

- Jira issue creation is implemented in Node.js.
- Jira credentials are read from `.env`.
- Markdown requirements are the source of truth.
- `src/spec-parser.js` parses the `## Proposed Epic` and `## Proposed Stories` sections from this file.
- `src/create-jira-stories.js` creates the Epic and child Stories through the Jira REST API.
- `npm.cmd run jira:preview` previews the parsed Epic and Stories without creating Jira issues.
- `npm.cmd run jira:create-stories` creates Jira issues using `.env` credentials.

Created Jira issues:

- `SCRUM-5`: AI-assisted Risk Stratification
- `SCRUM-6`: Build member search and profile retrieval UI
- `SCRUM-7`: Display hospital admits, wellness records, and contextual notes
- `SCRUM-8`: Generate AI-assisted member risk stratification score
- `SCRUM-9`: Capture human approval or disapproval of risk score
- `SCRUM-10`: Store disapproved risk scores as feedback for learning
- `SCRUM-11`: Learn risk signals from human feedback
- `SCRUM-12`: Expose learned risk signals for inspection

## Proposed Epic

### Epic: AI-assisted risk stratification review prototype

Build a local prototype that lets care reviewers search synthetic members, inspect healthcare-style context, review AI-assisted risk stratification scores, capture human feedback, and apply explainable learned risk signals.

## Proposed Stories

### Story: Build member search and profile retrieval UI

As a care reviewer, I want to search members and view demographic profile details so that I can quickly retrieve the right member before reviewing risk.

Acceptance criteria:

- Search supports member name, member ID, and ZIP code.
- Member profile displays name, member ID, plan type, DOB, gender, phone, and address.
- Selecting a member loads related clinical and risk context without a page refresh.

### Story: Display hospital admits, wellness records, and contextual notes

As a care reviewer, I want to see hospital admits, wellness scores, and notes for a selected member so that I can understand the context behind the risk score.

Acceptance criteria:

- Hospital admits display admit date, discharge date, diagnosis, and facility.
- Wellness records display score, date, and source.
- Notes display created date and free-form note text.
- Empty states are shown when a member has no related records.

### Story: Generate AI-assisted member risk stratification score

As a care reviewer, I want the system to generate a risk stratification score from member profile data so that I can prioritize review.

Acceptance criteria:

- Risk score includes level, numeric score, confidence, and rationale.
- Scoring considers age, hospital admits, wellness score, and note signals.
- The latest score is shown in the member profile.
- A reviewer can manually trigger a new score.

### Story: Capture human approval or disapproval of risk score

As a human reviewer, I want to approve or disapprove the AI-generated risk score so that review decisions are tracked.

Acceptance criteria:

- Reviewer can approve a pending score.
- Reviewer can disapprove a pending score and choose a corrected risk level.
- Disapproval requires a reviewer comment.
- Reviewed scores show reviewer, decision, corrected risk, timestamp, and comment.

### Story: Store disapproved risk scores as feedback for learning

As a product owner, I want disapproved AI scores stored as feedback so that future scoring behavior can be improved.

Acceptance criteria:

- Disapproved scores create feedback records.
- Feedback stores AI risk level, corrected risk level, reviewer comment, member ID, and timestamp.
- Feedback can be audited back to the original risk score.

### Story: Learn risk signals from human feedback

As a care program lead, I want repeated human feedback to promote explainable learned risk signals so that the scoring model improves transparently.

Acceptance criteria:

- Feedback can activate learned risk signals such as `lives alone`.
- Active learned signals are stored in SQLite with phrase, risk weight, source, and evidence count.
- Future scoring applies active learned signals when they appear in notes.
- Score rationale includes any learned signal that influenced the score.

### Story: Expose learned risk signals for inspection

As an administrator, I want to inspect active learned risk signals so that I can understand what the system has learned from feedback.

Acceptance criteria:

- API endpoint returns active learned risk signals.
- Returned data includes phrase, weight, source, status, evidence count, and timestamps.
- Learned signals are explainable and auditable.

## Future Enhancements

- Parse this Markdown spec directly into Jira Epic and Stories.
- Add a learned signal admin UI.
- Add explicit approve/inactivate controls for learned signals.
- Add audit history for all human review and learning actions.
- Add authentication and role-based access.
- Add CSV import/export.
- Add real LLM scoring with prompt and response auditing.
- Add OpenTelemetry or structured logging for scoring workflows.
- Add production database support such as PostgreSQL.
