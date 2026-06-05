const memberList = document.querySelector("#member-list");
const searchInput = document.querySelector("#member-search");
const profilePanel = document.querySelector("#profile-panel");
const memberButtonTemplate = document.querySelector("#member-button-template");

let members = [];
let selectedMemberId = null;

await loadMembers();

searchInput.addEventListener("input", debounce(async () => {
  await loadMembers(searchInput.value);
}, 180));

async function loadMembers(search = "") {
  members = await api(`/api/members?q=${encodeURIComponent(search)}`);
  renderMemberList();

  if (!selectedMemberId && members.length > 0) {
    await selectMember(members[0].memberId);
  }
}

function renderMemberList() {
  memberList.replaceChildren();

  for (const member of members) {
    const node = memberButtonTemplate.content.cloneNode(true);
    const button = node.querySelector("button");
    button.dataset.memberId = member.memberId;
    button.classList.toggle("active", member.memberId === selectedMemberId);
    node.querySelector(".member-name").textContent = `${member.firstName} ${member.lastName}`;
    node.querySelector(".member-meta").textContent = `${member.memberId} · ${member.planType}`;
    button.addEventListener("click", () => selectMember(member.memberId));
    memberList.append(node);
  }
}

async function selectMember(memberId) {
  selectedMemberId = memberId;
  renderMemberList();
  renderLoading();
  const profile = await api(`/api/members/${memberId}`);
  renderProfile(profile);
}

function renderProfile(profile) {
  const { member, hospitalAdmits, wellnessRecords, notes, riskScores } = profile;
  const latestRisk = riskScores[0];

  profilePanel.className = "profile-panel";
  profilePanel.innerHTML = `
    <section class="profile-header">
      <div>
        <h2>${escapeHtml(member.firstName)} ${escapeHtml(member.lastName)}</h2>
        <div class="muted">${escapeHtml(member.memberId)} · ${escapeHtml(member.planType)}</div>
        <div class="profile-grid">
          ${fact("DOB", member.dateOfBirth)}
          ${fact("Gender", member.gender)}
          ${fact("Phone", member.phone)}
          ${fact("Address", `${member.addressLine1}, ${member.city}, ${member.state} ${member.zipCode}`)}
        </div>
      </div>
      <div class="actions">
        <button class="action-button secondary" id="rescore-button" type="button">Run Risk Score</button>
      </div>
    </section>

    <div class="content-grid">
      <div class="left-column">
        <section class="section-panel">
          <h3>Hospital Admits</h3>
          ${renderAdmits(hospitalAdmits)}
        </section>
        <section class="section-panel">
          <h3>Wellness Records</h3>
          ${renderWellness(wellnessRecords)}
        </section>
        <section class="section-panel">
          <h3>Notes</h3>
          ${renderNotes(notes)}
        </section>
      </div>
      <section class="section-panel">
        <h3>Risk Stratification</h3>
        ${latestRisk ? renderRisk(latestRisk) : "<p>No risk score yet.</p>"}
      </section>
    </div>
  `;

  document.querySelector("#rescore-button").addEventListener("click", async () => {
    const updated = await api(`/api/members/${member.memberId}/risk-score`, { method: "POST" });
    renderProfile(updated);
  });

  document.querySelector("#approve-button")?.addEventListener("click", () => submitReview(latestRisk.riskScoreId, "approved"));
  document.querySelector("#disapprove-button")?.addEventListener("click", () => submitReview(latestRisk.riskScoreId, "disapproved"));
}

function renderLoading() {
  profilePanel.className = "profile-panel empty-state";
  profilePanel.innerHTML = "<h2>Loading member</h2><p>Retrieving profile and risk data.</p>";
}

