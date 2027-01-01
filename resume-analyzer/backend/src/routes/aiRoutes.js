import { scoringMode, validScore } from '../services/reportSafety.js';
import { nlpEngine } from '../services/nlpEngine.js';
import { requireAuth } from '../middleware/auth.js';
import express from 'express';
import { aiService } from '../services/aiService.js';
import { getDatabase } from '../db/firebase.js';

const router = express.Router();

// POST /api/ats-heatmap
router.post('/ats-heatmap', requireAuth, async (req, res) => {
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

    const heatmapData = await aiService.analyzeAtsHeatmap(resume.content_text);
    if (!Array.isArray(heatmapData?.sections) || !heatmapData.sections.length ||
        heatmapData.sections.some(section => !validScore(section?.score))) {
      return res.status(502).json({ detail: 'Invalid heatmap scores. Please retry.' });
    }

    await db.collection('resumes').updateOne(
      { id: resume_id, user_id: req.user.uid },
      { $set: { ats_heatmap: heatmapData } }
    );

    return res.json(heatmapData);
  } catch (err) {
    console.error('ATS Heatmap Error:', err);
    return res.status(500).json({ detail: 'Failed to generate ATS heatmap' });
  }
});

// POST /api/job-match
router.post('/job-match', requireAuth, async (req, res) => {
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

    const matchData = await aiService.matchJob(resume.content_text, job_description);

    if (!validScore(matchData?.match_percentage)) {
      return res.status(502).json({ detail: 'Invalid match percentage. Please retry.' });
    }
    await db.collection('resumes').updateOne(
      { id: resume_id, user_id: req.user.uid },
      { $set: { last_job_match: matchData } }
    );

    return res.json(matchData);
  } catch (err) {
    console.error('Job Match Error:', err);
    return res.status(500).json({ detail: 'Failed to match job' });
  }
});

// POST /api/simulate-improvement
router.post('/simulate-improvement', requireAuth, async (req, res) => {
  try {
    const { resume_id, added_item = '', preview_target = '' } = req.body;
    if (typeof preview_target !== 'string' || preview_target.length > 10000) {
      return res.status(400).json({ detail: 'Use a job description of up to 10,000 characters.' });
    }
    const temporary = preview_target.trim();
    if (!resume_id || typeof added_item !== 'string' || (!temporary && !added_item.trim()) || added_item.length > 2000) {
      return res.status(400).json({ detail: 'Select a resume and enter an edit or a job description.' });
    }

    const db = getDatabase();
    const resume = await db.collection('resumes').findOne({ id: resume_id, user_id: req.user.uid });
    if (!resume) {
      return res.status(404).json({ detail: 'Resume not found' });
    }

    // Re-score both inputs under the same target. Never persist a hypothetical edit.
    const source = resume.content_text;
    if (!source?.trim()) return res.status(422).json({ detail: 'Resume text unavailable.' });
    const savedTarget = resume.job_description?.trim() || '';
    const target = temporary || savedTarget;
    const saved = resume.analysis_result ?? resume.last_analysis;
    const score = saved?.ats_score ?? resume.ats_score;
    const mode = scoringMode(savedTarget, saved);
    // Scope all text and vectors to this one comparison.
    const cache = new Map();
    const before = await nlpEngine.analyzeResumeVsJob(source, target, cache);
    const after = !before.semantic_unavailable && added_item.trim() ? await nlpEngine.analyzeResumeVsJob(source + '\n' + added_item.trim(), target, cache) : before;
    if (before.semantic_unavailable || after.semantic_unavailable) {
      return res.status(503).json({ detail: 'Job matching is temporarily unavailable. Retry the preview later.' });
    }
    return res.json({
      method: 'ats_rescore',
      saved_score: validScore(score) ? score : null,
      saved_mode: mode,
      temporary_target: Boolean(temporary),
      experience_before: before.experience,
      experience_after: after.experience,
      baseline_mode: target ? 'targeted' : 'general',
      old_score: before.ats_score,
      new_score: after.ats_score,
      delta: Number((after.ats_score - before.ats_score).toFixed(1)),
    });
  } catch (err) {
    console.error('Simulate Improvement Error:', err);
    return res.status(500).json({ detail: 'Failed to simulate improvement' });
  }
});

// POST /api/career-path
router.post('/career-path', requireAuth, async (req, res) => {
  try {
    const { current_role, target_role, current_skills = [] } = req.body;
    if (!current_role || !target_role) {
      return res.status(400).json({ detail: 'current_role and target_role are required' });
    }

    const careerPathData = await aiService.generateCareerPath(
      current_role,
      target_role,
      current_skills
    );

    return res.json(careerPathData);
  } catch (err) {
    console.error('Career Path Error:', err);
    return res.status(500).json({ detail: 'Failed to generate career path' });
  }
});

export default router;
