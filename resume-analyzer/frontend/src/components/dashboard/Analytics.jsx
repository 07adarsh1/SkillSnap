import { missingTarget } from './metrics.mjs';
import React from 'react';
import { useReports } from './useReports';

export default function Analytics({ userId }) {
    const { reports, average, best, targets, gaps, loading, error } = useReports(userId);
    if (loading) return <p role="status">Loading analyses…</p>;
    if (error) return <p role="alert">{error}</p>;
    if (!reports.length) return <p>Analyze a resume to see your scores and skill gaps.</p>;

    return (
        <div className="space-y-6 text-slate-900">
            <header>
                <h2 className="text-2xl font-bold">Performance Analytics</h2>
                <p className="text-sm text-slate-600 mt-1">Latest analysis per resume in your 50 most recent uploads. Scores can vary by job description.</p>
            </header>
            <dl className="grid sm:grid-cols-3 gap-4">
                {[['Analyzed resumes', reports.length], ['Average ATS score', average], ['Highest ATS score', best]].map(([label, value]) => (
                    <div key={label} className="rounded-2xl bg-white border border-slate-200 p-5">
                        <dt className="text-sm text-slate-600">{label}</dt>
                        <dd className="text-3xl font-bold mt-2 tabular-nums">{value}</dd>
                    </div>
                ))}
            </dl>
            <div className="grid lg:grid-cols-2 gap-5">
                <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 min-w-0">
                    <h3 className="font-bold">Recent ATS scores</h3>
                    {reports.slice(0, 7).map(row => (
                        <div key={row.id}>
                            <div className="flex gap-3 text-sm justify-between">
                                <span className="truncate" title={row.filename}>{row.filename}</span>
                                <strong>{row.ats_score}/100</strong>
                            </div>
                            <div className="text-xs text-slate-500 my-1">{row.time == null ? 'Date unavailable' : new Date(row.time).toLocaleDateString()} · {row.analysis_result.semantic_unavailable ? 'Partial score' : row.job_description?.trim() ? 'Targeted' : missingTarget(row.analysis_result) ? 'Target unavailable' : 'General'}</div>
                            <div className="bg-slate-100 rounded-full"><div className="rounded-full h-2 bg-indigo-600" style={{ width: row.ats_score + '%' }} /></div>
                        </div>
                    ))}
                </section>
                <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
                    <h3 className="font-bold">Skills missing from targeted resumes</h3>
                    {!targets ? <p>Add a job description to an analysis to see missing skills.</p> :
                        !gaps.length ? <p>No missing skills detected in your targeted reports.</p> : (
                            <ul className="divide-y divide-slate-100">
                                {gaps.slice(0, 8).map(([skill, count]) => (
                                    <li key={skill} className="flex justify-between gap-3 py-3 text-sm">
                                        <span className="break-all">{skill}</span>
                                        <span className="shrink-0 text-slate-600">{count} of {targets} reports</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                </section>
            </div>
        </div>
    );
}
