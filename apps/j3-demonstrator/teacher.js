import { decodeDraft, draftKey, encodeDraft } from './drafts.js';
import { caseLimits, exportCasePack, importCasePack } from '../../packages/integration-sdk/casepack.js';
import { inspectWave } from '../../packages/audio-core/index.js';
import { profiles as certificationProfiles } from '../../packages/certification-core/index.js';
import { reviewStructured } from '../../packages/content-schema/v3.js';
const root = document.querySelector('#teacher-studio');
function element(tag, text = '', parent = root) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
}
function field(tag, title) {
    const label = element('label', title);
    const control = element(tag, '', label);
    if (tag === 'textarea')
        control.rows = 3;
    return control;
}
function action(title, run, parent = root) {
    const button = element('button', title, parent);
    button.type = 'button';
    button.onclick = run;
    return button;
}
function options(control, values, label) {
    control.replaceChildren();
    if (label)
        control.add(new Option(label, ''));
    for (const value of values)
        control.add(new Option(value, value));
}
function template(id) {
    return { id, title: 'New activity', skill: 'detail', band: 'A2', prerequisites: [], taskComplexity: 'One response',
        linguisticComplexity: 'Short, familiar English', prompt: 'Listen and answer.', rationale: 'Explain the answer using the recording.',
        certification: { TOEIC: 'toeic-lr:question-response' }, review: 'pending-expert', references: [],
        acceptedVariants: [], answer: { kind: 'choice', options: [{ id: 'one', label: 'First answer' }, { id: 'two', label: 'Second answer' }], correct: 'one' },
        tier: 'practice' };
}
let draft = { format: 'ell-casepack', version: 1,
    content: { schemaVersion: 3, revision: 'teacher-draft', title: 'General English practice', references: [], lessons: [] },
    media: [], remediation: {} };
