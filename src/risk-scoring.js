export function scoreRisk(profile, learnedSignals = []) {
  const admits = profile.hospitalAdmits.length;
  const latestWellness = profile.wellnessRecords[0]?.score ?? "Average";
  const noteText = profile.notes.map((note) => note.noteText.toLowerCase()).join(" ");
  const age = calculateAge(profile.member.dateOfBirth);

  let score = 0;
  const reasons = [];

  if (age >= 75) {
    score += 2;
    reasons.push("age 75 or older");
  } else if (age >= 65) {
    score += 1;
    reasons.push("age 65 or older");
  }

  if (admits >= 3) {
    score += 4;
    reasons.push("three or more admits recorded");
  } else if (admits >= 1) {
    score += admits + 1;
    reasons.push(`${admits} hospital admit(s) recorded`);
  }

  if (latestWellness === "Bad") {
    score += 3;
    reasons.push("bad wellness score");
  } else if (latestWellness === "Average") {
    score += 1;
    reasons.push("average wellness score");
  }

  const concerningTerms = ["missed", "barriers", "confusion", "oxygen", "trending up"];
  const matchedTerms = concerningTerms.filter((term) => noteText.includes(term));

  if (matchedTerms.length > 0) {
    score += matchedTerms.length;
    reasons.push(`notes mention ${matchedTerms.join(", ")}`);
  }

  const matchedLearnedSignals = learnedSignals.filter((signal) => noteText.includes(signal.phrase.toLowerCase()));

  for (const signal of matchedLearnedSignals) {
    score += signal.riskWeight;
  }

  if (matchedLearnedSignals.length > 0) {
    reasons.push(
      `learned signal(s): ${matchedLearnedSignals
        .map((signal) => `${signal.phrase} (+${signal.riskWeight})`)
        .join(", ")}`
    );
  }

  return {
    riskLevel: score >= 7 ? "High" : score >= 4 ? "Medium" : "Low",
    numericScore: score,
    confidence: Number(Math.min(0.95, 0.55 + score * 0.05).toFixed(2)),
    rationale: reasons.length > 0 ? reasons.join("; ") : "no major risk factors found"
  };
}

function calculateAge(dateOfBirth) {
  const birthDate = new Date(`${dateOfBirth}T00:00:00`);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDelta = today.getMonth() - birthDate.getMonth();

  if (monthDelta < 0 || (monthDelta === 0 && today.getDate() < birthDate.getDate())) {
    age -= 1;
  }

  return age;
}
