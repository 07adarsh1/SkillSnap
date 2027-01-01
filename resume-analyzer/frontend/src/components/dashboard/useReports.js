import { useEffect, useState, useMemo } from 'react';
import { getUserAnalysisHistory } from '../../services/api';
import { summarize } from './metrics.mjs';

const empty = [];
export function useReports(userId) {
    const [state, setState] = useState(null);
    useEffect(() => {
        if (!userId) return;
        let active = true;
        let timer;
        async function refresh() {
            try {
                const rows = await getUserAnalysisHistory(userId);
                if (!Array.isArray(rows)) throw Error();
                if (active) setState({ userId, rows });
            } catch {
                if (active) setState({ userId, error: 'Could not load resume history. Retrying shortly.' });
            } finally {
                if (active) timer = setTimeout(refresh, 30000);
            }
        }
        refresh();
        return () => { active = false; clearTimeout(timer); };
    }, [userId]);
    const current = userId && state?.userId === userId ? state : null;
    const history = current?.rows ?? empty;
    const metrics = useMemo(() => summarize(history), [history]);
    return { history, ...metrics, loading: Boolean(userId && !current),
        error: userId ? current?.error : 'Sign in to view your history.' };
}
