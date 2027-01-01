import { useEffect, useState } from 'react';

// Only a new resume or an explicit retry starts another request.
export function useReportRequest(resumeId, load) {
    const [attempt, setAttempt] = useState(0);
    const [response, setResponse] = useState(null);
    useEffect(() => {
        let active = true;
        async function request() {
            try {
                const data = await load(resumeId);
                if (active) setResponse({ resumeId, attempt, data });
            } catch (error) {
                const detail = error.response?.data?.detail;
                if (active) setResponse({ resumeId, attempt,
                    error: typeof detail === 'string' && detail ? detail : 'Could not load this report.' });
            }
        }
        // Skip the discarded development StrictMode mount.
        queueMicrotask(() => { if (active) request(); });
        return () => { active = false; };
    }, [resumeId, load, attempt]);
    const current = response?.resumeId === resumeId && response.attempt === attempt;
    return { ...(current ? response : {}), loading: !current, retry: () => setAttempt(n => n + 1) };
}