function renderAdmits(admits) {
  if (admits.length === 0) return "<p class=\"muted\">No hospital admits recorded.</p>";

  return `
    <table class="data-table">
      <thead><tr><th>Date</th><th>Discharge</th><th>Diagnosis</th><th>Facility</th></tr></thead>
      <tbody>
        ${admits.map((admit) => `
          <tr>
            <td>${escapeHtml(admit.admitDate)}</td>
            <td>${escapeHtml(admit.dischargeDate)}</td>
            <td>${escapeHtml(admit.diagnosisCategory)}</td>
            <td>${escapeHtml(admit.facilityName)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderWellness(records) {
  if (records.length === 0) return "<p class=\"muted\">No wellness records recorded.</p>";

  return `
    <table class="data-table">
      <thead><tr><th>Date</th><th>Score</th><th>Source</th></tr></thead>
      <tbody>
        ${records.map((record) => `
          <tr>
            <td>${escapeHtml(record.recordedAt)}</td>
            <td><span class="badge ${record.score.toLowerCase()}">${escapeHtml(record.score)}</span></td>
            <td>${escapeHtml(record.source)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderNotes(notes) {
  if (notes.length === 0) return "<p class=\"muted\">No notes recorded.</p>";

  return `
    <div class="note-list">
      ${notes.map((note) => `
        <div class="note-item">
          <strong>${escapeHtml(note.createdAt)}</strong>
          <p>${escapeHtml(note.noteText)}</p>
        </div>
      `).join("")}
    </div>
  `;
}

function renderRisk(risk) {
  const statusLabel = risk.status.replaceAll("_", " ");
  const disabled = risk.status !== "pending_human_review" ? "disabled" : "";
  const selectedRiskLevel = risk.humanCorrectedRiskLevel ?? risk.riskLevel;
  const reviewerName = risk.reviewedBy ?? "demo-reviewer";
  const reviewerComment = risk.reviewerComment ?? "";

  return `
    <div class="risk-card">
      <div class="risk-topline">
        <span class="badge ${risk.riskLevel.toLowerCase()}">${escapeHtml(risk.riskLevel)}</span>
        <span class="badge ${risk.status}">${escapeHtml(statusLabel)}</span>
      </div>
      <div class="profile-grid">
        ${fact("Numeric score", risk.numericScore)}
        ${fact("Confidence", `${Math.round(risk.confidence * 100)}%`)}
        ${fact("Created", new Date(risk.createdAt).toLocaleString())}
        ${fact("Corrected", risk.humanCorrectedRiskLevel ?? "None")}
      </div>
      <p>${escapeHtml(risk.rationale)}</p>
      ${renderReviewSummary(risk)}
      <div class="review-form">
        <div class="form-row">
          <select id="corrected-risk-level" ${disabled}>
            ${riskLevelOption("Low", selectedRiskLevel)}
            ${riskLevelOption("Medium", selectedRiskLevel)}
            ${riskLevelOption("High", selectedRiskLevel)}
          </select>
          <input id="reviewed-by" class="search-input" placeholder="Reviewer" value="${escapeHtml(reviewerName)}" ${disabled}>
        </div>
        <textarea id="reviewer-comment" rows="4" placeholder="Reviewer comment" ${disabled}>${escapeHtml(reviewerComment)}</textarea>
        <div class="actions">
          <button class="action-button" id="approve-button" type="button" ${disabled}>Approve</button>
          <button class="action-button danger" id="disapprove-button" type="button" ${disabled}>Disapprove</button>
        </div>
      </div>
    </div>
  `;
}

function renderReviewSummary(risk) {
  if (risk.status === "pending_human_review") {
    return "";
  }

  return `
    <div class="review-summary">
      <div class="review-summary-header">
        <strong>Human review</strong>
        <span>${escapeHtml(risk.reviewedAt ? new Date(risk.reviewedAt).toLocaleString() : "Reviewed")}</span>
      </div>
      <div class="review-summary-grid">
        ${fact("Reviewer", risk.reviewedBy ?? "Unknown")}
        ${fact("Decision", risk.status.replaceAll("_", " "))}
        ${fact("Corrected risk", risk.humanCorrectedRiskLevel ?? risk.riskLevel)}
      </div>
      <div class="review-comment">
        <span>Comment</span>
        <p>${escapeHtml(risk.reviewerComment || "No reviewer comment captured.")}</p>
      </div>
    </div>
  `;
}

function riskLevelOption(level, selectedRiskLevel) {
  const selected = level === selectedRiskLevel ? " selected" : "";
  return `<option value="${level}"${selected}>${level}</option>`;
}

async function submitReview(riskScoreId, status) {
  const humanCorrectedRiskLevel = document.querySelector("#corrected-risk-level").value;
  const reviewerComment = document.querySelector("#reviewer-comment").value;
  const reviewedBy = document.querySelector("#reviewed-by").value;
  const updated = await api(`/api/risk-scores/${riskScoreId}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, humanCorrectedRiskLevel, reviewerComment, reviewedBy })
  });
  renderProfile(updated);
}

async function api(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed: ${response.status}`);
  }
  return response.json();
}

function fact(label, value) {
  return `<div class="fact"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#039;");
}

function debounce(callback, wait) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => callback(...args), wait);
  };
}
