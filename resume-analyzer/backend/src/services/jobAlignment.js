import { canonicalSkills } from './skillAliases.js';
// Compare whole skill names, preserving meaningful punctuation (C++, C#, Node.js).
const normalize = canonicalSkills;
function containsTerm(text, term) {
  const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(?:^|[^\\p{L}\\p{N}+#])' + literal + '(?![\\p{L}\\p{N}+#])', 'iu').test(text);
}

const restApi = /\b(?:restful|rest[- ](?:apis?|services?|endpoints?|architecture)|apis? (?:using |with )?rest)\b/i;
const genericWords = new Set(['senior', 'junior', 'lead', 'remote', 'full', 'time', 'part', 'staff', 'principal', 'freelance', 'contract', 'with', 'and', 'the']);

export function jobAlignment(job, candidateSkills, candidateText) {
  const resume = normalize(candidateText);
  const skills = new Set(candidateSkills.map(normalize));
  const title = normalize(job.title || '');
  const technicalRest = restApi.test(title + ' ' + (job.description || ''));
  const tags = [...new Set((job.tags || []).map(normalize))].filter(tag =>
    tag && (tag !== 'rest' || technicalRest));
  if (!tags.length) {
    return { match_score: null, skills_matched: [], skills_missing: [],
      match_note: 'Not enough reliable job tags to estimate a match.' };
  }

  const matched = [];
  const missing = [];
  for (const tag of tags) {
    const found = tag === 'rest' || tag === 'rest api'
      ? skills.has('rest api') || restApi.test(resume)
      : skills.has(tag) || (tag.length > 1 && containsTerm(resume, tag));
    (found ? matched : missing).push(tag);
  }

  const words = [...new Set(title.match(/[\p{L}\p{N}+#]+/gu) || [])]
    .filter(word => word.length >= 3 && !genericWords.has(word));
  const titleRatio = words.length ? words.filter(word => containsTerm(resume, word)).length / words.length : 0;
  // A lone tag is weak evidence. No minimum score or free points for absent terms.
  const tagWeight = tags.length === 1 ? 35 : 75;
  return {
    match_score: Math.round(tagWeight * matched.length / tags.length + 25 * titleRatio),
    skills_matched: matched.slice(0, 6),
    skills_missing: missing.slice(0, 5),
    match_note: tags.length === 1 ? 'Limited evidence. Only one job tag was available.' : null,
  };
}
