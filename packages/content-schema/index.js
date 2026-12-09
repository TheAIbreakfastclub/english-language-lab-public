const kinds = ['gist', 'detail', 'dictation', 'repeat', 'self-review', 'transfer'];
const word = (value) => typeof value === 'string' && value.trim().length > 0;
const record = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const profiles = ['TOEIC', 'TOEFL', 'Cambridge', 'CLES'];
export function isPack(value) {
    if (!record(value) || value.schemaVersion !== 1 || !word(value.title) || !word(value.revision) ||
        !Array.isArray(value.assets) || !Array.isArray(value.activities) || !value.assets.length ||
        !value.activities.length)
        return false;
    const assets = new Set();
    for (const asset of value.assets) {
        if (!record(asset) || !word(asset.id) || !word(asset.label) || !word(asset.script) ||
            assets.has(asset.id))
            return false;
        assets.add(asset.id);
    }
    const ids = new Set();
    for (const item of value.activities) {
        if (!record(item) || !word(item.id) || ids.has(item.id) || !kinds.includes(item.kind) ||
            !word(item.assetId) || !assets.has(item.assetId) || !word(item.prompt) || !word(item.reveal) ||
            !record(item.constructs) || !Object.keys(item.constructs).length ||
            !Object.entries(item.constructs).every(([key, text]) => profiles.includes(key) && word(text)))
            return false;
        ids.add(item.id);
    }
    return true;
}
export function isLearningPack(value) {
    if (!record(value) || value.schemaVersion !== 2 || !Array.isArray(value.activities))
        return false;
    const activities = value.activities;
    if (!activities.every(item => record(item) &&
        [...kinds, 'minimal-pair', 'connected-speech'].includes(item.kind) &&
        ['A2', 'B1', 'B2', 'C1'].includes(String(item.level)) && word(item.remediation) &&
        record(item.answer) && (item.answer.kind === 'manual' ||
        (item.answer.kind === 'text' && Array.isArray(item.answer.accepted) &&
            item.answer.accepted.length > 0 && item.answer.accepted.every(word)))))
        return false;
    return isPack({ ...value, schemaVersion: 1, activities: activities.map(item => ({ ...item, kind: 'gist' })) });
}
function normalizeAnswer(input) {
    return input.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/[.!?]+$/g, '').trim().replace(/\s+/g, ' ');
}
export function checkAnswer(answer, input) {
    if (answer.kind === 'manual')
        return 'manual';
    const submitted = normalizeAnswer(input.trim());
    return answer.accepted.some(variant => normalizeAnswer(variant) === submitted) ? 'match' : 'review';
}
export const steps = ['perception', 'response', 'correction', 'explanation', 'production', 'self-review', 'retry', 'transfer'];
export { isPackV3, migrateJ2, reviewStructured, } from './v3.js';
