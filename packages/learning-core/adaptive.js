export const bands = ['A2', 'B1', 'B2', 'C1'];
export const disclaimer = 'This profile is indicative and intended for formative learning purposes only. It does not constitute an official assessment, certification or guarantee of examination performance.';
export function learningPlan(catalogue, rows, now, history) {
    const items = new Map(catalogue.map(item => [item.id, item]));
    const seen = new Set();
    const historical = new Map(history?.entries.map(entry => [JSON.stringify([entry.lessonId, entry.referenceId]), entry.attemptId]));
    const knownItems = new Set(history?.entries.map(entry => entry.lessonId));
    const observations = [];
    for (const row of rows.slice().sort((a, b) => (a.observedAt ?? 0) - (b.observedAt ?? 0))) {
        const item = items.get(row.lessonId);
        if (!item || row.status === 'skipped')
            continue;
        const outcomes = row.itemOutcomes ?? (row.objective ? [{ referenceId: item.id, result: row.objective, assisted: row.assisted }] : []);
        for (const outcome of outcomes) {
            const token = JSON.stringify([item.id, outcome.referenceId]);
            observations.push({ item, matched: outcome.result === 'match', assisted: outcome.assisted, first: !seen.has(token) && (!history || (!history.incomplete && historical.get(token) === row.id)), row, token });
            seen.add(token);
            knownItems.add(item.id);
        }
    }
    const firstIndependent = observations.filter(o => o.first && !o.assisted && o.item.role === 'diagnostic' && !o.row.transfer);
    let band = 'A2';
    for (let i = 0; i < bands.length - 1; i++) {
        const sample = firstIndependent.filter(o => o.item.band === bands[i]);
        if (sample.length < 4 || new Set(sample.map(o => o.item.skill)).size < 2 || sample.filter(o => o.matched).length / sample.length < .75)
            break;
        band = bands[i + 1];
    }
    const summarize = (sample) => ({
        count: sample.length, independent: sample.filter(o => !o.assisted).length, assisted: sample.filter(o => o.assisted).length,
        independentMatches: sample.filter(o => !o.assisted && o.matched).length,
        assistedMatches: sample.filter(o => o.assisted && o.matched).length,
        first: sample.filter(o => o.first).length, firstIndependentMatches: sample.filter(o => o.first && !o.assisted && o.matched).length,
        repeats: sample.filter(o => !o.first).length,
    });
    const byId = new Map(rows.map(row => [row.id, row]));
    function eligibleReview(row) {
        const source = row.reviewOf ? byId.get(row.reviewOf) : undefined;
        const due = row.reviewKind === 'retention' ? source?.retentionAt : source?.remediationAt;
        return source && due !== undefined && source.lessonId === row.lessonId && row.status === 'complete' &&
            row.objective !== undefined && (row.observedAt ?? 0) >= due;
    }
    const completedDue = new Set(rows.filter(eligibleReview).map(r => r.reviewOf));
    const pending = new Map();
    for (const row of rows.slice().sort((a, b) => (a.observedAt ?? 0) - (b.observedAt ?? 0))) {
        const item = items.get(row.lessonId), at = row.remediationAt ?? row.retentionAt;
        if (!item || !at || row.status !== 'complete' || !row.objective)
            continue;
        if (completedDue.has(row.id))
            pending.delete(item.id);
        else
            pending.set(item.id, { item, source: row, at, kind: row.remediationAt ? 'remediation' : 'retention' });
    }
    const schedule = [...pending.values()].sort((a, b) => a.at - b.at || a.item.id.localeCompare(b.item.id));
    const fresh = catalogue.filter(item => item.role === 'diagnostic' && item.band === band && !history?.incomplete && !knownItems.has(item.id));
    const weak = observations.filter(o => !o.matched && !o.assisted).at(-1)?.item.skill;
    const diagnostic = fresh.find(item => item.skill === weak) ?? fresh[0];
    const next = diagnostic ?? catalogue.find(item => item.role === 'diagnostic' && item.band === band && item.skill === weak) ??
        catalogue.find(item => item.role === 'diagnostic' && item.band === band) ??
        catalogue.filter(item => item.role === 'diagnostic').sort((a, b) => Math.abs(bands.indexOf(a.band) - bands.indexOf(band)) - Math.abs(bands.indexOf(b.band) - bands.indexOf(band)))[0];
    const nextReason = diagnostic ? 'unseen diagnostic' : 'consolidation';
    function compatibleTransfer(source, target) {
        return source.role !== 'transfer' && source.id !== target.id && source.band === target.band && source.skill === target.skill &&
            (!source.transferId || source.transferId === target.id) &&
            !source.contentKeys?.some(key => target.contentKeys?.includes(key));
    }
    const transfers = catalogue.filter(item => item.role === 'transfer' && !history?.incomplete && !knownItems.has(item.id))
        .flatMap(item => {
        const source = observations.filter(o => compatibleTransfer(o.item, item) && o.row.status === 'complete' && !!o.row.objective).at(-1)?.row;
        return source ? [{ item, source }] : [];
    });
    const observedTransfer = observations.filter(o => {
        const source = o.row.sourceAttemptId ? byId.get(o.row.sourceAttemptId) : undefined;
        const sourceItem = source && items.get(source.lessonId);
        return o.item.role === 'transfer' && o.first && source?.status === 'complete' && !!source.objective && !!sourceItem && o.row.transfer &&
            compatibleTransfer(sourceItem, o.item) && rows.indexOf(source) < rows.indexOf(o.row) &&
            (source.observedAt === undefined || o.row.observedAt === undefined || source.observedAt <= o.row.observedAt);
    });
    const pairedTransfers = observedTransfer.filter(o => !o.assisted).flatMap(o => {
        const source = rows.find(row => row.id === o.row.sourceAttemptId);
        return source && !source.assisted && source.objective ? [{ from: source.objective === 'match', to: o.matched }] : [];
    });
    const retentionLinks = new Set();
    const observedRetention = observations.filter(o => {
        const row = o.row;
        if (row.reviewKind !== 'retention' || !row.reviewOf || !eligibleReview(row))
            return false;
        const identity = JSON.stringify([row.reviewOf, o.token, o.assisted, o.matched]);
        if (retentionLinks.has(identity))
            return false;
        retentionLinks.add(identity);
        return true;
    });
    const paths = ['TOEIC', 'TOEFL', 'Cambridge', 'CLES'].map(family => {
        const candidates = catalogue.filter(item => item.profile?.startsWith(family + ':'));
        const distance = (item) => Math.abs(bands.indexOf(item.band) - bands.indexOf(band));
        const score = (item) => distance(item) * 4 + (item.skill === weak ? 0 : 1) + (knownItems.has(item.id) ? 2 : 0);
        const target = candidates.slice().sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0];
        return { family, target, covered: candidates.filter(item => observations.some(o => o.item.id === item.id)).length, planned: candidates.length };
    });
    return { band, basis: firstIndependent.length ? 'Rule-based route from independent first responses' : 'A2 starting route; insufficient independent diagnostic evidence',
        proficiency: 'insufficient evidence', covered: new Set(observations.map(o => o.item.id)).size, total: catalogue.length,
        byBand: bands.map(key => ({ key, ...summarize(observations.filter(o => o.item.band === key)) })),
        bySkill: [...new Set(catalogue.map(item => item.skill))].map(key => ({ key, ...summarize(observations.filter(o => o.item.skill === key)) })),
        recent: summarize(observations.slice(-10)), transfer: summarize(observedTransfer), retention: summarize(observedRetention),
        pairedTransfer: { pairs: pairedTransfers.length, improved: pairedTransfers.filter(row => !row.from && row.to).length },
        retentionStatus: observedRetention.some(o => !o.assisted && o.matched) ? 'independent' : observedRetention.some(o => o.assisted && o.matched) ? 'assisted-only' : 'insufficient evidence',
        due: schedule.filter(entry => entry.at <= now), scheduled: schedule, next, nextReason, transfers, paths,
        missing: ['Independent calibrated language assessment', 'Held-out human voices and tasks', 'Longer follow-up for retention'],
    };
}
