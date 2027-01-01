import React, { useState } from 'react';
import { simulateImprovement } from '../../services/api';

export default function ResumeSimulator({ resume }) {
    const [text, setText] = useState('');
    const [result, setResult] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function preview(event) {
        event.preventDefault();
        if (!text.trim() || busy) return;
        setBusy(true);
        setError('');
        setResult(null);
        try {
            const data = await simulateImprovement(resume.id, text.trim());
            if (data?.method !== 'ats_rescore') throw Error();
            setResult(data);
        } catch {
            setError('Could not calculate the preview. Please try again.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="bg-white border border-slate-200 rounded-3xl p-6 space-y-3">
            <h3 className="font-bold text-slate-900">Resume simulator</h3>
            {!resume ? <p>Analyze a resume to preview changes.</p> : (
                <form onSubmit={preview} className="space-y-3 text-sm">
                    <p className="text-slate-600 break-words">Preview an addition to {resume.filename} using {resume.job_description?.trim() ? 'its saved job description' : 'general scoring'}. Your saved resume stays unchanged.</p>
                    <label className="block font-semibold" htmlFor="addition">Text to append</label>
                    <textarea id="addition" className="w-full rounded-xl border border-slate-300 p-3" rows={3}
                        maxLength={2000} disabled={busy} value={text} placeholder="Try a skill or a project bullet"
                        onChange={event => { setText(event.target.value); setResult(null); setError(''); }} />
                    <button disabled={!text.trim() || busy} className="rounded-xl bg-indigo-600 px-4 py-2 text-white disabled:opacity-50">
                        {busy ? 'Calculating…' : 'Compare ATS scores'}
                    </button>
                    {error && <p role="alert">{error}</p>}
                    {result && <p role="status" className="rounded-xl bg-indigo-50 p-4 text-indigo-900">
                        Original {result.old_score}/100 · Preview {result.new_score}/100 · {result.delta > 0 ? '+' : ''}{result.delta} points
                    </p>}
                </form>
            )}
        </section>
    );
}