let editing = '';
let referenceEditing = '';
let serial = 0;
let job;
const previewUrls = [];
const status = element('p');
status.setAttribute('role', 'status');
const buttons = element('div');
element('p', 'Exported CasePacks contain answer keys and their reference audio. Share them only with intended recipients.');
const recovery = element('div');
element('p', 'Draft recovery is optional. Saving a recovery copy stores text, answer keys and reference metadata on this browser. WAVs must be reattached after recovery.', recovery);
let lastSnapshot = null;
let snapshotChanged = false;
const selection = field('select', 'Activity');
const packName = field('input', 'CasePack title');
const title = field('input', 'Activity title');
const prompt = field('textarea', 'Learner instructions');
const skill = field('input', 'Skill');
const band = field('select', 'Intended task-design band');
options(band, ['A2', 'B1', 'B2', 'C1']);
const linguistic = field('input', 'Linguistic complexity');
const complexity = field('input', 'Task complexity');
const answer = field('textarea', 'Structured answer and accepted responses (JSON)');
const explanation = field('textarea', 'Explanation');
const remediation = field('textarea', 'Remediation');
const referenceIds = field('input', 'Reference identifiers (comma-separated)');
const prerequisites = field('input', 'Prerequisite activity identifiers (comma-separated)');
const transfer = field('input', 'Transfer target identifier');
const tier = field('select', 'Activity role');
options(tier, ['practice', 'transfer']);
const mapping = field('select', 'Certification construct and task format');
const knownMappings = certificationProfiles.flatMap(profile => profile.formats.map(format => [profile.family, profile.id + ':' + format]));
options(mapping, knownMappings.map(([, value]) => value), 'Retain imported mappings');
const activityActions = element('div');
element('h3', 'Reference audio');
element('p', 'Use an original or rights-cleared PCM WAV of up to five minutes, within the CasePack byte budget. Audio stays in this tab until you export a CasePack.');
const refSelect = field('select', 'Reference to edit');
const waveform = field('input', 'Import a PCM WAV as a new reference');
waveform.type = 'file';
waveform.accept = '.wav,audio/wav';
const speaker = field('input', 'Speaker identifier');
const variety = field('input', 'Documented variety');
const origin = field('select', 'Recording origin');
options(origin, ['human-unreviewed', 'synthetic-practice', 'user-import']);
const provenance = field('textarea', 'Rights and recording provenance');
const script = field('textarea', 'Transcript');
const segments = field('textarea', 'Timestamped segments as JSON objects with start, end and text');
const referenceActions = element('div');
const importFile = field('input', 'Import CasePack v1');
importFile.type = 'file';
importFile.accept = '.json,.ellcase,application/json';
const preview = element('div');
function stopPreview() {
    for (const player of preview.querySelectorAll('audio')) {
        player.pause();
        player.removeAttribute('src');
        player.load();
    }
    preview.replaceChildren();
    for (const url of previewUrls.splice(0))
        URL.revokeObjectURL(url);
}
function cancel() {
    job?.abort();
    stopPreview();
}
function message(text) { status.textContent = text; }
function fresh(prefix, existing) {
    let name;
    do {
        name = prefix + '-' + ++serial;
    } while (existing.some(item => item.id === name));
    return name;
}
function loadActivity(id) {
    editing = id;
    options(selection, draft.content.lessons.map(row => row.id), 'Choose an activity');
    selection.value = editing;
    const row = draft.content.lessons.find(item => item.id === id) ?? template('');
    packName.value = draft.content.title;
    title.value = row.title;
    prompt.value = row.prompt;
    skill.value = row.skill;
    band.value = row.band;
    linguistic.value = row.linguisticComplexity;
    complexity.value = row.taskComplexity;
    answer.value = JSON.stringify(row.answer, null, 2);
    explanation.value = row.rationale;
    remediation.value = draft.remediation[id] ?? '';
    referenceIds.value = row.references.join(', ');
    prerequisites.value = row.prerequisites.join(', ');
    transfer.value = row.transfer ?? '';
    tier.value = row.tier;
    mapping.value = Object.keys(row.certification).length === 1 ? Object.values(row.certification)[0] : '';
    if (mapping.selectedIndex < 0)
        mapping.value = '';
}
function list(value) { return value.split(',').map(s => s.trim()).filter(Boolean); }
function saveActivity() {
    if (!editing)
        return false;
    const row = draft.content.lessons.find(item => item.id === editing);
    let spec;
    try {
        spec = JSON.parse(answer.value);
    }
    catch {
        message('Structured answer contains invalid JSON.');
        return false;
    }
    const match = knownMappings.find(([, value]) => value === mapping.value);
    const references = list(referenceIds.value);
    Object.assign(row, { title: title.value, prompt: prompt.value, skill: skill.value, band: band.value, tier: tier.value,
        linguisticComplexity: linguistic.value, taskComplexity: complexity.value, answer: spec, rationale: explanation.value,
        references, prerequisites: list(prerequisites.value), transfer: transfer.value.trim() || undefined,
        certification: match ? { [match[0]]: match[1] } : row.certification });
    draft.remediation[editing] = remediation.value;
    draft.content.title = packName.value;
    return true;
}
function loadReference(id) {
    referenceEditing = id;
    options(refSelect, draft.content.references.map(row => row.id), 'New reference');
    refSelect.value = id;
    const row = draft.content.references.find(item => item.id === id);
    speaker.value = row?.speakerId ?? '';
    variety.value = row?.variety ?? '';
    origin.value = row?.origin ?? 'human-unreviewed';
    provenance.value = row?.provenance ?? '';
    script.value = row?.script ?? '';
    segments.value = JSON.stringify(draft.media.find(ref => ref.id === id)?.segments ?? [], null, 2);
}
function metadata() {
    if (![speaker.value, variety.value, provenance.value, script.value].every(value => value.trim())) {
        message('Add speaker, variety, rights provenance and transcript.');
        return;
    }
    try {
        const list = JSON.parse(segments.value);
        if (!Array.isArray(list))
            throw Error();
        return { speakerId: speaker.value, variety: variety.value, provenance: provenance.value, script: script.value,
            origin: origin.value, segments: list };
    }
    catch {
        message('Segments must be a JSON array.');
        return;
    }
}
action('Create activity', () => {
    cancel();
    if (editing && !saveActivity())
        return;
    if (draft.content.lessons.length >= caseLimits.activities) {
        message('Activity limit reached.');
        return;
    }
    const id = fresh('activity', draft.content.lessons);
    draft.content.lessons.push(template(id));
    loadActivity(id);
}, buttons);
action('Save activity', () => { cancel(); if (saveActivity())
    message('Draft saved in this tab.'); }, activityActions);
