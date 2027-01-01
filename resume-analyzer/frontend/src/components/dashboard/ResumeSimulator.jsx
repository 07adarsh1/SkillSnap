import React, { useState } from 'react';
import { simulateImprovement } from '../../services/api';

export default function ResumeSimulator({ resume }) {
    const [text, setText] = useState('');
    const [target, setTarget] = useState('');
    const custom = Boolean(target.trim());
    const [result, setResult] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function preview(event) {
        event.preventDefault();
        if ((!text.trim() && !custom) || busy) return;
        setBusy(true);
        setError('');
        setResult(null);
        try {
            const data = await simulateImprovement(resume.id, text.trim(), target.trim());
            if (data?.method !== 'ats_rescore' || ![data.old_score, data.new_score].every(n => Number.isFinite(n) && n >= 0 && n <= 100)) throw Error();
            if (custom && !data.temporary_target) throw Error();
            if (!custom && data.baseline_mode && data.baseline_mode !== (resume.job_description?.trim() ? 'targeted' : 'general')) {
                setError('The saved target changed. Refresh the dashboard and try again.');
                return;
            }
            const saved = data.saved_score ?? resume.ats_score;
            setResult({ ...data, saved, delta: Number((data.new_score - data.old_score).toFixed(1)) });
        } catch (err) {
            setError(err.response?.data?.detail || 'Could not calculate the preview. Please try again.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="bg-white border border-slate-200 rounded-3xl p-6 space-y-3">
            <h3 className="font-bold text-slate-900">Resume simulator</h3>
            {!resume ? <p>Analyze a resume to preview changes.</p> : (
                <form onSubmit={preview} className="space-y-3 text-sm">
                    <p className="text-slate-600 break-words">Preview {resume.filename} using {custom ? 'a temporary job description' : resume.job_description?.trim() ? 'its saved job description' : 'general scoring'}. Your saved resume stays unchanged.</p>
                    <label className="block font-semibold" htmlFor="preview-target">Temporary job description (optional)</label>
                    <textarea id="preview-target" className="w-full rounded-xl border border-slate-300 p-3" rows={2}
                        maxLength={10000} disabled={busy} value={target} placeholder="Paste requirements to test a role without saving it"
                        onChange={event => { setTarget(event.target.value); setResult(null); setError(''); }} />
                    <label className="block font-semibold" htmlFor="addition">Text to append{custom && ' (optional)'}</label>
                    <textarea id="addition" className="w-full rounded-xl border border-slate-300 p-3" rows={3}
                        maxLength={2000} disabled={busy} value={text} placeholder="Try a skill or a project bullet"
                        onChange={event => { setText(event.target.value); setResult(null); setError(''); }} />
                    <button disabled={(!text.trim() && !custom) || busy} className="rounded-xl bg-indigo-600 px-4 py-2 text-white disabled:opacity-50">
                        {busy ? 'Calculating…' : custom && !text.trim() ? 'Preview job match' : 'Compare ATS scores'}
                    </button>
                    {error && <p role="alert">{error}</p>}
                    {result && (
                        <div role="status" className="rounded-xl bg-indigo-50 p-4 text-indigo-950 space-y-2">
                            {Number.isFinite(result.saved) && <p>Saved ATS score · {result.saved}/100</p>}
                            {result.temporary_target ? (
                                <p>Preview only. The saved score may use a different target.</p>
                            ) : result.saved_mode === 'missing_target' ? (
                                <p>The original job description is unavailable. Both scores below use general scoring. Add the job description in My Resumes to rerun the targeted analysis.</p>
                            ) : Number.isFinite(result.saved) && result.saved !== result.old_score ? (
                                <p>The saved score differs from the current calculation. The change below compares two fresh calculations.</p>
                            ) : null}
                            <p>{result.experience_before?.pending ? 'Provisional baseline' : 'Recalculated baseline'} · {result.old_score}/100</p>
                            {result.experience_before && <p>{result.experience_before.reason} {result.experience_before.scoring_note}</p>}
                            {text.trim() && <>
                                <p>{result.experience_after?.pending ? 'Provisional score with your edit' : 'With your edit'} · {result.new_score}/100</p>
                                {result.experience_after?.scoring_note !== result.experience_before?.scoring_note &&
                                    <p>{result.experience_after?.reason} {result.experience_after?.scoring_note}</p>}
                                <strong className="block">Change from baseline · {result.delta > 0 ? '+' : ''}{result.delta} points</strong>
                            </>}
                        </div>
                    )}
                </form>
            )}
        </section>
    );
}
