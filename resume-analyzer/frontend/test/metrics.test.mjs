import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../src/components/dashboard/metrics.mjs';

test('empty history, pending uploads and invalid scores do not create statistics', () => {
    for (const rows of [[], [{ ats_score: 0 }, { analysis_result: { ats_score: 110 } }]]) {
        const { reports, average, best } = summarize(rows);
        assert.deepEqual(reports, []);
        assert.equal(average, null);
        assert.equal(best, null);
    }
});

test('preserves zero and uses the most recent analysis, including rescans', () => {
    const result = summarize([
        { uploaded_at: '2026-12-02', analysis_result: { ats_score: 82.4 } },
        { uploaded_at: '2026-11-01', last_analysis: { ats_score: 0, created_at: '2026-12-03' } },
    ]);
    assert.equal(result.average, 41.2);
    assert.equal(result.best, 82.4);
    assert.equal(result.reports[0].ats_score, 0);
});

test('skill gaps count each targeted report once per skill', () => {
    const row = (target, missing) => ({ job_description: target, analysis_result: { ats_score: 70, missing_skills: missing } });
    const result = summarize([row('a', ['SQL', 'sql', 'React']), row('b', ['sql ']), row('c', []), row('', ['React'])]);
    assert.equal(result.targets, 3);
    assert.deepEqual(result.gaps, [['sql', 2], ['react', 1]]);
});