action('Duplicate activity', () => {
    cancel();
    if (!saveActivity() || draft.content.lessons.length >= caseLimits.activities)
        return;
    const source = draft.content.lessons.find(item => item.id === editing);
    const id = fresh('activity', draft.content.lessons);
    draft.content.lessons.push({ ...structuredClone(source), id, title: source.title + ' (copy)', tier: 'practice', transfer: undefined });
    draft.remediation[id] = draft.remediation[editing];
    loadActivity(id);
}, activityActions);
action('Delete activity', () => {
    cancel();
    draft.content.lessons = draft.content.lessons.filter(row => row.id !== editing);
    for (const row of draft.content.lessons) {
        row.prerequisites = row.prerequisites.filter(id => id !== editing);
        if (row.transfer === editing)
            delete row.transfer;
        if (row.tier === 'transfer' && !draft.content.lessons.some(source => source.transfer === row.id))
            row.tier = 'practice';
    }
    delete draft.remediation[editing];
    loadActivity(draft.content.lessons[0]?.id ?? '');
    message('Activity deleted. CasePack changes are local.');
}, activityActions);
selection.onchange = () => {
    cancel();
    const next = selection.value;
    if (editing && !saveActivity()) {
        selection.value = editing;
        return;
    }
    loadActivity(next);
};
refSelect.onchange = () => { cancel(); loadReference(refSelect.value); };
action('Save reference details', () => {
    cancel();
    const row = draft.content.references.find(ref => ref.id === referenceEditing), details = metadata();
    if (!row || !details)
        return;
    const { segments, ...manifest } = details;
    Object.assign(row, manifest);
    draft.media.find(ref => ref.id === row.id).segments = segments;
    message('Reference details saved in this tab.');
}, referenceActions);
action('Add selected WAV reference', () => void (async () => {
    cancel();
    const details = metadata(), file = waveform.files?.[0];
    if (!details || !file)
        return;
    if (file.size > caseLimits.file || (draft.media.length >= caseLimits.resources &&
        !draft.media.some(ref => ref.id === referenceEditing && !ref.wav)) ||
        draft.media.reduce((sum, row) => sum + Math.floor(row.wav.length * 3 / 4), file.size) > caseLimits.media) {
        message('The audio exceeds the CasePack limits.');
        return;
    }
    const current = job = new AbortController();
    const info = await inspectWave(file, current.signal, 'reference');
    if (current.signal.aborted)
        return;
    if (info.kind !== 'ok') {
        message('Select a supported PCM WAV.');
        return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (current.signal.aborted)
        return;
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192)
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    const missing = draft.media.find(ref => ref.id === referenceEditing && !ref.wav);
    const id = missing?.id ?? fresh('reference', draft.content.references);
    const { segments, ...manifest } = details;
    const reference = { id, assetPath: id + '.wav', ...manifest };
    if (missing) {
        Object.assign(draft.content.references.find(ref => ref.id === id), reference);
        Object.assign(missing, { wav: btoa(binary), segments });
    }
    else {
        draft.content.references.push(reference);
        draft.media.push({ id, wav: btoa(binary), segments });
    }
    loadReference(id);
    if (editing && !referenceIds.value.trim())
        referenceIds.value = id;
    waveform.value = '';
    message('WAV added: ' + id + '.');
})().catch(() => message('Unable to read the selected WAV.')), referenceActions);
action('Remove unused reference', () => {
    cancel();
    if (editing && !saveActivity())
        return;
    if (draft.content.lessons.some(row => row.references.includes(referenceEditing))) {
        message('Remove the reference from activities before deleting it.');
        return;
    }
    draft.media = draft.media.filter(row => row.id !== referenceEditing);
    draft.content.references = draft.content.references.filter(row => row.id !== referenceEditing);
    loadReference('');
}, referenceActions);
function report(result) {
    message(result.kind === 'ok' ? 'CasePack validated. Human review pending.' :
        'Validation failed: ' + result.code + (result.path ? ' (' + result.path + ')' : '') + '.');
}
importFile.onchange = () => void (async () => {
    cancel();
    const file = importFile.files?.[0];
    importFile.value = '';
    if (!file)
        return;
    if (file.size > caseLimits.json) {
        message('CasePack exceeds the import limit.');
        return;
    }
    const current = job = new AbortController();
    const result = await importCasePack(await file.text(), current.signal);
    if (current.signal.aborted)
        return;
    if (result.kind === 'ok') {
        draft = result.pack;
        loadActivity(draft.content.lessons[0].id);
        loadReference('');
    }
    report(result);
})().catch(() => message('Unable to read the selected CasePack.'));
function showPreview(result) {
    const lesson = result.pack.content.lessons.find(row => row.id === editing);
    element('h3', lesson.title, preview);
    element('p', lesson.prompt, preview);
    element('p', 'Learner preview · Human review pending. Responses do not enter local progress.', preview);
    const refs = element('select', '', preview);
    refs.setAttribute('aria-label', 'Preview reference');
    options(refs, lesson.trials ? lesson.trials.map(trial => trial.reference) : lesson.references);
    const task = element('div', '', preview);
    function render() {
        task.replaceChildren();
        const reference = result.pack.content.references.find(row => row.id === refs.value);
        element('p', 'Reference: ' + reference.origin, task);
        const player = element('audio', '', task);
        player.controls = true;
        player.preload = 'metadata';
        player.src = referenceUrl(reference.id);
        player.setAttribute('aria-label', 'Reference audio');
        const transcript = element('details', '', task);
        element('summary', 'Show transcript', transcript);
        element('p', reference.script, transcript);
        for (const segment of result.pack.media.find(row => row.id === reference.id).segments) {
            action(segment.start + '–' + segment.end + ' s · ' + segment.text, () => {
                if (Number.isFinite(player.duration))
                    player.currentTime = segment.start;
            }, transcript);
        }
        const spec = lesson.answer;
        const trial = lesson.trials?.find(row => row.reference === reference.id);
        const scoring = spec.kind === 'choice' && trial ? { ...spec, correct: trial.correct } : spec;
        const values = [];
        function responseField(label) {
            const row = element('label', label, task);
            const input = element('input', '', row);
            values.push(input);
        }
        if ('options' in scoring)
            for (const option of scoring.options)
                element('p', option.id + ' · ' + option.label, task);
        if (scoring.kind === 'manual') {
            scoring.rubric.forEach(criterion => element('p', criterion, task));
            responseField('Private self-review');
        }
        else if (scoring.kind === 'slots')
            scoring.slots.forEach(slot => responseField(slot.label));
        else
            responseField(scoring.kind === 'sequence' || scoring.kind === 'selection' ? 'Option identifiers (comma-separated)' : 'Your response');
        const feedback = element('p', '', task);
        feedback.setAttribute('role', 'status');
        action('Check response', () => {
            const value = values[0].value;
            let response;
            switch (scoring.kind) {
                case 'slots':
                    response = { kind: 'slots', value: values.map(input => input.value) };
                    break;
                case 'selection':
                case 'sequence':
                    response = { kind: scoring.kind, value: list(value) };
                    break;
                case 'manual':
                    response = { kind: 'manual', reflection: value };
                    break;
                default: response = { kind: scoring.kind, value };
            }
            const outcome = reviewStructured(scoring, response);
            feedback.textContent = outcome === 'invalid' ? 'Complete the response in the requested format.' :
                outcome === 'manual' ? 'Self-review only.' : outcome === 'match' ? 'Matches the answer key. ' + lesson.rationale :
                    'Review the response. ' + lesson.rationale + ' ' + result.pack.remediation[lesson.id];
        }, task);
    }
    const urls = new Map();
    function referenceUrl(id) {
        let url = urls.get(id);
        if (!url) {
            url = URL.createObjectURL(result.audio.get(id));
            urls.set(id, url);
            previewUrls.push(url);
        }
        return url;
    }
    refs.onchange = () => { task.querySelector('audio')?.pause(); render(); };
    render();
}
function validate(next) {
    void (async () => {
        cancel();
        if (editing && !saveActivity())
            return;
        if (next === 'preview' && !editing) {
            message('Choose an activity to preview.');
            return;
        }
        const current = job = new AbortController();
        const result = await importCasePack(JSON.stringify(draft), current.signal);
        if (current.signal.aborted)
            return;
        report(result);
        if (result.kind !== 'ok')
            return;
        if (next === 'preview')
            showPreview(result);
        if (next === 'export') {
            const exported = await exportCasePack(result.pack, current.signal);
            if (current.signal.aborted || exported.kind !== 'ok')
                return;
            const url = URL.createObjectURL(new Blob([exported.json], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = result.pack.content.revision + '.ellcase.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    })().catch(() => message('Unable to process the CasePack.'));
}
action('Validate CasePack', () => validate('validate'), buttons);
action('Preview as learner', () => validate('preview'), buttons);
action('Export CasePack', () => validate('export'), buttons);
async function updateRecovery(remove) {
    if (!navigator.locks) {
        message('Coordinated draft storage is unavailable in this browser.');
        return;
    }
    if (!remove && editing && !saveActivity())
        return;
    const snapshot = remove ? undefined : encodeDraft(draft);
    if (!remove && !snapshot) {
        message('Draft text exceeds the recovery size limit.');
        return;
    }
    try {
        await navigator.locks.request(draftKey, () => {
            const current = localStorage.getItem(draftKey);
            if (!remove && (snapshotChanged || current !== lastSnapshot)) {
                message('A saved recovery copy already exists or changed in another tab. Restore it or delete it before saving.');
                return;
            }
            if (remove)
                localStorage.removeItem(draftKey);
            else
                localStorage.setItem(draftKey, snapshot);
            lastSnapshot = snapshot ?? null;
            snapshotChanged = false;
            message(remove ? 'Saved draft removed.' : 'Recovery copy saved on this browser. No reference WAVs were saved.');
        });
    }
    catch {
        message('Draft storage is unavailable or full. The current draft remains open.');
    }
}
action('Save recovery copy', () => void updateRecovery(false), recovery);
action('Restore saved draft', () => {
    try {
        const current = localStorage.getItem(draftKey);
        if (!current) {
            message('No saved draft found.');
            return;
        }
        const restored = decodeDraft(current);
        if (!restored) {
            message('The saved draft is damaged or uses an unsupported version.');
            return;
        }
        cancel();
        draft = restored;
        lastSnapshot = current;
        snapshotChanged = false;
        loadActivity(draft.content.lessons[0]?.id ?? '');
        loadReference(draft.content.references[0]?.id ?? '');
        message('Draft restored. Select each reference and reattach its WAV before validating or previewing.');
    }
    catch {
        message('Draft storage is unavailable.');
    }
}, recovery);
action('Delete saved draft', () => void updateRecovery(true), recovery);
window.addEventListener('storage', event => {
    if (event.key === draftKey || event.key === null)
        snapshotChanged = true;
});
window.addEventListener('pagehide', cancel);
loadActivity('');
loadReference('');
