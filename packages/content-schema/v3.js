const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const list = (value) => Array.isArray(value) && value.every(text);
const nonempty = (value) => list(value) && value.length > 0;
const unique = (values) => new Set(values).size === values.length;
const identifier = (value) => text(value) && /^[a-z0-9][a-z0-9-]{0,80}$/.test(value);
function validAnswer(a) {
    if (!object(a))
        return false;
    if (a.kind === 'manual')
        return nonempty(a.rubric);
    if (a.kind === 'dictation')
        return nonempty(a.accepted);
    if (a.kind === 'slots')
        return Array.isArray(a.slots) && a.slots.length > 0 &&
            a.slots.every(slot => object(slot) && text(slot.label) && nonempty(slot.accepted));
    if (!Array.isArray(a.options) || a.options.length < 2 ||
        !a.options.every(option => object(option) && identifier(option.id) && text(option.label)))
        return false;
    const ids = a.options.map(option => option.id);
    if (!unique(ids))
        return false;
    if (a.kind === 'choice')
        return text(a.correct) && ids.includes(a.correct);
    return (a.kind === 'selection' || a.kind === 'sequence') && nonempty(a.correct) &&
        unique(a.correct) && a.correct.every(id => ids.includes(id)) &&
        (a.kind !== 'sequence' || a.correct.length === ids.length);
}
export function isPackV3(data) {
    if (!object(data) || data.schemaVersion !== 3 || !identifier(data.revision) || !text(data.title) ||
        !Array.isArray(data.references) || !data.references.length || data.references.length > 2000 ||
        !Array.isArray(data.lessons) || !data.lessons.length || data.lessons.length > 1000)
        return false;
    const refs = new Map();
    for (const ref of data.references) {
        if (!object(ref) || !identifier(ref.id) || refs.has(ref.id) || !text(ref.speakerId) || !text(ref.variety) ||
            !text(ref.script) || !text(ref.provenance) ||
            !['human-validated', 'human-unreviewed', 'synthetic-practice', 'user-import', 'research-only'].includes(String(ref.origin)) ||
            (ref.assetPath !== undefined && (!text(ref.assetPath) || !/^[a-z0-9-]+\.wav$/.test(ref.assetPath))))
            return false;
        refs.set(ref.id, normalize(ref.script));
    }
    const lessons = new Map();
    for (const activity of data.lessons) {
        if (!object(activity) || !identifier(activity.id) || lessons.has(activity.id) ||
            ![activity.title, activity.skill, activity.taskComplexity, activity.linguisticComplexity, activity.prompt, activity.rationale].every(text) ||
            !['A2', 'B1', 'B2', 'C1'].includes(String(activity.band)) ||
            !['pending-expert', 'expert-reviewed'].includes(String(activity.review)) ||
            !['practice', 'transfer'].includes(String(activity.tier)) || !list(activity.prerequisites) ||
            !unique(activity.prerequisites) || !list(activity.acceptedVariants) ||
            !object(activity.certification) || !Object.keys(activity.certification).length ||
            !Object.entries(activity.certification).every(([k, v]) => ['TOEIC', 'TOEFL', 'Cambridge', 'CLES'].includes(k) && text(v)) ||
            !nonempty(activity.references) || !unique(activity.references) ||
            !activity.references.every(id => refs.has(id)) || !validAnswer(activity.answer))
            return false;
        if (activity.trials !== undefined) {
            if (!Array.isArray(activity.trials) || activity.trials.length < 2 || activity.answer.kind !== 'choice')
                return false;
            const optionIds = activity.answer.options.map(option => option.id);
            if (!activity.trials.every(trial => object(trial) && text(trial.reference) && activity.references.includes(trial.reference) &&
                text(trial.correct) && optionIds.includes(trial.correct)))
                return false;
            const trialRefs = activity.trials.map(trial => trial.reference);
            if (!unique(trialRefs) || new Set(activity.trials.map(trial => trial.correct)).size !== optionIds.length)
                return false;
        }
        lessons.set(activity.id, activity);
    }
    for (const lesson of lessons.values()) {
        if (lesson.prerequisites.some(id => !lessons.has(id) || id === lesson.id))
            return false;
        if (lesson.transfer !== undefined) {
            const transfer = lessons.get(lesson.transfer);
            if (!transfer || transfer.tier !== 'transfer' || lesson.tier !== 'practice' || transfer.skill !== lesson.skill ||
                transfer.band !== lesson.band || !transfer.prerequisites.includes(lesson.id) ||
                transfer.references.some(id => lesson.references.some(source => refs.get(id) === refs.get(source))))
                return false;
        }
    }
    const visited = new Set();
    const visiting = new Set();
    function visit(id) {
        if (visited.has(id))
            return true;
        if (visiting.has(id))
            return false;
        visiting.add(id);
        if (!lessons.get(id).prerequisites.every(visit))
            return false;
        visiting.delete(id);
        visited.add(id);
        return true;
    }
    return [...lessons.keys()].every(visit);
}
const normalize = (value) => value.normalize('NFKC').toLowerCase().trim()
    .replace(/[’‘]/g, "'").replace(/[.!?]+$/g, '').trim().replace(/\s+/g, ' ');
