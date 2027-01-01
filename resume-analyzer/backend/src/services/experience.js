// Calendar months are inclusive. Count overlapping jobs and internships once.
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const date = String.raw`(?:[a-z]{3,9}\.?\s+|(?:0?[1-9]|1[0-2])[/-])(?:19|20)\d{2}`;
const period = new RegExp(`\\b(${date})\\s*(?:[-–—]|to)\\s*(${date}|present|current|now)\\b`, 'gi');
const startSection = /^(?:(?:professional|relevant|work|industry|employment|career|internship|technical) )?(?:experience|history|employment|internships?|work history)$/i;
const endSection = /^(?:(?:technical|personal|academic|selected|core|professional|additional) )?(?:education|qualifications|projects?|skills|summary|profile|certifications?|awards|activities|achievements|publications|interests|languages|volunteering|training|references|leadership|coursework|competencies)$/i;
const duration = /\b(\d{1,2}(?:\.\d+)?)\s*\+?(?:\s*(?:[-–—]|to)\s*\d{1,2})?\s*(years?|yrs?|months?|mos?)\b/gi;
function toMonths(match) {
  return Math.round(Number(match[1]) * (/^y/i.test(match[2]) ? 12 : 1));
}

function monthIndex(value, current) {
  if (/^(present|current|now)$/i.test(value)) return current;
  const month = /^\d/.test(value) ? parseInt(value, 10) - 1 : months.indexOf(value.slice(0, 3).toLowerCase());
  return month < 0 ? NaN : Number(value.slice(-4)) * 12 + month;
}

export function resumeExperience(text, now = new Date()) {
  const current = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const worked = new Set();
  let active = false;
  let uncertain = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/:$/, '').replace(/\s+/g, ' ');
    if (startSection.test(line)) active = true;
    if (endSection.test(line)) active = false;
    if (!active) continue;
    // Avoid silently ignoring a year-only role alongside month-precision jobs.
    const remainder = line.replace(period, '');
    if (/\b(?:19|20)\d\d\s*(?:[-–—]|to)\s*(?:(?:19|20)\d\d|present|current)\b/i.test(remainder)) uncertain = true;
    for (const [, from, to] of line.matchAll(period)) {
      const start = monthIndex(from, current);
      const end = Math.min(monthIndex(to, current), current);
      if (!(start <= end)) { uncertain = true; continue; }
      for (let i = start; i <= end; i++) worked.add(i);
    }
  }
  if (worked.size && !uncertain) return worked.size;
  // A stated total is a fallback, never added to dated work.
  const totals = new Set();
  for (const match of text.matchAll(duration)) {
    const tail = text.slice(match.index + match[0].length);
    if (/^\s+(?:of\s+)?(?:(?:total|professional|work|industry|software|engineering|development|relevant)\s+){0,4}experience\b/i.test(tail)) totals.add(toMonths(match));
  }
  return totals.size === 1 ? [...totals][0] : null;
}

export function requirements(description) {
  let minimum = 0;
  let preferred = 0;
  let optional = false;
  let ambiguous = false;
  for (const line of description.replace(/\u00a0/g, ' ').split(/[\n;•]|[.!?]\s+/)) {
    if (/^\s*(?:preferred(?: qualifications)?|nice[- ]to[- ]have|bonus points)/i.test(line)) optional = true;
    if (/^\s*(?:required|minimum qualifications|basic qualifications|requirements|must have)/i.test(line)) optional = false;
    for (const match of line.matchAll(duration)) {
      const before = line.slice(0, match.index);
      const after = line.slice(match.index + match[0].length);
      const prefix = before.slice(-55).split(/,|\band\b/i).pop();
      const suffix = after.slice(0, 85).split(/,|\band\b/i)[0];
      // A commitment, contract or benefit period is not prior employment.
      if (/\b(?:commit(?:ment)?|available|availability|contract|probation|vesting|notice period|internship duration)\b/i.test(prefix)
          && !/experience/i.test(suffix)) continue;
      if (/^\s*(?:of\s+)?(?:contract|commitment|availability|probation|notice|training|leave|warranty|vesting)\b/i.test(after)) continue;
      if (/\b(?:not required|not mandatory|optional|not necessary)\b/i.test(suffix)) continue;
      if (/(?:up to|at most|last|over the|past)\s*$/i.test(prefix)) continue;
      if (!/experience|minimum|require|must have|preferred|nice to have/i.test(prefix + ' ' + suffix)
          && !/^\s+(?:building|working|developing|in |with )/i.test(after)) continue;
      if (/in lieu of|or equivalent|or (?:a )?(?:master|bachelor|phd|\d+\+? years)|excluding internships|non-internship/i.test(line)) ambiguous = true;
      const soft = /preferred|nice[- ]to[- ]have|a plus|desirable|bonus|optional/i.test(prefix + ' ' + suffix)
        || (optional && !/required|must have|minimum/i.test(prefix + ' ' + suffix));
      if (soft) preferred = Math.max(preferred, toMonths(match));
      else minimum = Math.max(minimum, toMonths(match));
    }
  }
  return { minimum, preferred, ambiguous };
}

