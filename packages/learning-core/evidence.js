const isId = (v) => typeof v === 'string' && v.length > 0 && v.length < 120;
const maxAttempts = 200;
const exposureLimit = 2048;
const maxBytes = 160_000;
const time = (value) => value === undefined || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
function validateItems(e) {
    if (e.itemOutcomes === undefined)
        return e.correctCount === undefined && e.incorrectCount === undefined;
    return Array.isArray(e.itemOutcomes) && e.itemOutcomes.length > 0 && e.itemOutcomes.length === e.answered &&
        e.itemOutcomes.length <= 100 && e.itemOutcomes.every((item, index) => item?.trial === index &&
        isId(item.referenceId) && ['match', 'review'].includes(item.result) && typeof item.assisted === 'boolean') &&
        e.correctCount === e.itemOutcomes.filter(item => item.result === 'match').length &&
        e.incorrectCount === e.itemOutcomes.filter(item => item.result === 'review').length;
}
export function evidenceFor(session, lesson, now) {
    const status = session.phase === 'complete' ? 'complete' : session.phase === 'skipped' ? 'skipped' : 'attempted';
    const objective = session.result === 'manual' ? undefined : session.result;
    const itemOutcomes = session.outcomes.map(({ trial, referenceId, result, assisted }) => ({ trial, referenceId, result, assisted }));
    const counts = itemOutcomes.length ? {
        itemOutcomes,
        correctCount: itemOutcomes.filter(item => item.result === 'match').length,
        incorrectCount: itemOutcomes.filter(item => item.result === 'review').length,
    } : {};
    const transferOutcome = lesson.tier !== 'transfer' ? undefined : status === 'skipped' ? 'skipped' :
        status === 'complete' && objective === 'match' ? session.assisted ? 'assisted-match' : 'unassisted-match' :
            status === 'complete' && objective === 'review' ? 'needs-review' : undefined;
    const completedObjective = status === 'complete' && session.completedTrials > 0 && objective !== undefined;
    return { id: session.attemptId, lessonId: lesson.id, skill: lesson.skill, mode: session.mode, status,
        objective, answered: session.completedTrials, assisted: session.assisted, manualReview: session.result === 'manual',
        transfer: lesson.tier === 'transfer', sourceAttemptId: session.sourceAttemptId, transferOutcome, ...counts,
        retentionAt: completedObjective && objective === 'match' && !session.assisted ? now + 86_400_000 : undefined,
        remediationAt: completedObjective && (objective === 'review' || session.assisted) ? now + 600_000 : undefined,
    };
}
function validate(value) {
    if (!value || typeof value !== 'object')
        return false;
    const e = value;
    if ((e.objective !== undefined && (!e.answered || e.status === 'skipped' && !e.itemOutcomes?.length)) ||
        (e.manualReview && e.objective !== undefined) ||
        (e.status !== 'complete' && (e.retentionAt !== undefined || e.remediationAt !== undefined)) ||
        (e.transferOutcome === 'skipped' && e.status !== 'skipped') ||
        (e.transferOutcome === 'unassisted-match' && (e.objective !== 'match' || e.assisted || e.status !== 'complete')) ||
        (e.transferOutcome === 'assisted-match' && (e.objective !== 'match' || !e.assisted || e.status !== 'complete')) ||
        (e.transferOutcome === 'needs-review' && (e.objective !== 'review' || e.status !== 'complete')) ||
        (Array.isArray(e.itemOutcomes) && e.objective !== (e.itemOutcomes.some(item => item?.result === 'review') ? 'review' : 'match')))
        return false;
    return (e.schemaVersion === undefined || e.schemaVersion === 2) && time(e.observedAt) &&
        (e.reviewOf === undefined ? e.reviewKind === undefined : isId(e.reviewOf) && e.reviewOf !== e.id &&
            (e.reviewKind === 'remediation' || e.reviewKind === 'retention')) &&
        (e.speaking === undefined || (e.speaking !== null &&
            [e.speaking.recorded, e.speaking.replayed, e.speaking.reflection, e.speaking.partner, e.speaking.accommodation].every(v => typeof v === 'boolean') &&
            (!e.speaking.replayed || e.speaking.recorded))) &&
        isId(e.id) && isId(e.lessonId) && isId(e.skill) && ['practice', 'assessment'].includes(e.mode) &&
        ['attempted', 'complete', 'skipped'].includes(e.status) &&
        (e.objective === undefined || e.objective === 'match' || e.objective === 'review') &&
        [e.manualReview, e.assisted, e.transfer].every(v => typeof v === 'boolean') &&
        Number.isInteger(e.answered) && e.answered >= 0 && e.answered <= 100 &&
        time(e.retentionAt) && time(e.remediationAt) && !(e.retentionAt !== undefined && e.remediationAt !== undefined) &&
        (e.sourceAttemptId === undefined || (e.transfer && isId(e.sourceAttemptId) && e.sourceAttemptId !== e.id)) &&
        (e.transferOutcome === undefined || (e.transfer && ['unassisted-match', 'assisted-match', 'needs-review', 'skipped'].includes(e.transferOutcome))) &&
        validateItems(e);
}
function project(e) {
    const { id, lessonId, skill, mode, status, objective, manualReview, answered, assisted, transfer, retentionAt, remediationAt, sourceAttemptId, transferOutcome, itemOutcomes, correctCount, incorrectCount, observedAt, reviewOf, reviewKind, speaking } = e;
    return { id, lessonId, skill, mode, status, objective, manualReview, answered, assisted, transfer, retentionAt,
        remediationAt, sourceAttemptId, transferOutcome, correctCount, incorrectCount, observedAt, reviewOf, reviewKind,
        schemaVersion: 2,
        speaking: speaking && { recorded: speaking.recorded, replayed: speaking.replayed, reflection: speaking.reflection,
            partner: speaking.partner, accommodation: speaking.accommodation },
        itemOutcomes: itemOutcomes?.map(({ trial, referenceId, result, assisted }) => ({ trial, referenceId, result, assisted })) };
}
export function createEvidenceStore(revision, storage) {
    const key = 'ell:j3:evidence:' + revision;
    const exposureKey = key + ':first';
    let rows = [];
    let incomplete = false;
    let priorStorage = false;
    let previousRows;
    let previousExposure;
    function changedElsewhere() {
        try {
            return !!storage &&
                ((storage.getItem(key) ?? null) !== (previousRows ?? null) ||
                    (storage.getItem(exposureKey) ?? null) !== (previousExposure ?? null));
        }
        catch {
            return true;
        }
    }
    const first = new Map();
    const token = (lesson, ref) => JSON.stringify([lesson, ref]);
    function remember(row) {
        for (const entry of row.itemOutcomes ?? (row.answered ? [{ referenceId: row.lessonId }] : [])) {
            const key = token(row.lessonId, entry.referenceId);
            if (first.has(key))
                continue;
            if (first.size >= exposureLimit) {
                incomplete = true;
                continue;
            }
            first.set(key, { lessonId: row.lessonId, referenceId: entry.referenceId, attemptId: row.id });
        }
    }
    try {
        const raw = previousRows = storage?.getItem(key);
        priorStorage = !!raw;
        if (raw && raw.length < maxBytes) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                const migrated = parsed.map(row => row?.schemaVersion === undefined && row?.manualReview && !row.itemOutcomes
                    ? { ...row, objective: undefined } : row);
                rows = migrated.filter(validate).slice(-maxAttempts).map(project);
            }
        }
    }
    catch { }
    try {
        const raw = previousExposure = storage?.getItem(exposureKey);
        if (raw && raw.length < 1_100_000) {
            const data = JSON.parse(raw);
            if (data?.version !== 1 || !Array.isArray(data.entries) || data.entries.length > exposureLimit)
                throw Error();
            incomplete = data.incomplete === true;
            for (const entry of data.entries) {
                if (!isId(entry?.lessonId) || !isId(entry.referenceId) || !isId(entry.attemptId)) {
                    incomplete = true;
                    continue;
                }
                const key = token(entry.lessonId, entry.referenceId);
                if (first.has(key)) {
                    incomplete = true;
                    continue;
                }
                first.set(key, { lessonId: entry.lessonId, referenceId: entry.referenceId, attemptId: entry.attemptId });
            }
        }
        else if (priorStorage || raw)
            incomplete = true;
    }
    catch {
        incomplete = true;
    }
    for (const row of rows.slice().sort((a, b) => (a.observedAt ?? 0) - (b.observedAt ?? 0)))
        remember(row);
    function compatible(row) {
        for (const id of [row.reviewOf, row.sourceAttemptId]) {
            if (!id)
                continue;
            const source = rows.find(item => item.id === id);
            if (!source || source.status !== 'complete' || (!source.objective && !source.manualReview) ||
                (source.observedAt !== undefined && row.observedAt !== undefined && source.observedAt > row.observedAt))
                return false;
            if (id === row.reviewOf && (source.lessonId !== row.lessonId ||
                (row.reviewKind === 'retention' ? source.retentionAt : source.remediationAt) === undefined))
                return false;
            if (id === row.sourceAttemptId && (source.lessonId === row.lessonId || source.skill !== row.skill))
                return false;
        }
        return true;
    }
    return {
        records: () => rows.map(project),
        firstExposures: () => ({ incomplete, entries: [...first.values()].map(entry => ({ ...entry })) }),
        record(value) {
            if (!validate(value) || !compatible(value) || changedElsewhere())
                return false;
            const previous = rows.find(row => row.id === value.id);
            const current = project({ ...value, observedAt: previous?.observedAt ?? value.observedAt });
            remember(current);
            rows = [...rows.filter(row => row.id !== value.id), current].slice(-maxAttempts);
            let encoded = JSON.stringify(rows);
            while (encoded.length >= maxBytes && rows.length > 1) {
                rows.shift();
                encoded = JSON.stringify(rows);
            }
            try {
                const ledger = JSON.stringify({ version: 1, incomplete, entries: [...first.values()] });
                storage?.setItem(exposureKey, ledger);
                previousExposure = ledger;
                storage?.setItem(key, encoded);
                previousRows = encoded;
                return !!storage;
            }
            catch {
                incomplete = true;
                return false;
            }
        },
        clear() {
            if (changedElsewhere())
                return false;
            rows = [];
            first.clear();
            incomplete = false;
            try {
                storage?.removeItem(key);
                storage?.removeItem(exposureKey);
                previousRows = previousExposure = null;
                return true;
            }
            catch {
                return false;
            }
        },
    };
}
