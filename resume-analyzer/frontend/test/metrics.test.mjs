import { activityTime, analysisTime, dateLabel, elapsed, latestFirst, timestamp } from '../src/components/dashboard/dates.mjs';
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

test('unknown dates do not become the current time or an epoch date', () => {
    for (const value of [null, undefined, '', 'invalid', {}, NaN, Infinity]) {
        assert.equal(dateLabel(value), 'Date unavailable');
        assert.equal(elapsed(value), 'Time unavailable');
    }
    assert.equal(elapsed(1001, 1000), 'Time unavailable');
    assert.equal(elapsed(0, 60000), '1m ago');
    assert.equal(timestamp({ _seconds: 100 }), 100000);
    assert.equal(timestamp({ seconds: 100 }), 100000);
});

test('activity sorts by rescan date without inventing an analysis timestamp for uploads', () => {
    const upload = { uploaded_at: '2026-12-02' };
    const rescan = { uploaded_at: '2026-12-01', analysis_result: { created_at: '2026-12-03' } };
    const unknown = { uploaded_at: 'oops' };
    const rows = [unknown, upload, rescan];
    assert.deepEqual(latestFirst(rows), [rescan, upload, unknown]);
    assert.equal(rows[0], unknown);
    assert.equal(analysisTime(upload), undefined);
    assert.equal(activityTime(upload), Date.parse(upload.uploaded_at));
    assert.equal(analysisTime(rescan), Date.parse('2026-12-03'));
});
