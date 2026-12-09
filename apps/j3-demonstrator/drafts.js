import { caseLimits } from '../../packages/integration-sdk/casepack.js';
export const draftKey = 'ell:teacher:draft';
const maxChars = 240_000;
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const plain = (value) => typeof value === 'string' ? value : '';
const strings = (value) => Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
const validId = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,80}$/.test(value) &&
    !['constructor', 'prototype'].includes(value);
function answerShape(value) {
    if (!object(value))
        return { kind: 'manual', rubric: [] };
    const items = Array.isArray(value.options) ? value.options.filter(object).map(row => ({ id: plain(row.id), label: plain(row.label) })) : [];
    switch (value.kind) {
        case 'choice': return { kind: value.kind, options: items, correct: plain(value.correct) };
        case 'selection':
        case 'sequence': return { kind: value.kind, options: items, correct: strings(value.correct) };
        case 'slots': return { kind: value.kind, slots: Array.isArray(value.slots) ? value.slots.filter(object).map(row => ({ label: plain(row.label), accepted: strings(row.accepted) })) : [] };
        case 'dictation': return { kind: value.kind, accepted: strings(value.accepted) };
        default: return { kind: 'manual', rubric: strings(value.rubric) };
    }
}
function lessonShape(row) {
    const { id, title, skill, band, taskComplexity, linguisticComplexity, prompt, rationale, transfer, tier } = row;
    return { id: plain(id), title: plain(title), skill: plain(skill), band,
        taskComplexity: plain(taskComplexity), linguisticComplexity: plain(linguisticComplexity),
        prompt: plain(prompt), rationale: plain(rationale), transfer: plain(transfer) || undefined, tier, review: 'pending-expert',
        prerequisites: strings(row.prerequisites), references: strings(row.references), acceptedVariants: strings(row.acceptedVariants),
        certification: Object.fromEntries(['TOEIC', 'TOEFL', 'Cambridge', 'CLES'].flatMap(key => object(row.certification) && typeof row.certification[key] === 'string' ? [[key, row.certification[key]]] : [])),
        answer: answerShape(row.answer),
        trials: Array.isArray(row.trials) ? row.trials.filter(object).map(trial => ({ reference: plain(trial.reference), correct: plain(trial.correct) })) : undefined };
}
function referenceShape(row) {
    return { id: plain(row.id), assetPath: plain(row.id) + '.wav', speakerId: plain(row.speakerId), variety: plain(row.variety),
        script: plain(row.script), origin: row.origin, provenance: plain(row.provenance) };
}
const segmentShape = (rows) => Array.isArray(rows) ? rows.filter(object).slice(0, caseLimits.segments)
    .filter(row => typeof row.start === 'number' && typeof row.end === 'number')
    .map(row => ({ start: Number(row.start), end: Number(row.end), text: plain(row.text) })) : [];
function project(draft) {
    return { format: 'ell-teacher-draft', version: 2, content: { schemaVersion: 3, revision: plain(draft.content.revision),
            title: plain(draft.content.title), references: draft.content.references.map(referenceShape),
            lessons: draft.content.lessons.map(lessonShape) },
        segments: Object.fromEntries(draft.media.map(row => [row.id, segmentShape(row.segments)])),
        remediation: Object.fromEntries(draft.content.lessons.map(row => [row.id, plain(draft.remediation[row.id])])) };
}
export function encodeDraft(draft) {
    const json = JSON.stringify(project(draft));
    return json.length <= maxChars ? json : undefined;
}
export function decodeDraft(json) {
    if (json.length > maxChars)
        return;
    let raw;
    try {
        raw = JSON.parse(json);
    }
    catch {
        return;
    }
    if (!object(raw) || raw.format !== 'ell-teacher-draft' || ![1, 2].includes(Number(raw.version)))
        return;
    const content = raw.content;
    if (!object(content) || content.schemaVersion !== 3 || !validId(content.revision) ||
        !Array.isArray(content.references) || !Array.isArray(content.lessons) ||
        content.references.length > caseLimits.resources || content.lessons.length > caseLimits.activities ||
        !content.references.every(row => object(row) && validId(row.id) &&
            ['human-unreviewed', 'synthetic-practice', 'user-import'].includes(String(row.origin))) ||
        !content.lessons.every(row => object(row) && validId(row.id) &&
            ['A2', 'B1', 'B2', 'C1'].includes(String(row.band)) && ['practice', 'transfer'].includes(String(row.tier))))
        return;
    if (new Set(content.references.map(row => row.id)).size !== content.references.length ||
        new Set(content.lessons.map(row => row.id)).size !== content.lessons.length)
        return;
    const remediation = object(raw.remediation) ? raw.remediation : {};
    // v1 drafts use an optional media array of segment metadata. Bytes are always ignored.
    const storedSegments = raw.version === 1 && Array.isArray(raw.media) ?
        Object.fromEntries(raw.media.filter(object).map(row => [plain(row.id), row.segments])) :
        object(raw.segments) ? raw.segments : {};
    return { format: 'ell-casepack', version: 1,
        content: { schemaVersion: 3, revision: plain(content.revision), title: plain(content.title),
            references: content.references.map(referenceShape), lessons: content.lessons.map(lessonShape) },
        media: content.references.map(ref => ({ id: ref.id, wav: '', segments: segmentShape(storedSegments[ref.id]) })),
        remediation: Object.fromEntries(content.lessons.map(lesson => [lesson.id, plain(remediation[lesson.id])])) };
}
