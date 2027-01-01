import { advice, qualityReview, scoringMode, validScore } from '../services/reportSafety.js';
import { requireAuth } from '../middleware/auth.js';
import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { aiService } from '../services/aiService.js';
import { getDatabase } from '../db/firebase.js';

const router = express.Router();

// POST /api/optimize-resume
router.post('/optimize-resume', requireAuth, async (req, res) => {
  try {
    const { resume_id, job_description, company_name = '' } = req.body;
    if (!resume_id || !job_description) {
      return res.status(400).json({ detail: 'resume_id and job_description are required' });
    }

    const db = getDatabase();
    const resume = await db.collection('resumes').findOne({ id: resume_id, user_id: req.user.uid });
    if (!resume) {
      return res.status(404).json({ detail: 'Resume not found' });
    }

    const optimizationResult = await aiService.optimizeResume(
      resume.content_text,
      job_description,
      company_name
    );

    if (!optimizationResult.source_verified || !optimizationResult.resume_text?.trim()) {
      return res.status(422).json({ detail: 'No verified resume content available.' });
    }

    if (!optimizationResult.reordered) return res.json(optimizationResult);

    const versionNumber = (resume.version || 1) + 1;
    const optimizedResumeId = uuidv4();

    const optimizedResumeData = {
      id: optimizedResumeId,
      user_id: resume.user_id,
      filename: `${resume.filename}_optimized_v${versionNumber}`,
      content_text: optimizationResult.resume_text,
      optimized_content: {
        source_verified: true,
        highlighted_lines: optimizationResult.highlighted_lines,
      },
      uploaded_at: new Date().toISOString(),
      version: versionNumber,
      parent_resume_id: resume_id,
      optimization_metadata: {
        job_description,
        company_name,
        optimized_at: new Date().toISOString(),
      },
    };

    await db.collection('resumes').insertOne(optimizedResumeData);

    return res.json({
      ...optimizationResult,
      optimized_resume_id: optimizedResumeId,
      version: versionNumber,
    });
  } catch (err) {
    console.error('Optimization Error:', err);
    return res.status(500).json({ detail: 'Failed to optimize resume' });
  }
});

// POST /api/interview-questions
router.post('/interview-questions', requireAuth, async (req, res) => {
  try {
    const { resume_id, job_description } = req.body;
    if (!resume_id || !job_description) {
      return res.status(400).json({ detail: 'resume_id and job_description are required' });
    }

    const db = getDatabase();
    const resume = await db.collection('resumes').findOne({ id: resume_id, user_id: req.user.uid });
    if (!resume) {
      return res.status(404).json({ detail: 'Resume not found' });
    }

    const missingSkills = resume.last_analysis?.missing_skills || [];

    const questions = await aiService.generateInterviewQuestions(
      resume.content_text,
      job_description,
      missingSkills
    );

    await db.collection('resumes').updateOne(
      { id: resume_id, user_id: req.user.uid },
      {
        $set: {
          interview_prep: questions,
          interview_prep_generated_at: new Date().toISOString(),
        },
      }
    );

    return res.json(questions);
  } catch (err) {
    console.error('Interview Questions Error:', err);
    return res.status(500).json({ detail: 'Failed to generate questions' });
  }
});

// POST /api/explain-score
router.post('/explain-score', requireAuth, async (req, res) => {
  try {
    const { resume_id } = req.body;
    if (!resume_id) {
      return res.status(400).json({ detail: 'resume_id is required' });
    }

    const db = getDatabase();
    const resume = await db.collection('resumes').findOne({ id: resume_id, user_id: req.user.uid });
    if (!resume) {
      return res.status(404).json({ detail: 'Resume not found' });
    }

    const analysis = resume.analysis_result ?? resume.last_analysis;
    if (!validScore(analysis?.ats_score) || !analysis.score_breakdown) {
      return res.status(422).json({ detail: 'Run an analysis to see the score breakdown.' });
    }
    const mode = scoringMode(resume.job_description, analysis);
    const positive_factors = [];
    const negative_factors = [];
    for (const [key, item] of Object.entries(analysis.score_breakdown)) {
      if (key === 'total' || !Number.isFinite(item?.score) || !Number.isFinite(item.max)) continue;
      if (key === 'semantic_relevance' && (mode === 'general' || analysis.semantic_unavailable)) continue;
      const label = key.replaceAll('_', ' ');
      if (key === 'strictness_deductions') {
        if (item.score) negative_factors.push(item.score + ' points deducted by the rubric');
        continue;
      }
      if (item.score > 0) positive_factors.push(label + ' · ' + item.score + ' of ' + item.max);
      if (item.score < item.max) negative_factors.push(label + ' · ' + (item.max - item.score).toFixed(1) + ' points below maximum');
    }
    return res.json({
      score: analysis.ats_score,
      reasoning: [
        mode === 'missing_target' ? 'The original target was not saved. These are the stored results.' :
          mode === 'general' ? 'General scan. Semantic relevance requires a job description.' : 'Targeted scan.',
        analysis.semantic_unavailable ? 'Semantic matching was unavailable for this scan.' : '',
        ...(Array.isArray(analysis.cap_reasons) ? analysis.cap_reasons : []),
        analysis.experience?.scoring_note ?? (analysis.score_breakdown.section_coverage?.work_history_optional
          ? 'Work history is optional for this scan.' : 'Experience duration was not scored.'),
      ].filter(Boolean).join(' '),
      positive_factors,
      negative_factors,
      improvement_actions: advice(analysis.ai_suggestions),
    });
  } catch (err) {
    console.error('Explain Score Error:', err);
    return res.status(500).json({ detail: 'Failed to explain score' });
  }
});

