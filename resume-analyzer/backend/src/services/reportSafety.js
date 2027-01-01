// A missing target on older records does not necessarily mean the scan was general.
export function scoringMode(target, report) {
  if (target?.trim()) return 'targeted';
  return report?.experience || report?.score_breakdown?.semantic_relevance?.score > 0
    || report?.matched_skills?.length || report?.missing_skills?.length ? 'missing_target' : 'general';
}

export function validScore(value) {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}

// Numerical predictions belong to the measured preview, never to free-form advice.
export function advice(items) {
  if (!Array.isArray(items)) return [];
  return items.filter(item => typeof item === 'string' && item.trim()
    && !/(?:[+-]\s*\d|\d\s*(?:pts?\b|points?\b|\/\s*100)|\b(?:score|ats|improv\w*|boost\w*|increase\w*|gain\w*)\b.*\d)/i.test(item));
}

export function qualityReview(data) {
  if (!Array.isArray(data?.issues)) throw Error('Missing issue list');
  const issues = data.issues.map(item => {
    if (typeof item?.issue !== 'string' || !item.issue.trim()) throw Error('Missing issue description');
    const fields = ['type', 'severity', 'location', 'issue', 'example', 'suggestion'];
    return Object.fromEntries(fields.filter(key => typeof item[key] === 'string').map(key => [key, item[key]]));
  });
  return { issues, overall_assessment: advice([data.overall_assessment])[0] ?? '' };
}