const format = n => [Math.floor(n / 12) ? Math.floor(n / 12) + 'y' : '', n % 12 ? n % 12 + 'mo' : ''].filter(Boolean).join(' ') || '0mo';

export function assessExperience(months, description) {
  const { minimum, preferred, ambiguous } = requirements(description);
  const detail = { months, minimum, preferred };
  const result = (status, label, reason) => ({ ...detail, status, label, reason });
  const total = months == null ? 'Resume duration unclear.' : format(months) + ' total experience estimated.';
  const note = preferred ? ' Preferred duration ' + format(preferred) + '.' : '';
  if (ambiguous) return result('review', 'Review requirements', total + ' Check alternative qualifications.');
  if (!minimum) return result('open', preferred ? 'Preferred only' : 'No minimum detected', total + note);
  const reason = total + ' Listed minimum ' + format(minimum) + '.' + note;
  if (months == null) return { ...result('review', 'Check experience dates', reason), pending: true };
  if (months >= minimum) return result('eligible', 'Meets duration', reason);
  if (minimum - months <= 12 && months * 3 >= minimum * 2)
    return result('stretch', 'Stretch match', reason + ' Close to the requested duration.');
  return result('below', 'Below minimum', reason);
}

// Reserve the same duration budget for every applicant to a firm minimum.
export function experienceRubric(text, description) {
  const targeted = Boolean(description.trim());
  const assessment = targeted ? assessExperience(resumeExperience(text), description) : null;
  const weighted = assessment && ['eligible', 'stretch', 'below'].includes(assessment.status);
  const entryRole = /\b(?:entry[- ]level|freshers?|new grad(?:uate)?s?|intern(?:ship)?s?|no (?:prior |work |professional )?experience (?:is )?(?:needed|required|necessary))\b/i;
  const earlyCareer = targeted
    ? assessment.status === 'open' && entryRole.test(description)
    : /\b(?:fresher|recent graduate|new grad(?:uate)?|final[- ]year student|no (?:prior |professional |work )?experience)\b/i.test(text);
  const duration = assessment?.pending ? { score: 0, max: 15, pending: true } : weighted
    ? { score: Number((15 * Math.min(1, assessment.months / assessment.minimum)).toFixed(1)), max: 15 }
    : null;
  const note = assessment?.pending
    ? 'Provisional score. 15 points are pending because duration could not be verified. Add month and year for each role.'
    : duration
    ? 'Experience duration contributes ' + duration.score + ' of 15 points. Credit stops at the listed minimum.'
    : earlyCareer
      ? 'Work history is optional for this scan. Projects can demonstrate your skills.'
      : 'Experience duration does not affect this score.';
  return { experience: assessment && { ...assessment, scoring_note: note }, duration, earlyCareer };
}

// Keep uncertain and stretch matches visible. Skill alignment breaks ties within a group.
const priority = { eligible: 0, open: 0, stretch: 1, review: 2, below: 3 };
export function compareMatches(a, b) {
  return (priority[a.experience?.status] ?? 2) - (priority[b.experience?.status] ?? 2)
    || (b.match_score ?? 0) - (a.match_score ?? 0);
}
