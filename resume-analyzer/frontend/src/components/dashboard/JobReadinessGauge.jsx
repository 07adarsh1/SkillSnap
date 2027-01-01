import React from 'react';

import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';

const JobReadinessGauge = ({ report }) => {
    if (!report) return <p className="text-sm text-slate-500">Analyze a resume to see its score.</p>;
    const score = report.ats_score;
    const breakdown = report.analysis_result.score_breakdown ?? {};
    const data = [
        { name: 'Score', value: score },
        { name: 'Remaining', value: 100 - score }
    ];

    const getColor = (score) => {
        if (score >= 80) return '#059669'; // Emerald-600
        if (score >= 60) return '#4F46E5'; // Indigo-600
        return '#E11D48'; // Rose-600
    };

    const scoreColor = getColor(score);

    return (
        <div className="w-full py-1">
            <div className="flex flex-col items-center">
                <div className="relative w-44 h-44">
                    <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                            <defs>
                                <linearGradient id="scoreGaugeGrad" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stopColor={scoreColor} stopOpacity={1} />
                                    <stop offset="100%" stopColor={scoreColor === '#059669' ? '#10B981' : scoreColor === '#4F46E5' ? '#7C3AED' : '#F43F5E'} stopOpacity={1} />
                                </linearGradient>
                            </defs>
                            <Pie
                                data={data}
                                cx="50%"
                                cy="50%"
                                innerRadius={68}
                                outerRadius={82}
                                startAngle={225}
                                endAngle={-45}
                                dataKey="value"
                                stroke="#f1f5f9"
                                strokeWidth={2}
                                cornerRadius={6}
                            >
                                <Cell key="score" fill="url(#scoreGaugeGrad)" />
                                <Cell key="remaining" fill="#F1F5F9" />
                            </Pie>
                        </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-4xl font-black text-slate-900 tracking-tight font-mono">{score}</span>
                        <span className="text-[11px] font-bold text-indigo-700 mt-1 px-3 py-0.5 bg-indigo-50 rounded-full border border-indigo-100">out of 100</span>
                    </div>
                </div>

                <p className="text-sm truncate max-w-full">{report.filename}</p>
                {report.analysis_result.experience?.pending && <p>Provisional score · Experience dates needed</p>}
                {report.analysis_result.semantic_unavailable && <p>Partial score · Semantic matching unavailable</p>}
                <dl className="w-full mt-4 text-xs space-y-2">
                    {Object.entries(breakdown).map(([key, item]) =>
                        key !== 'total' && Number.isFinite(item?.score) && Number.isFinite(item.max) && (
                            <div className="flex justify-between gap-2" key={key}>
                                <dt className="capitalize">{key.replaceAll('_', ' ')}</dt>
                                <dd>{key === 'strictness_deductions' && item.score > 0 ? '−' : ''}{item.score} / {item.max}</dd>
                            </div>
                        ))}
                </dl>
            </div>
        </div>
    );
};

export default JobReadinessGauge;
