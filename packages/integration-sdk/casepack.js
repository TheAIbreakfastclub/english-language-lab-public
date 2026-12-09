import { inspectWave } from '../audio-core/index.js';
import { formats, profiles } from '../certification-core/index.js';
import { isPackV3 } from '../content-schema/v3.js';
export const caseLimits = Object.freeze({ json: 20 * 1024 * 1024, media: 12 * 1024 * 1024,
    file: 10 * 1024 * 1024, resources: 48, activities: 64, segments: 64 });
const fail = (code, path = '') => ({ kind: 'error', code, path });
const id = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,80}$/.test(v);
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const note = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 12000;
// Raw JSON is the only import boundary. Limit depth before handing data to recursive schemas.
function safe(value, depth = 0) {
    if (depth > 14)
        return false;
    if (Array.isArray(value))
        return value.length <= 256 && value.every(item => safe(item, depth + 1));
    if (object(value)) {
        const keys = Object.keys(value);
        return keys.length <= 96 && keys.every(key => !['__proto__', 'constructor', 'prototype'].includes(key) &&
            safe(value[key], depth + 1));
    }
    return value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);
}
export async function importCasePack(json, signal) {
    if (signal?.aborted)
        return fail('cancelled');
    if (typeof json !== 'string' || json.length > caseLimits.json ||
        new TextEncoder().encode(json).byteLength > caseLimits.json)
        return fail('size');
    let envelope;
    try {
        envelope = JSON.parse(json);
    }
    catch {
        return fail('syntax');
    }
    if (!object(envelope) || envelope.format !== 'ell-casepack' || envelope.version !== 1)
        return fail('version');
    if (!safe(envelope))
        return fail('unsafe-data');
    const { content, media, remediation } = envelope;
    if (!object(content) || content.schemaVersion !== 3)
        return fail('version', 'content');
    if (!Array.isArray(content.references) || !Array.isArray(content.lessons) || !Array.isArray(media) ||
        !object(remediation))
        return fail('content');
    if (content.references.length > caseLimits.resources || media.length > caseLimits.resources ||
        content.lessons.length > caseLimits.activities)
        return fail('size');
    for (const reference of content.references) {
        if (!object(reference) || !note(reference.provenance) || !note(reference.script) ||
            !['human-unreviewed', 'synthetic-practice', 'user-import'].includes(String(reference.origin)))
            return fail('provenance', 'references');
        // Paths are identifiers only. Hosts must never use them to fetch imported assets.
        if (!id(reference.id) || reference.assetPath !== reference.id + '.wav')
            return fail('media', 'references');
    }
    if (!isPackV3(content))
        return fail('content', 'content');
    const lessons = new Map(content.lessons.map(lesson => [lesson.id, lesson]));
    for (const [key, value] of Object.entries(remediation)) {
        if (!lessons.has(key) || !note(value))
            return fail('content', 'remediation.' + key);
    }
    for (const lesson of content.lessons) {
        if (lesson.review !== 'pending-expert' || !note(remediation[lesson.id]))
            return fail('provenance', lesson.id);
        for (const [family, mapping] of Object.entries(lesson.certification)) {
            const [profileId, task, ...extra] = mapping.split(':');
            const profile = profiles.find(row => row.id === profileId && row.family === family);
            if (extra.length || !profile?.formats.some(format => format === task && formats[format][1] === lesson.answer.kind))
                return fail('certification', lesson.id);
        }
        if (lesson.tier === 'transfer' && !content.lessons.some(source => source.transfer === lesson.id))
            return fail('transfer', lesson.id);
    }
    const refs = new Set(content.references.map(ref => ref.id));
    const sources = new Map();
    let total = 0;
    for (const entry of media) {
        if (!object(entry) || !id(entry.id) || !refs.has(entry.id) || sources.has(entry.id) ||
            typeof entry.wav !== 'string' || !entry.wav.length || entry.wav.length % 4 ||
            !Array.isArray(entry.segments))
            return fail('media', 'media');
        const size = entry.wav.length / 4 * 3 - (entry.wav.endsWith('==') ? 2 : entry.wav.endsWith('=') ? 1 : 0);
        total += size;
        if (size > caseLimits.file || total > caseLimits.media ||
            entry.segments.length > caseLimits.segments)
            return fail('size', entry.id);
        sources.set(entry.id, { id: entry.id, wav: entry.wav, segments: entry.segments });
    }
    if (sources.size !== refs.size)
        return fail('media', 'missing reference');
    const audio = new Map();
    for (const entry of sources.values()) {
        if (signal?.aborted)
            return fail('cancelled');
        let decoded;
        try {
            decoded = atob(entry.wav);
            if (btoa(decoded) !== entry.wav)
                return fail('media', entry.id);
        }
        catch {
            return fail('media', entry.id);
        }
        const blob = new Blob([Uint8Array.from(decoded, char => char.charCodeAt(0))], { type: 'audio/wav' });
        const info = await inspectWave(blob, signal, 'reference');
        if (signal?.aborted)
            return fail('cancelled');
        if (info.kind !== 'ok')
            return fail('media', entry.id);
        const duration = info.value.frames / info.value.sampleRateHz;
        let previous = 0;
        for (const segment of entry.segments) {
            if (!segment || !Number.isFinite(segment.start) || !Number.isFinite(segment.end) ||
                segment.start < previous || segment.end <= segment.start || segment.end > duration ||
                !note(segment.text))
                return fail('timestamps', entry.id);
            previous = segment.end;
        }
        audio.set(entry.id, blob);
    }
    for (const lesson of content.lessons) {
        if (!lesson.transfer)
            continue;
        const target = lessons.get(lesson.transfer);
        if (target.references.some(ref => lesson.references.some(source => sources.get(ref).wav === sources.get(source).wav)))
            return fail('transfer', lesson.id);
    }
    return { kind: 'ok', pack: { format: 'ell-casepack', version: 1, content, media: [...sources.values()],
            remediation: remediation }, audio };
}
export async function exportCasePack(pack, signal) {
    const json = JSON.stringify(pack);
    const result = await importCasePack(json, signal);
    return result.kind === 'ok' ? { kind: 'ok', json } : result;
}