// GET /api/resume-versions/:resumeId
router.get('/resume-versions/:resumeId', requireAuth, async (req, res) => {
  try {
    const { resumeId } = req.params;
    const db = getDatabase();

    const original = await db.collection('resumes').findOne({ id: resumeId, user_id: req.user.uid });
    if (!original) {
      return res.status(404).json({ detail: 'Resume not found' });
    }

    const cursor = db.collection('resumes').find({
      user_id: req.user.uid,
      $or: [{ id: resumeId }, { parent_resume_id: resumeId }],
    });

    const versions = await (cursor.sort ? cursor.sort('version', 1).toList(100) : cursor.toList(100));

    const versionHistory = versions.map((v) => ({
      id: v.id,
      version: v.version || 1,
      filename: v.filename,
      uploaded_at: v.uploaded_at,
      ats_score: v.ats_score,
      is_optimized: Boolean(v.optimized_content),
      optimization_metadata: v.optimization_metadata,
    }));

    return res.json({
      resume_id: resumeId,
      total_versions: versionHistory.length,
      versions: versionHistory,
    });
  } catch (err) {
    console.error('Version History Error:', err);
    return res.status(500).json({ detail: 'Failed to get versions' });
  }
});

// POST /api/compare-versions
router.post('/compare-versions', requireAuth, async (req, res) => {
  try {
    const { resume_id, version1, version2 } = req.body;
    if (!resume_id) {
      return res.status(400).json({ detail: 'resume_id is required' });
    }

    const db = getDatabase();
    const parent = await db.collection('resumes').findOne({ id: resume_id, user_id: req.user.uid });
    if (!parent) return res.status(404).json({ detail: 'Resume not found' });
    const cursor = db.collection('resumes').find({
      user_id: req.user.uid,
      $or: [{ id: resume_id }, { parent_resume_id: resume_id }],
    });

    const versions = await (cursor.sort ? cursor.sort('version', 1).toList(100) : cursor.toList(100));
    if (versions.length < 2) {
      return res.status(400).json({ detail: 'Not enough versions to compare' });
    }

    // Older clients send numeric version labels, which can repeat across branches.
    const resolve = value => {
      const rows = versions.filter(v => typeof value === 'string' ? v.id === value : (v.version || 1) === value);
      return rows.length === 1 ? rows[0] : null;
    };
    const v1 = resolve(version1);
    const v2 = resolve(version2);
    if (!v1 || !v2 || v1.id === v2.id) {
      return res.status(400).json({ detail: 'Select two distinct saved versions.' });
    }

    const previous = v1.ats_score ?? null;
    const current = v2.ats_score ?? null;
    const comparable = validScore(previous) && validScore(current)
      && [v1, v2].every(v => {
        const report = v.analysis_result ?? v.last_analysis;
        return !report?.semantic_unavailable && scoringMode(v.job_description, report) !== 'missing_target';
      })
      && (v1.job_description || '').trim() === (v2.job_description || '').trim();
    const delta = comparable ? Number((current - previous).toFixed(1)) : null;
    const feedback = await aiService.compareResumeVersions(v1.content_text, v2.content_text);
    return res.json({
      version1: { id: v1.id, version: v1.version || 1, score: previous },
      version2: { id: v2.id, version: v2.version || 1, score: current },
      comparison: {
        key_changes: Array.isArray(feedback.key_changes) ? feedback.key_changes : [],
        recommendation: feedback.recommendation,
        score_change: comparable ? {
          previous, current, delta, trend: delta > 0 ? 'improved' : delta < 0 ? 'declined' : 'unchanged',
        } : null,
      },
    });
  } catch (err) {
    console.error('Version Comparison Error:', err);
    return res.status(500).json({ detail: 'Failed to compare versions' });
  }
});

// POST /api/resume-quality-check & /api/quality-check
const handleQualityCheck = async (req, res) => {
  try {
    const { resume_id } = req.body;
    if (!resume_id) {
      return res.status(400).json({ detail: 'resume_id is required' });
    }

    const db = getDatabase();
    const resume = await db.collection('resumes').findOne({ id: resume_id, user_id: req.user.uid });
    if (!resume) {
      return res.status(404).json({ detail: 'Resume not found' });
    }

    const qualityReport = qualityReview(await aiService.checkResumeQuality(resume.content_text));

    await db.collection('resumes').updateOne(
      { id: resume_id, user_id: req.user.uid },
      {
        $set: {
          quality_check: qualityReport,
          quality_checked_at: new Date().toISOString(),
        },
      }
    );

    return res.json(qualityReport);
  } catch (err) {
    console.error('Quality Check Error:', err);
    return res.status(500).json({ detail: 'Failed to check quality' });
  }
};

router.post('/resume-quality-check', requireAuth, handleQualityCheck);
router.post('/quality-check', requireAuth, handleQualityCheck);

export default router;
