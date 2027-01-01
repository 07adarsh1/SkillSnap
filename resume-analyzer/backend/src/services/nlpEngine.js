import { assessExperience, resumeExperience } from './experience.js';
import { COMMON_SKILLS } from '../utils/skillsDb.js';
import { embeddingService } from './embeddings.js';

export class NLPService {
  constructor() {
    this.skills = Array.from(COMMON_SKILLS).map((s) => s.trim().toLowerCase());
    this.requiredSections = ['summary', 'experience', 'education', 'skills', 'projects'];
    this.criticalSections = ['experience', 'skills', 'education'];
    this.actionVerbs = new Set([
      'built', 'led', 'managed', 'designed', 'developed', 'implemented', 'optimized',
      'improved', 'launched', 'scaled', 'automated', 'delivered', 'created', 'reduced',
      'increased', 'spearheaded', 'architected', 'achieved',
    ]);
  }

  tokenize(text = '') {
    // Keep punctuation inside Node.js and C++, drop sentence punctuation.
    return new Set(text.toLowerCase().match(/[a-z0-9+#]+(?:[.-][a-z0-9+#]+)*/g) || []);
  }

  extractSkills(text = '') {
    // Never promote arbitrary lines (names, headings, job titles) to skills.
    const terms = this.tokenize(text);
    const normalized = text.toLowerCase().replace(/\s+/g, ' ');
    return [...new Set(this.skills.filter(skill => {
      if (!/[ /]/.test(skill)) return terms.has(skill);
      const literal = skill.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
      return new RegExp('\\b' + literal + '\\b').test(normalized);
    }))].sort();
  }

  scoreSections(resumeText = '') {
    const text = resumeText.toLowerCase();
    const found = [];
    const missing = [];

    const sectionAliases = {
      summary: ['summary', 'professional summary', 'profile', 'about', 'objective', 'about me'],
      experience: ['experience', 'work experience', 'employment', 'work history', 'professional experience', 'internship'],
      education: ['education', 'academic', 'academics', 'qualification', 'qualifications', 'degree', 'university', 'college'],
      skills: ['skills', 'technical skills', 'core competencies', 'competencies', 'technologies', 'tools', 'expertise'],
      projects: ['projects', 'personal projects', 'academic projects', 'key projects', 'portfolio', 'work samples'],
    };

    for (const [sectionKey, aliases] of Object.entries(sectionAliases)) {
      const pattern = new RegExp(`\\b(${aliases.map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
      if (pattern.test(text)) {
        found.push(sectionKey);
      } else {
        missing.push(sectionKey);
      }
    }

    const sectionScore = (found.length / Object.keys(sectionAliases).length) * 20;
    return { sectionScore, missingSections: missing, foundSections: found };
  }

  scoreImpactSignals(resumeText = '') {
    const text = resumeText.toLowerCase();
    const tokens = this.tokenize(text);

    // Bare numbers, dates and tenure do not demonstrate measurable outcomes.
    const metricRegex = /(?:[$€£₹]\s*\d[\d,]*(?:\.\d+)?[kmb]?\b|\b\d[\d,]*(?:\.\d+)?(?:\s*%(?!\w)|\+?\s*(?:users|clients|customers|projects|features|engineers|members|downloads|stars|requests|tps|ms|fps|sales|revenue)\b))/gi;
    const metricCount = (text.match(metricRegex) || []).length;

    let verbCount = 0;
    for (const token of tokens) {
      if (this.actionVerbs.has(token)) {
        verbCount++;
      }
    }

    const metricsComponent = (Math.min(metricCount, 6) / 6) * 6;
    const verbsComponent = (Math.min(verbCount, 6) / 6) * 4;
    return { impactScore: metricsComponent + verbsComponent, metricCount, verbCount };
  }

  scoreFormatting(resumeText = '') {
    const text = resumeText || '';
    const suggestions = [];
    let score = 0.0;

    const emailPresent = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text);
    const phonePresent = /(\+?\d[\d\-\s]{8,}\d)/.test(text);
    const bulletMatches = text.match(/(^\s*[-*•]|\n\s*[-*•])/gm) || [];
    const bulletCount = bulletMatches.length;
    const length = text.length;

    if (emailPresent) {
      score += 3;
    } else {
      suggestions.push('Add a professional email in contact details.');
    }

    if (phonePresent) {
      score += 2;
    } else {
      suggestions.push('Include a phone number for ATS completeness.');
    }

    if (length >= 450 && length <= 9000) {
      score += 3;
    } else if (length < 450) {
      suggestions.push('Resume content is too short; add role impact and project details.');
    } else {
      suggestions.push('Resume content is too long; keep it concise and ATS-friendly.');
    }

    if (bulletCount >= 4) {
      score += 2;
    } else {
      suggestions.push('Use bullet points to improve ATS parsing and readability.');
    }

    return { formattingScore: score, formattingSuggestions: suggestions, bulletCount };
  }

  keywordStuffingPenalty(resumeText = '', jobSkills = []) {
    const text = (resumeText || '').toLowerCase();
    if (!text || !jobSkills || jobSkills.length === 0) return { penalty: 0, stuffedKeywords: 0 };

    let repeatedCount = 0;
    for (const skill of jobSkills) {
      const pattern = new RegExp(`\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
      const occurrences = (text.match(pattern) || []).length;
      if (occurrences >= 6) {
        repeatedCount++;
      }
    }

    const penalty = Math.min(repeatedCount * 2.0, 8.0);
    return { penalty, stuffedKeywords: repeatedCount };
  }

  scoreDeductions({ jobSkillCount, skillCoverage, missingSections, metricCount, verbCount, bulletCount, stuffingPenalty }) {
    const items = [];
    const add = (points, reason) => items.push({ points, reason });
    if (stuffingPenalty) add(stuffingPenalty, 'Repeated role keywords.');
    if (!metricCount) add(10, 'No quantified results detected.');
    else if (metricCount === 1) add(4, 'Only one quantified result detected.');
    if (verbCount < 3) add(2, 'Fewer than three distinct action verbs.');
    if (jobSkillCount && skillCoverage < 0.25) add(15, 'Role skill coverage below 25%.');
    else if (jobSkillCount && skillCoverage < 0.40) add(8, 'Role skill coverage below 40%.');

    const missing = this.criticalSections.filter(section => missingSections.includes(section));
    if (missing.length) add(missing.length > 1 ? 12 : 5, 'Missing sections — ' + missing.join(', ') + '.');
    if (bulletCount < 3) add(4, 'Fewer than three bullets.');
    return items;
  }

  async analyzeResumeVsJob(resumeText = '', jobDesc = '') {
    const experience = jobDesc.trim() ? assessExperience(resumeExperience(resumeText), jobDesc) : null;
    const resumeSkills = this.extractSkills(resumeText);
    const jobSkills = this.extractSkills(jobDesc);

    const resumeSkillsSet = new Set(resumeSkills);

    const matchedSkills = jobSkills.filter((s) => resumeSkillsSet.has(s));
    const missingSkills = jobSkills.filter((s) => !resumeSkillsSet.has(s));

    // Vector Embedding & Cosine Similarity for Semantic Relevance
    let semanticUnavailable = false;
    let semanticSimilarity = 0.0;
    try {
      if (resumeText.trim() && jobDesc.trim()) {
        const [vecA, vecB] = await Promise.all([
          embeddingService.generateEmbedding(resumeText),
          embeddingService.generateEmbedding(jobDesc),
        ]);
        semanticSimilarity = embeddingService.cosineSimilarity(vecA, vecB);
      }
    } catch (err) {
      console.warn('[NLP] Embedding calculation fallback:', err.message);
      semanticUnavailable = true;
    }

    // ATS Rubric calculation
    let skillCoverage = 0.0;
    let skillsComponent = 0.0;
    if (jobSkills.length > 0) {
      skillCoverage = matchedSkills.length / jobSkills.length;
      skillsComponent = skillCoverage * 45;
    } else {
      skillCoverage = 0.0;
      skillsComponent = (Math.min(resumeSkills.length, 18) / 18) * 45;
    }

    const { sectionScore, missingSections } = this.scoreSections(resumeText);
    const { impactScore, metricCount, verbCount } = this.scoreImpactSignals(resumeText);
    const { formattingScore, formattingSuggestions, bulletCount } = this.scoreFormatting(resumeText);
    const { penalty: stuffingPenalty, stuffedKeywords } = this.keywordStuffingPenalty(resumeText, jobSkills);
    const items = this.scoreDeductions({
      jobSkillCount: jobSkills.length, skillCoverage, missingSections, metricCount, verbCount, bulletCount, stuffingPenalty,
    });

    // General scans move the 15 semantic points to sections (+5) and impact (+10).
    // Targeted scans keep the original weights even during a model outage.
    const targeted = Boolean(jobDesc.trim());
    const round = value => Number(value.toFixed(1));
    const component = (value, max) => ({ score: round(Math.min(max, Math.max(0, value))), max });
    const scoreBreakdown = {
      skills_alignment: component(skillsComponent, 45),
      ...(targeted ? { semantic_relevance: component(semanticSimilarity * 15, 15) } : {}),
      section_coverage: component(targeted ? sectionScore : sectionScore * 1.25, targeted ? 20 : 25),
      impact_evidence: component(targeted ? impactScore : impactScore * 2, targeted ? 10 : 20),
      formatting_quality: component(formattingScore, 10),
    };
    // Sum displayed values so the report reconciles to one decimal place.
    const earned = round(Object.values(scoreBreakdown).reduce((sum, row) => sum + row.score, 0));
    const requested = items.reduce((sum, item) => sum + item.points, 0);
    const applied = Math.min(requested, earned);
    const finalScore = round(earned - applied);
    scoreBreakdown.strictness_deductions = { score: applied, max: 51, items, requested };
    scoreBreakdown.total = { score: finalScore, max: 100 };
    const capReasons = items.map(item => item.reason);

    const suggestions = [];
    if (missingSkills.length > 0) {
      suggestions.push(`Consider acquiring: ${missingSkills.slice(0, 3).join(', ')}`);
    }
    if (missingSections.length > 0) {
      suggestions.push(`Add missing sections: ${missingSections.slice(0, 2).join(', ')}.`);
    }
    if (metricCount < 3) {
      suggestions.push('Add quantified achievements (numbers, %, impact metrics).');
    }
    if (verbCount < 4) {
      suggestions.push('Use stronger action verbs to improve ATS relevance.');
    }
    suggestions.push(...formattingSuggestions.slice(0, 2));

    if (stuffedKeywords > 0) {
      suggestions.push('Reduce repetitive keyword stuffing and use natural, role-relevant phrasing.');
    }
    if (capReasons.length > 0) {
      suggestions.push(...capReasons.slice(0, 2));
    }
    if (targeted && finalScore < 70) {
      suggestions.push('Align resume keywords more tightly with the target job description.');
    }

    return {
      ats_score: finalScore,
      semantic_unavailable: semanticUnavailable,
      cap_reasons: capReasons,
      semantic_similarity: !targeted || semanticUnavailable ? null : Number((semanticSimilarity * 100).toFixed(1)),
      resume_skills: resumeSkills,
      matched_skills: matchedSkills,
      missing_skills: missingSkills,
      experience_match: experience?.label ?? 'No target job',
      experience,
      ai_suggestions: suggestions.slice(0, 6),
      score_breakdown: scoreBreakdown,
    };
  }
}

export const nlpEngine = new NLPService();
