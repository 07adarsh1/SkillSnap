// The API returns ISO strings and some legacy records have serialized Firestore timestamps.
export function timestamp(value) {
    let ms;
    if (typeof value === 'string' && value.trim()) ms = Date.parse(value);
    else if (typeof value === 'number') ms = value;
    else {
        const seconds = value?.seconds ?? value?._seconds;
        if (Number.isFinite(seconds)) ms = seconds * 1000;
    }
    return Number.isFinite(ms) && Number.isFinite(new Date(ms).getTime()) ? ms : undefined;
}

export function analysisTime(row) {
    return timestamp((row.analysis_result ?? row.last_analysis)?.created_at) ?? timestamp(row.updated_at);
}

export function activityTime(row) {
    return analysisTime(row) ?? timestamp(row.uploaded_at);
}

export function latestFirst(rows) {
    return [...rows].sort((a, b) => (activityTime(b) ?? -Infinity) - (activityTime(a) ?? -Infinity));
}

export function dateLabel(value, includeTime = false) {
    const ms = timestamp(value);
    if (ms == null) return 'Date unavailable';
    const date = new Date(ms);
    return includeTime ? date.toLocaleString() : date.toLocaleDateString();
}

export function elapsed(value, now = Date.now()) {
    const ms = timestamp(value);
    if (ms == null || ms > now) return 'Time unavailable';
    const minutes = Math.floor((now - ms) / 60000);
    if (!minutes) return 'Just now';
    if (minutes < 60) return minutes + 'm ago';
    if (minutes < 1440) return Math.floor(minutes / 60) + 'h ago';
    return Math.floor(minutes / 1440) + 'd ago';
}
