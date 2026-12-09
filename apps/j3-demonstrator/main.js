import { learningPlan, disclaimer } from '../../packages/learning-core/adaptive.js';
import { profiles, evidenceId } from '../../packages/certification-core/index.js';
import { mountCertification } from './certification.js';
import { mountShadow } from './shadow.js';
import { listeningControls, playbackEvidence } from '../../packages/listening-core/index.js';
import { mountPhoneticsLab } from './lab.js?v=rc23';
import { AudioSession, fetchReference } from '../../packages/audio-core/index.js';
import { isPackV3 } from '../../packages/content-schema/index.js';
import { createCoordinatedEvidenceStore } from '../../packages/learning-core/coordinated.js';
import { evidenceFor } from '../../packages/learning-core/evidence.js';
import { currentAnswer, startSession, transition } from '../../packages/pedagogical-harness/v3.js';
function $(id) {
    return document.getElementById(id);
}
const player = $('player');
const audio = new AudioSession(player);
const selector = $('activity');
$('begin').disabled = true;
$('phase').textContent = 'Loading practice activities…';
const mode = $('mode');
const fields = $('response-fields');
const status = $('audio-status');
let pack;
let lesson;
let session;
let adaptivePack;
let reviewLink;
let recordedTake = false, replayedTake = false, replayPending = false;
let evidence;
let readResponse;
let pending;
let readyReference;
let playingReference;
let recording = false;
let recordingVersion = 0;
let exposure = playbackEvidence();
let playTicket;
let listening;
let listeningMappings = {};
let policies = {};
let listenedPack;
function persist(result) {
    if (!result)
        return;
    void result.then(saved => {
        if (!saved)
            $('progress-status').textContent =
                'This result could not be saved to browser storage. Check browser support and available storage.';
        renderProgress();
        certification.refresh();
    });
}
function publishLab(kind, skill, result, transfer, item, sourceAttemptId) {
    const id = crypto.randomUUID();
    persist(evidence?.record({ id, lessonId: kind + '-' + skill + (transfer ? '-transfer' : ''), skill, mode: 'practice', status: 'complete',
        manualReview: kind === 'shadow',
        speaking: kind === 'shadow' ? { recorded: true, replayed: true, reflection: true, partner: false, accommodation: false } : undefined,
        observedAt: Date.now(), assisted: false, transfer, sourceAttemptId,
        answered: result === undefined ? 0 : 1,
        objective: result === undefined ? undefined : result ? 'match' : 'review',
        itemOutcomes: result === undefined ? undefined : [{ trial: 0, referenceId: item, result: result ? 'match' : 'review', assisted: false }],
        correctCount: result === undefined ? undefined : Number(result),
        incorrectCount: result === undefined ? undefined : Number(!result),
        transferOutcome: transfer && result !== undefined ? result ? 'unassisted-match' : 'needs-review' : undefined,
        retentionAt: result === true ? Date.now() + 86_400_000 : undefined,
        remediationAt: result === false ? Date.now() + 600_000 : undefined }));
    renderProgress();
    return id;
}
const phoneticsLab = mountPhoneticsLab($('phonetics-lab'), () => !recording && !shadow.isRecording() && !certification.isRecording(), (skill, correct, transfer, item, source) => publishLab('contrast', skill, correct, transfer, item, source));
const shadow = mountShadow($('shadowing-lab'), () => !recording && !phoneticsLab.isRecording() && !certification.isRecording(), (transfer, source) => publishLab('shadow', 'phrasing', undefined, transfer, 'shadow', source));
const certification = mountCertification($('certification-lab'), () => evidence?.records() ?? [], rows => {
    persist(evidence?.recordBatch(rows));
}, () => !recording && !shadow.isRecording() && !phoneticsLab.isRecording());
window.addEventListener('ell:before-view', event => {
    if (recording || shadow.isRecording() || phoneticsLab.isRecording() || certification.isRecording()) {
        event.preventDefault();
        const notice = document.getElementById('startup-status');
        if (notice) { notice.hidden = false; notice.textContent = 'Finish or cancel the current recording before switching workspaces.'; }
    }
});
const phaseMessage = {
    diagnostic: 'Read the task and continue to listening.', perception: 'Play the reference all the way through.',
    response: 'Submit your answer.', correction: 'Read the result, then continue for the explanation.',
    explanation: 'Review the explanation before continuing.', production: 'Record a reply and listen back.',
    'self-review': 'Use the checklist and write a reflection.', retry: 'Try a second take if you wish.',
    transfer: 'Continue to access a new example for this skill.', retention: 'Finish this attempt to save its outcome and any next review.',
    complete: 'Attempt complete. Choose another activity or begin again.', skipped: 'Attempt skipped.',
};
function errorText(result) {
    return result.kind === 'error' ? 'Audio unavailable (' + result.code + ').' : '';
}
function reference() {
    return pack?.references.find(item => item.id === session?.references[session.trial]);
}
function showingResponse(phase) {
    return phase === 'response' || phase === 'self-review';
}
function renderResponse(answer) {
    fields.replaceChildren();
    const fieldset = document.createElement('fieldset');
    const label = document.createElement('legend');
    label.textContent = answer.kind === 'sequence' ? 'Select an item for each position' :
        answer.kind === 'selection' ? 'Select all that apply' : 'Your response';
    fieldset.append(label);
    fields.append(fieldset);
    if (answer.kind === 'choice' || answer.kind === 'selection') {
        const controls = answer.options.map(option => {
            const row = document.createElement('label');
            const control = document.createElement('input');
            control.type = answer.kind === 'choice' ? 'radio' : 'checkbox';
            control.name = 'response';
            control.value = option.id;
            row.append(control, option.label);
            fieldset.append(row);
            return control;
        });
        readResponse = () => answer.kind === 'choice'
            ? { kind: 'choice', value: controls.find(control => control.checked)?.value ?? '' }
            : { kind: 'selection', value: controls.filter(control => control.checked).map(control => control.value) };
    }
    else if (answer.kind === 'sequence') {
        const controls = answer.options.map((_, index) => {
            const row = document.createElement('label');
            const control = document.createElement('select');
            control.add(new Option('Choose an item', ''));
            for (const option of answer.options)
                control.add(new Option(option.label, option.id));
            row.append('Position ' + (index + 1), control);
            fieldset.append(row);
            return control;
        });
        readResponse = () => ({ kind: 'sequence', value: controls.map(control => control.value) });
    }
    else if (answer.kind === 'slots') {
        const controls = answer.slots.map(slot => {
            const row = document.createElement('label');
            const control = document.createElement('input');
            control.maxLength = 400;
            row.append(slot.label, control);
            fieldset.append(row);
            return control;
        });
        readResponse = () => ({ kind: 'slots', value: controls.map(control => control.value) });
    }
    else {
        const row = document.createElement('label');
        const control = document.createElement('textarea');
        control.maxLength = 800;
        if (answer.kind === 'manual') {
            const rubric = document.createElement('ul');
            for (const rule of answer.rubric) {
                const item = document.createElement('li');
                item.textContent = rule;
                rubric.append(item);
            }
            fieldset.append(rubric);
        }
        row.append(answer.kind === 'manual' ? 'Your reflection' : 'Write what you heard', control);
        fieldset.append(row);
        readResponse = () => answer.kind === 'manual' ? { kind: 'manual', reflection: control.value }
            : { kind: 'dictation', value: control.value };
    }
}
function renderProgress() {
    renderLearning();
    const panel = $('progress');
    panel.replaceChildren();
    const transferLabels = {
        'unassisted-match': 'transfer matched without assistance', 'assisted-match': 'transfer matched with assistance',
        'needs-review': 'transfer to review', skipped: 'transfer skipped',
    };
    const records = evidence?.records() ?? [];
    for (const record of records.slice().reverse().slice(0, 15)) {
        const source = records.find(item => item.id === record.sourceAttemptId);
        const sourceTitle = pack?.lessons.find(item => item.id === source?.lessonId)?.title;
        const row = document.createElement('li');
        const title = pack?.lessons.find(item => item.id === record.lessonId)?.title ?? record.lessonId;
        row.textContent = [title, record.status, record.mode, record.objective === 'match' ? 'objective response matched' :
                record.objective === 'review' ? 'review this response' : record.manualReview ? 'manual reflection submitted' : '',
            record.correctCount !== undefined ? record.correctCount + ' matched, ' + record.incorrectCount + ' to review' : record.answered + ' response(s)', record.assisted ? 'assistance used' : '', record.transfer ? 'transfer' : '',
            sourceTitle ? 'from ' + sourceTitle : '', record.transferOutcome ? transferLabels[record.transferOutcome] : '',
            record.remediationAt ? 'remediation ' + new Date(record.remediationAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '',
            record.retentionAt ? (record.itemOutcomes ? 'consolidation ' : 'legacy review ') + new Date(record.retentionAt).toLocaleDateString('en-GB') : ''].filter(Boolean).join(' · ');
        if (record.itemOutcomes?.length) {
            const details = document.createElement('details');
            const summary = document.createElement('summary');
            summary.textContent = 'Item outcomes';
            const items = document.createElement('ol');
            for (const item of record.itemOutcomes) {
                const result = document.createElement('li');
                result.textContent = (item.result === 'match' ? 'Matched' : 'Review this contrast or detail') +
                    (item.assisted ? ' · assistance used' : '');
                items.append(result);
            }
            details.append(summary, items);
            row.append(details);
        }
        panel.append(row);
    }
}
function updateButtons() {
    const phase = session?.phase;
    const active = phase !== undefined && phase !== 'complete' && phase !== 'skipped';
    const production = phase === 'production' || phase === 'self-review' || phase === 'retry';
    $('submit').hidden = !showingResponse(phase);
    $('next').hidden = !phase || !(['diagnostic', 'correction', 'explanation', 'retry', 'transfer', 'retention'].includes(phase) ||
        ((phase === 'production' || phase === 'perception') && session?.mode === 'practice' && session.itemAssisted));
    $('assist').disabled = !phase ||
        !['perception', 'response', 'explanation', 'production', 'self-review', 'retry'].includes(phase) ||
        (session?.mode === 'assessment' && ['perception', 'response'].includes(phase));
    $('skip').disabled = !active;
    $('play').disabled = !reference() || !active || phase === 'diagnostic' || listening?.remaining() === 0;
    player.controls = !listening;
    const counts = exposure.counts();
    $('listening-exposure').textContent = listening ? counts.started + ' started · ' + counts.completed + ' completed · ' + counts.interrupted + ' interrupted · ' + counts.segment + ' segments completed' : '';
    $('listening-budget').textContent = listening ? listening.remaining() + ' reference plays remaining.' : '';
    $('import').disabled = !active || session?.mode !== 'practice' || lesson?.answer.kind !== 'manual' ||
        !['perception', 'production', 'self-review', 'retry'].includes(phase ?? '');
    $('record').disabled = !production || recording;
    $('stop').disabled = !recording;
    $('cancel').disabled = !recording;
    $('delete').disabled = !audio.get('learner');
    $('replay').disabled = !audio.get('learner') || recording;
}
function render(resetFields = true) {
    const phase = session?.phase;
    $('phase').textContent = phase ? phaseMessage[phase] : 'Choose an activity to begin.';
    $('next').textContent = phase === 'diagnostic' ? 'Continue to listening' : 'Continue';
    $('prompt').textContent = lesson?.prompt ?? '';
    if (resetFields) {
        fields.replaceChildren();
        readResponse = undefined;
        if (session && lesson && showingResponse(phase))
            renderResponse(currentAnswer(session, lesson));
    }
    const reviewOrder = session && lesson?.trials?.length && phase === 'explanation'
        ? session.references.map(id => lesson?.trials?.find(item => item.reference === id)?.correct).join(', ')
        : '';
    $('feedback').textContent = phase === 'correction' && session?.result === 'match' ? 'Your responses matched the accepted answers.' :
        phase === 'correction' ? 'Compare your responses with the explanation.' : phase === 'explanation'
            ? (lesson?.rationale ?? '') + (reviewOrder ? ' Words in playback order: ' + reviewOrder + '.' : '') : '';
    updateButtons();
}
function resetAudio() {
    pending?.abort();
    pending = undefined;
    readyReference = undefined;
    playingReference = undefined;
    audio.delete('reference');
    audio.delete('learner');
    recordingVersion++;
    recording = false;
    status.textContent = '';
}
function apply(event) {
    if (!session || !lesson)
        return false;
    const result = transition(session, lesson, { ...event, attemptId: session.attemptId });
    if (result.kind === 'blocked') {
        $('feedback').textContent = result.reason === 'invalid-response' ? 'Complete the response before submitting.' : 'This action is unavailable in the current phase.';
        return false;
    }
    const changedTrial = result.session.trial !== session.trial;
    session = result.session;
    if (changedTrial || session.phase === 'skipped') {
        resetAudio();
        $('transcript').hidden = true;
        $('transcript').textContent = '';
    }
    if (session.completedTrials || session.assisted || session.phase === 'skipped' || session.phase === 'complete') {
        const row = evidenceFor(session, lesson, Date.now());
        persist(evidence?.record({ ...row, observedAt: Date.now(), reviewOf: reviewLink?.row.id, reviewKind: reviewLink?.kind,
            speaking: lesson.answer.kind === 'manual' ? { recorded: recordedTake, replayed: replayedTake, reflection: row.manualReview,
                partner: false, accommodation: row.manualReview && !recordedTake } : undefined }));
        renderProgress();
    }
    render(event.kind !== 'assist');
    return true;
}
function launch(item, sourceAttemptId, link) {
    reviewLink = link;
    recordedTake = replayedTake = replayPending = false;
    resetAudio();
    listening?.dispose();
    exposure = playbackEvidence();
    playTicket = undefined;
    listening = policies[item.id] ? listeningControls(policies[item.id], mode.value === 'assessment') : undefined;
    lesson = item;
    if (!Array.from(selector.options).some(option => option.value === item.id) && item.tier === 'practice')
        selector.add(new Option(item.band + ' · ' + item.title, item.id));
    selector.value = item.id;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    session = startSession(item, mode.value === 'assessment' ? 'assessment' : 'practice', seed, crypto.randomUUID(), sourceAttemptId);
    $('transcript').hidden = true;
    $('transcript').textContent = '';
    render();
}
$('begin').addEventListener('click', () => {
    const item = pack?.lessons.find(candidate => candidate.id === selector.value);
    if (!item) { $('phase').textContent = 'Select an available activity first.'; return; }
    try { launch(item); } catch (error) { console.error('Practice launch failed', error); $('phase').textContent = 'Unable to start this activity. Reload the page and try again.'; }
});
$('next').addEventListener('click', () => {
    const target = session?.phase === 'transfer' && lesson?.transfer;
    if (!apply({ kind: 'advance' }))
        return;
    if (target && lesson && session) {
        // Close the source attempt before opening its explicit transfer task.
        apply({ kind: 'advance' });
        const next = pack?.lessons.find(item => item.id === target);
        if (next)
            launch(next, session.attemptId);
    }
});
$('submit').addEventListener('click', () => {
    if (readResponse && session)
        apply({ kind: 'respond', trial: session.trial, response: readResponse() });
});
$('skip').addEventListener('click', () => { apply({ kind: 'skip' }); });
$('assist').addEventListener('click', () => {
    if (!apply({ kind: 'assist' }))
        return;
    $('transcript').textContent = listening?.reveal(reference()?.script ?? '', session?.phase === 'explanation') ?? reference()?.script ?? '';
    $('transcript').hidden = false;
});
$('clear-progress').addEventListener('click', async () => {
    const button = $('clear-progress');
    button.disabled = true;
    $('progress-status').textContent = 'Clearing saved progress…';
    resetAudio();
    shadow.clear();
    phoneticsLab.clear();
    session = undefined;
    lesson = undefined;
    listening?.dispose();
    listening = undefined;
    $('transcript').hidden = true;
    $('transcript').textContent = '';
    certification.clear();
    const cleared = await evidence?.clear();
    button.disabled = false;
    certification.refresh();
    $('progress-status').textContent = cleared === false ? 'Session cleared. Browser storage could not be removed.' : 'Saved progress cleared.';
    render();
    renderProgress();
});
async function playReference(refId) {
    playingReference = refId;
    const result = await audio.play('reference');
    if (playingReference === refId)
        status.textContent = errorText(result) || 'Playing reference.';
    return result.kind === 'ok';
}
async function loadAndPlay() {
    const ref = reference();
    if (!ref)
        return;
    if (readyReference === ref.id)
        return playReference(ref.id);
    if (ref.origin !== 'synthetic-practice' || !ref.assetPath)
        return;
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    try {
        const lot = ref.id.startsWith('diag-') ? 'j7' : ref.id.startsWith('listen-') ? 'j5' : 'j3';
        const url = new URL('../../content/' + lot + '/reference/' + ref.assetPath, import.meta.url);
        const fetched = await fetchReference(url, controller.signal);
        if (fetched.kind === 'error') {
            if (!controller.signal.aborted)
                status.textContent = fetched.code === 'unavailable'
                    ? 'Reference could not load.' : errorText(fetched);
            return;
        }
        const result = await audio.loadReference(fetched.value, controller.signal);
        if (controller.signal.aborted)
            return;
        if (result.kind === 'error') {
            status.textContent = errorText(result);
            return;
        }
        readyReference = ref.id;
        return await playReference(ref.id);
    }
    catch {
        if (!controller.signal.aborted)
            status.textContent = 'Reference could not load.';
    }
    finally {
        if (pending === controller)
            pending = undefined;
    }
}
$('play').addEventListener('click', async () => {
    const budget = listening;
    if (!budget) {
        await loadAndPlay();
        return;
    }
    const outcome = await budget.play(async () => !!await loadAndPlay());
    if (budget !== listening)
        return;
    if (outcome === 'playing')
        playTicket = exposure.start();
    if (outcome === 'limited')
        status.textContent = 'Playback limit reached.';
    updateButtons();
});
player.addEventListener('pause', () => {
    if (!player.ended)
        replayPending = false;
    if (!player.ended && playTicket !== undefined) {
        exposure.settle(playTicket, false);
        playTicket = undefined;
        updateButtons();
    }
});
player.addEventListener('ended', () => {
    if (replayPending) {
        replayedTake = true;
        replayPending = false;
    }
    if (playTicket !== undefined) {
        exposure.settle(playTicket, true);
        playTicket = undefined;
        updateButtons();
    }
    if (session?.phase === 'perception' && playingReference && playingReference === reference()?.id)
        apply({ kind: 'heard' });
});
$('import').addEventListener('change', async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file)
        return;
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const result = await audio.loadReference(file, controller.signal);
    if (pending === controller)
        pending = undefined;
    if (controller.signal.aborted)
        return;
    if (result.kind === 'ok') {
        readyReference = reference()?.id;
        apply({ kind: 'assist' });
        status.textContent = 'Imported reference ready.';
    }
    else
        status.textContent = errorText(result);
});
$('speed').addEventListener('change', event => { audio.setSpeed(Number(event.currentTarget.value)); });
$('record').addEventListener('click', async () => {
    if (phoneticsLab.isRecording() || shadow.isRecording() || certification.isRecording()) {
        status.textContent = 'Finish the Phonetics Lab recording first.';
        return;
    }
    const version = ++recordingVersion;
    recording = true;
    updateButtons();
    const result = await audio.startRecording();
    if (version !== recordingVersion)
        return;
    if (result.kind === 'error') {
        recording = false;
        status.textContent = errorText(result);
        updateButtons();
        return;
    }
    status.textContent = 'Recording locally.';
    const take = await audio.recordingResult();
    if (version !== recordingVersion)
        return;
    recording = false;
    status.textContent = errorText(take) || 'Recording ready to replay.';
    if (take.kind === 'ok') {
        recordedTake = true;
        replayedTake = false;
    }
    if (take.kind === 'ok' && ['production', 'retry'].includes(session?.phase ?? ''))
        apply({ kind: 'recorded' });
    updateButtons();
});
$('stop').addEventListener('click', () => { audio.stopRecording(); });
$('cancel').addEventListener('click', () => {
    recordingVersion++;
    audio.cancelRecording();
    recording = false;
    status.textContent = 'Capture cancelled.';
    updateButtons();
});
$('replay').addEventListener('click', async () => {
    playingReference = undefined;
    const id = session?.attemptId;
    const result = await audio.play('learner');
    if (id !== session?.attemptId)
        return;
    replayPending = result.kind === 'ok';
    status.textContent = errorText(result) || 'Playing your recording.';
});
$('delete').addEventListener('click', () => {
    audio.delete('learner');
    status.textContent = 'Recording deleted from this tab.';
    updateButtons();
});
window.addEventListener('storage', event => {
    if (evidence && (event.key === null || event.key === evidence.namespace || event.key === evidence.namespace + ':first'))
        void evidence.refresh().then(() => { renderProgress(); certification.refresh(); });
});
window.addEventListener('pagehide', event => {
    resetAudio();
    if (!event.persisted)
        void audio.dispose().catch(() => undefined);
});
try {
    const response = await fetch(new URL('../../content/j3/pack.json', import.meta.url));
    const parsed = await response.json();
    if (!response.ok || !isPackV3(parsed))
        throw new Error('Invalid pack');
    pack = parsed;
    let storage;
    try {
        storage = window.localStorage;
    }
    catch { }
    const database = globalThis.indexedDB;
    try { evidence = createCoordinatedEvidenceStore(pack.revision, storage, database ? navigator.locks : undefined, database); }
    catch (error) { console.warn('Local storage unavailable; using session-only evidence', error); evidence = createCoordinatedEvidenceStore(pack.revision); }
    for (const item of pack.lessons)
        if (item.tier === 'practice')
            selector.add(new Option(item.band + ' · ' + item.title, item.id));
    $('begin').disabled = selector.options.length === 0;
    $('phase').textContent = selector.options.length ? 'Select an activity and press Begin activity.' : 'No practice activities available.';
    void evidence.refresh().then(() => renderProgress()).catch(() => { $('progress-status').textContent = 'Progress storage unavailable. Practice remains available.'; });
    try { renderProgress(); } catch (error) { console.warn('Progress display unavailable', error); }
}
catch {
    $('phase').textContent = 'Could not load the activity pack.';
    $('begin').disabled = true;
}
try {
    const [data, rules, mappings] = await Promise.all([
        ...['pack.json', 'policies.json'].map(async (file) => (await fetch(new URL('../../content/j5/' + file, import.meta.url))).json()),
        fetch(new URL('../../content/j6/j5-mappings.json', import.meta.url)).then(response => response.json()),
    ]);
    if (!isPackV3(data) || !pack)
        throw Error('Invalid listening pack');
    for (const item of data.lessons) {
        const rule = rules[item.id];
        if (!rule || typeof rule.cue !== 'string')
            throw Error('Missing listening rule');
        listeningControls(rule, false);
        listeningControls(rule, true);
    }
    listenedPack = data;
    policies = rules;
    listeningMappings = mappings;
    pack.references.push(...data.references.filter(ref => !pack.references.some(original => original.id === ref.id)));
    pack.lessons.push(...data.lessons);
    const control = $('listen-choice');
    for (const item of data.lessons) {
        control.add(new Option(item.band + ' · ' + item.title, item.id));
        if (item.tier === 'practice' && !Array.from(selector.options).some(option => option.value === item.id))
            selector.add(new Option(item.band + ' · ' + item.title, item.id));
    }
    $('launch-listening').disabled = false;
}
catch {
    $('listening-budget').textContent = 'Listening pack unavailable.';
}
$('launch-listening').addEventListener('click', () => {
    const item = listenedPack?.lessons.find(lesson => lesson.id === $('listen-choice').value);
    if (item) {
        const targets = listeningMappings[item.id]?.profileTaskFormats;
        $('listening-scope').textContent = targets ? 'Construct training · ' +
            Object.entries(targets).map(([profile, format]) => profile + ' / ' + format).join(' · ') : '';
        launch(item);
        $('phase').scrollIntoView({ block: 'nearest' });
    }
});
function renderLearning() {
    const panel = $('adaptive-path');
    if (!adaptivePack)
        return;
    const cert = certification.catalogue();
    const catalogue = adaptivePack.lessons.map(item => ({ id: item.id, band: item.band, skill: item.skill, role: item.tier === 'transfer' ? 'transfer' : 'diagnostic', transferId: item.transfer,
        contentKeys: item.references.map(id => adaptivePack.references.find(ref => ref.id === id).script.normalize('NFKC').toLowerCase().trim()) }));
    for (const entry of cert) {
        const family = profiles.find(profile => profile.id === entry.profile)?.family;
        for (const group of entry.groups)
            for (const task of group.tasks)
                catalogue.push({ id: evidenceId(entry.id, task.id), band: entry.band, skill: task.skill, role: 'certification', profile: family + ':' + entry.id });
    }
    const plan = learningPlan(catalogue, evidence?.records() ?? [], Date.now(), evidence?.firstExposures());
    panel.replaceChildren();
    function line(text) { const p = document.createElement('p'); p.textContent = text; panel.append(p); }
    function action(text, callback) { const button = document.createElement('button'); button.textContent = text; button.onclick = callback; panel.append(button); }
    function open(item, source, kind) {
        const link = source && kind ? { row: source, kind } : undefined;
        if (item.profile) {
            location.hash = 'certification';
            certification.open(item.profile.split(':')[1], link);
            return;
        }
        const lesson = adaptivePack.lessons.find(row => row.id === item.id);
        if (lesson) {
            launch(lesson, item.role === 'transfer' ? source?.id : undefined, link);
            $('phase').scrollIntoView({ block: 'nearest' });
        }
    }
    line(disclaimer);
    line('Recommended working band: ' + plan.band + '. ' + plan.basis + '. Proficiency estimate: ' + plan.proficiency + '.');
    line('Coverage: ' + plan.covered + ' / ' + plan.total + ' activities with objective observations. Missing: ' + plan.missing.join('; ') + '.');
    for (const row of [...plan.byBand, ...plan.bySkill.filter(item => item.count)])
        line(row.key + ': ' + row.independentMatches + '/' + row.independent + ' independent and ' + row.assistedMatches + '/' + row.assisted + ' assisted matches; ' + row.first + ' first responses; ' + row.repeats + ' repeats.');
    line('Delayed review: ' + plan.retention.assistedMatches + ' assisted matches and ' + plan.retention.independentMatches + ' independent matches.');
    line('Recent 10 responses: ' + plan.recent.independentMatches + '/' + plan.recent.independent + ' independent matches. Unseen transfer: ' + plan.transfer.independentMatches + '/' + plan.transfer.independent + '. Delayed retention: ' + plan.retention.independentMatches + '/' + plan.retention.independent + '.');
    if (plan.nextReason === 'consolidation')
        line('Recommendation: consolidate practiced material; no verified unseen item at this band.');
    if (plan.next)
        action('Start recommended ' + plan.next.band + ' ' + plan.next.skill, () => open(plan.next));
    const alternative = adaptivePack.lessons.filter(item => item.tier === 'practice' && item.band === plan.band);
    for (const item of alternative)
        action('Diagnostic: ' + item.title, () => open(catalogue.find(x => x.id === item.id)));
    for (const item of plan.transfers.slice(0, 4))
        action('Unseen transfer: ' + item.item.band + ' ' + item.item.skill, () => open(item.item, item.source));
    line('Comparable linked transfer observations: ' + plan.pairedTransfer.pairs + '; prior review followed by a match: ' + plan.pairedTransfer.improved + '.');
    const manual = evidence?.records().filter(row => row.speaking) ?? [];
    line('Speaking evidence: ' + manual.filter(row => row.speaking?.recorded).length + ' recordings made, ' +
        manual.filter(row => row.speaking?.replayed).length + ' replays completed, ' +
        manual.filter(row => row.speaking?.reflection).length + ' manual reflections, ' +
        manual.filter(row => row.speaking?.accommodation).length + ' reflection-only accommodations. Partner interaction requires independent evidence.');
    for (const entry of plan.due.slice(0, 6))
        action('Due ' + entry.kind + ': ' + entry.item.skill, () => open(entry.item, entry.source, entry.kind));
    if (!plan.due.length && plan.scheduled.length)
        line('Next review: ' + new Date(plan.scheduled[0].at).toLocaleString('en-GB') + '.');
    for (const path of plan.paths) {
        line(path.family + ' practice coverage: ' + path.covered + '/' + path.planned + '.');
        if (path.target)
            action('Open ' + path.family + ' practice: ' + path.target.skill, () => open(path.target));
    }
}
try {
    const response = await fetch(new URL('../../content/j7/pack.json', import.meta.url));
    const data = await response.json();
    if (!response.ok || !isPackV3(data) || !pack)
        throw Error();
    adaptivePack = data;
    pack.references.push(...data.references);
    pack.lessons.push(...data.lessons);
    renderLearning();
    setInterval(() => { if (!document.hidden)
        renderLearning(); }, 60000);
}
catch {
    $('adaptive-path').textContent = 'Diagnostic bank unavailable.';
}
