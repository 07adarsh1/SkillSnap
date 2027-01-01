// History holds the latest report per resume, not an event log of every scan.
export function summarize(history) {
    const reports = [];
    const gaps = new Map();
    let targets = 0;
    for (const row of history) {
        const report = row.analysis_result ?? row.last_analysis;
        const score = report?.ats_score ?? row.ats_score;
        if (!report || !Number.isFinite(score) || score < 0 || score > 100) continue;
        const time = [report.created_at, row.updated_at, row.uploaded_at]
            .map(value => Date.parse(value)).find(Number.isFinite);
        reports.push({ ...row, analysis_result: report, ats_score: score, time });
        if (!row.job_description?.trim() || !Array.isArray(report.missing_skills)) continue;
        targets++;
        const skills = report.missing_skills.filter(s => typeof s === 'string').map(s => s.trim().toLowerCase());
        for (const skill of new Set(skills)) {
            if (skill) gaps.set(skill, (gaps.get(skill) ?? 0) + 1);
        }
    }
    reports.sort((a, b) => (b.time ?? -Infinity) - (a.time ?? -Infinity));
    const scores = reports.map(row => row.ats_score);
    return {
        reports, targets,
        average: scores.length ? Number((scores.reduce((a,b) => a+b, 0) / scores.length).toFixed(1)) : null,
        best: scores.length ? Math.max(...scores) : null,
        gaps: [...gaps].sort(([a,x],[b,y]) => y-x || a.localeCompare(b)),
    };
}

export function missingTarget(report) {
    return Boolean(report?.experience || report?.matched_skills?.length || report?.missing_skills?.length
        || report?.score_breakdown?.semantic_relevance?.score > 0);
}