const accepts = (values, input) => values.some(value => normalize(value) === normalize(input));
export function reviewStructured(answer, response) {
    if (answer.kind !== response.kind)
        return 'invalid';
    switch (answer.kind) {
        case 'manual': return response.kind === 'manual' && text(response.reflection) ? 'manual' : 'invalid';
        case 'choice': return response.kind === 'choice' && answer.options.some(option => option.id === response.value)
            ? answer.correct === response.value ? 'match' : 'review' : 'invalid';
        case 'dictation': return response.kind === 'dictation' && text(response.value)
            ? accepts(answer.accepted, response.value) ? 'match' : 'review' : 'invalid';
        case 'slots': return response.kind === 'slots' && response.value.length === answer.slots.length && nonempty(response.value)
            ? answer.slots.every((slot, i) => accepts(slot.accepted, response.value[i])) ? 'match' : 'review' : 'invalid';
        case 'selection':
        case 'sequence': {
            if (response.kind !== answer.kind || !Array.isArray(response.value) || !nonempty(response.value) ||
                !unique(response.value) || !response.value.every(v => answer.options.some(o => o.id === v)) ||
                (answer.kind === 'sequence' && response.value.length !== answer.options.length))
                return 'invalid';
            const matches = response.value.length === answer.correct.length &&
                (answer.kind === 'selection' ? response.value.every(v => answer.correct.includes(v)) :
                    response.value.every((v, i) => v === answer.correct[i]));
            return matches ? 'match' : 'review';
        }
    }
}
export function migrateJ2(pack) {
    return {
        schemaVersion: 3, revision: 'legacy-j2-' + pack.revision.replace(/[^a-z0-9-]/gi, '-').toLowerCase(), title: pack.title,
        references: pack.assets.map(asset => ({
            id: asset.id, speakerId: 'flite-cmu-us-slt', variety: 'en-US synthetic', origin: 'synthetic-practice',
            script: asset.script, provenance: 'J2 reference manifest; provisional synthesis',
        })),
        lessons: pack.activities.map(activity => ({
            id: activity.id, title: activity.id, skill: activity.kind, band: activity.level, prerequisites: [],
            taskComplexity: 'Imported J2 label, pending re-evaluation',
            linguisticComplexity: 'Imported J2 script, pending expert review',
            prompt: activity.prompt, rationale: activity.reveal + ' ' + activity.remediation,
            certification: activity.constructs, review: 'pending-expert', references: [activity.assetId],
            acceptedVariants: [], tier: activity.kind === 'transfer' ? 'transfer' : 'practice',
            answer: activity.answer.kind === 'text' ? { kind: 'dictation', accepted: activity.answer.accepted }
                : { kind: 'manual', rubric: [activity.reveal, activity.remediation] },
        })),
    };
}
