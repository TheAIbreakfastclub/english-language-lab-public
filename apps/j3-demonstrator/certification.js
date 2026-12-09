import { fetchReference, AudioSession } from '../../packages/audio-core/index.js';
import { createSession, disclaimer, evidenceId, formats, formativeProfile, profiles } from '../../packages/certification-core/index.js';
export function mountCertification(host, records, save, canRecord) {
    function add(tag, text = '') {
        const node = document.createElement(tag);
        node.textContent = text;
        host.append(node);
        return node;
    }
    function button(text, action) {
        const node = add('button', text);
        node.type = 'button';
        node.addEventListener('click', action);
        return node;
    }
    add('p', disclaimer);
    const label = add('label', 'Certification practice session');
    label.htmlFor = 'cert-session';
    const selector = add('select');
    selector.id = 'cert-session';
    const modeLabel = add('label', 'Certification practice mode');
    modeLabel.htmlFor = 'cert-mode';
    const mode = add('select');
    mode.id = 'cert-mode';
    mode.add(new Option('Practice with assistance', 'practice'));
    mode.add(new Option('Timed independent practice', 'timed'));
    add('p', 'Independent practice. No secure examination, official score, or certification.');
    const detail = add('p');
    const begin = button('Begin certification session', () => { start(); });
    begin.disabled = true;
    const timer = add('p');
    timer.id = 'cert-timer';
    const title = add('h3');
    const sources = add('ul');
    const audioLabel = add('label', 'Certification source');
    audioLabel.htmlFor = 'cert-audio';
    const source = add('select');
    source.id = 'cert-audio';
    const player = add('audio');
    player.setAttribute('aria-label', 'Certification audio');
    player.preload = 'metadata';
    const audio = new AudioSession(player);
    const play = button('Play certification source', () => void playSource());
    const stop = button('Stop certification playback', () => interrupt());
    const assistedGroups = new Set();
    const help = button('Show certification transcript', () => {
        if (!current?.reveal()) {
            status.textContent = 'Transcript available after timed practice.';
            return;
        }
        const group = current.current()?.group.id;
        if (group)
            assistedGroups.add(group);
        status.textContent = references.find(ref => ref.id === source.value)?.script ?? '';
    });
    const prompt = add('p');
    const form = add('fieldset');
    const record = button('Record certification response', () => void capture());
    const keep = button('Stop certification recording', () => audio.stopRecording());
    const replay = button('Replay my certification response', () => {
        interrupt();
        const version = captureVersion;
        void audio.play('learner').then(result => { if (version !== captureVersion)
            return; replayPending = result.kind === 'ok'; status.textContent = result.kind === 'ok' ? 'Compare your response with the checklist.' : 'No recording to replay.'; });
    });
    const remove = button('Delete certification recording', () => { invalidateTake(); renderButtons(); });
    const submit = button('Submit certification response', () => {
        const submitting = current?.current();
        const result = read?.();
        if (!result || !current?.submit(result)) {
            status.textContent = 'Complete the required audio and response. Partner tasks need a separate partner review.';
            return;
        }
        if (result.kind === 'manual' && submitting)
            speakingByTask.set(submitting.task.id, {
                recorded: !!audio.get('learner'), replayed: !!audio.get('learner') && replayed, reflection: true, partner: false, accommodation: !audio.get('learner'),
            });
        status.textContent = 'Response saved for review.';
        render();
    });
    const skip = button('Skip certification task', () => { if (current?.skip())
        render(); });
    const finish = button('End certification session', () => { current?.finish(); render(); });
    const status = add('p');
    status.setAttribute('role', 'status');
    const review = add('section');
    review.setAttribute('aria-label', 'Certification review');
    const formative = add('div');
    formative.setAttribute('aria-label', 'Formative proficiency and readiness');
    let sessions = [];
    let references = [];
    let current;
    let pack;
    let read;
    let request;
    let ticket;
    let loaded;
    let groupId;
    let saved = false;
    let attempt = '';
    let captureVersion = 0, recording = false, replayPending = false, replayed = false;
    const speakingByTask = new Map();
    let reviewLink;
    player.addEventListener('ended', () => { if (replayPending) {
        replayed = true;
        replayPending = false;
    } });
    player.addEventListener('pause', () => { if (!player.ended)
        replayPending = false; });
    function invalidateTake() { captureVersion++; recording = replayed = replayPending = false; audio.delete('learner'); }
    function interrupt() {
        request?.abort();
        request = undefined;
        if (ticket !== undefined)
            current?.settle(ticket, false);
        ticket = undefined;
        player.pause();
    }
    player.addEventListener('ended', () => {
        if (ticket !== undefined) {
            current?.settle(ticket, true);
            ticket = undefined;
            status.textContent = 'Source completed.';
            renderButtons();
        }
    });
    player.addEventListener('error', () => { interrupt(); status.textContent = 'Playback interrupted.'; });
    async function playSource() {
        if (!current || ticket !== undefined)
            return;
        const run = current, id = source.value, issued = run.reserve(id);
        if (issued === undefined) {
            status.textContent = 'Playback unavailable or source limit reached.';
            return;
        }
        const controller = new AbortController();
        request = controller;
        ticket = issued;
        try {
            if (loaded !== id) {
                const ref = references.find(row => row.id === id);
                if (!ref)
                    throw Error();
                const response = await fetchReference(new URL('../../content/j6/reference/' + ref.assetPath, import.meta.url), controller.signal);
                if (response.kind !== 'ok')
                    throw Error();
                const result = await audio.loadReference(response.value, controller.signal);
                if (controller.signal.aborted)
                    return;
                if (result.kind !== 'ok')
                    throw Error();
                loaded = id;
            }
            const result = await audio.play('reference');
            if (controller.signal.aborted)
                return;
            if (result.kind !== 'ok' || !run.started(issued))
                throw Error();
            status.textContent = 'Playing synthetic practice source.';
        }
        catch {
            if (!controller.signal.aborted) {
                interrupt();
                status.textContent = 'Source unavailable.';
            }
        }
    }
    async function capture() {
        if (!current?.current() || recording || !canRecord()) {
            status.textContent = 'Finish the active recording first.';
            return;
        }
        interrupt();
        invalidateTake();
        recording = true;
        renderButtons();
        const version = captureVersion, started = await audio.startRecording();
        if (version !== captureVersion)
            return;
        if (started.kind !== 'ok') {
            recording = false;
            status.textContent = 'Microphone unavailable.';
            renderButtons();
            return;
        }
        status.textContent = 'Recording locally.';
        const result = await audio.recordingResult();
        if (version !== captureVersion)
            return;
        recording = false;
        status.textContent = result.kind === 'ok' ? 'Take ready for manual review.' : 'No take saved.';
        renderButtons();
    }
    function renderButtons() {
        const item = current?.current();
        const manual = item?.task.answer.kind === 'manual' && !item.task.partner;
        record.disabled = !manual || recording;
        keep.disabled = !recording;
        replay.disabled = !audio.get('learner');
        remove.disabled = replay.disabled && !recording;
        play.disabled = !item || !item.group.audio.length;
        stop.disabled = !item;
        source.disabled = play.disabled;
        help.disabled = !item || mode.value === 'timed';
        submit.disabled = !item || !!item.task.partner;
        skip.disabled = !item;
        finish.disabled = !item;
    }
    function renderProfile() {
        const result = formativeProfile(sessions, records(), selector.value);
        const heading = document.createElement('h3');
        heading.textContent = 'Formative proficiency and readiness';
        const list = document.createElement('ul');
        for (const text of [
            'Indicative CEFR proficiency: insufficient evidence for a provisional band estimate. Practised task bands: ' + (result.practicedBands.join(', ') || 'none'),
            'Certification readiness: ' + result.readiness + '. Coverage: ' + result.covered + ' / ' + result.planned + ' distinct tasks.',
            result.uncertainty,
            ...result.skills.map(row => row.skill + ': ' + row.matched + ' objective matches, ' + row.manual + ' manual reviews, ' + row.covered + '/' + row.planned + ' tasks covered.'),
            ...result.recommendations,
        ]) {
            const li = document.createElement('li');
            li.textContent = text;
            list.append(li);
        }
        formative.replaceChildren(heading, list);
    }
    function render() {
        const item = current?.current();
        const summary = current?.report();
        timer.textContent = summary?.remainingSeconds == null ? 'Untimed practice' : summary.closed ? 'Session ended' : summary.remainingSeconds + ' seconds remaining';
        renderButtons();
        form.replaceChildren();
        read = undefined;
        if (!item) {
            interrupt();
            invalidateTake();
            renderButtons();
            sources.replaceChildren();
            source.replaceChildren();
            prompt.textContent = '';
            mode.disabled = false;
            selector.disabled = false;
            begin.disabled = false;
            if (!summary || !pack)
                return;
            title.textContent = 'Session review';
            const rows = summary.items.map(task => {
                const line = document.createElement('p');
                line.textContent = task.skill + ' · ' + task.result + ' · ' + task.prompt + ' ' + task.explanation;
                return line;
            });
            const exposure = document.createElement('p');
            exposure.textContent = 'Completed source plays: ' + summary.exposures.completed + ' · Interrupted: ' + summary.exposures.interrupted;
            review.replaceChildren(exposure, ...rows);
            if (!saved) {
                const id = attempt, session = pack, observedAt = Date.now();
                saved = true;
                const batch = summary.items.map(task => {
                    const lessonId = evidenceId(session.id, task.id);
                    const assisted = session.groups.some(group => group.tasks.some(item => item.id === task.id) && assistedGroups.has(group.id));
                    const objective = task.result === 'match' || task.result === 'review' ? task.result : undefined;
                    const linked = reviewLink?.row.lessonId === lessonId ? reviewLink : undefined;
                    return {
                        id: id + ':' + task.id, lessonId, skill: 'v1:' + task.skill,
                        mode: mode.value === 'timed' ? 'assessment' : 'practice',
                        status: task.result === 'skipped' ? 'skipped' : task.result === 'incomplete' ? 'attempted' : 'complete',
                        objective, manualReview: task.result === 'manual', answered: ['match', 'review', 'manual'].includes(task.result) ? 1 : 0,
                        assisted, transfer: false, observedAt, speaking: speakingByTask.get(task.id),
                        reviewOf: linked?.row.id, reviewKind: linked?.kind,
                        retentionAt: objective === 'match' && !assisted ? observedAt + 86400000 : undefined,
                        remediationAt: objective && (objective === 'review' || assisted) ? observedAt + 600000 : undefined,
                    };
                });
                save(batch);
                renderProfile();
            }
            return;
        }
        const { group, task } = item;
        if (groupId !== group.id) {
            interrupt();
            groupId = group.id;
            sources.replaceChildren(...(group.sources ?? []).map(text => { const li = document.createElement('li'); li.textContent = text; return li; }));
            source.replaceChildren(...group.audio.map((id, i) => new Option('Synthetic source ' + (i + 1), id)));
        }
        invalidateTake();
        renderButtons();
        title.textContent = group.label;
        prompt.textContent = formats[task.format][0] + ' ' + task.prompt;
        const legend = document.createElement('legend');
        legend.textContent = 'Your response';
        form.append(legend);
        const answer = task.answer;
        if (answer.kind === 'choice') {
            const controls = answer.options.map(option => {
                const row = document.createElement('label'), input = document.createElement('input');
                input.type = 'radio';
                input.name = 'cert-response';
                input.value = option.id;
                row.append(input, option.label);
                form.append(row);
                return input;
            });
            read = () => ({ kind: 'choice', value: controls.find(input => input.checked)?.value ?? '' });
        }
        else if (answer.kind === 'slots') {
            const controls = answer.slots.map(slot => {
                const row = document.createElement('label'), input = document.createElement('input');
                input.maxLength = 160;
                row.append(slot.label, input);
                form.append(row);
                return input;
            });
            read = () => ({ kind: 'slots', value: controls.map(input => input.value) });
        }
        else if (answer.kind === 'manual') {
            for (const rule of answer.rubric) {
                const row = document.createElement('p');
                row.textContent = rule;
                form.append(row);
            }
            const row = document.createElement('label'), input = document.createElement('textarea');
            input.maxLength = 400;
            row.append(task.partner ? 'Preparation notes (partner required; skip when done)' : 'Manual reflection (stays in this tab)', input);
            form.append(row);
            read = () => ({ kind: 'manual', reflection: input.value });
        }
    }
    function start(link) {
        pack = sessions.find(session => session.id === selector.value);
        if (!pack)
            return;
        interrupt();
        invalidateTake();
        groupId = undefined;
        loaded = undefined;
        saved = false;
        attempt = crypto.randomUUID();
        reviewLink = link;
        assistedGroups.clear();
        speakingByTask.clear();
        current = createSession(pack, mode.value === 'timed' ? 'timed' : 'practice', () => performance.now());
        mode.disabled = selector.disabled = begin.disabled = true;
        status.textContent = '';
        review.replaceChildren();
        render();
    }
    const clock = setInterval(() => {
        if (!current || saved)
            return;
        if (!current.current())
            render();
        else {
            const remaining = current.report().remainingSeconds;
            if (remaining !== null)
                timer.textContent = remaining + ' seconds remaining';
        }
    }, 250);
    selector.addEventListener('change', () => {
        const item = sessions.find(session => session.id === selector.value);
        const profile = profiles.find(row => row.id === item?.profile);
        detail.textContent = profile && item ? profile.title + ' · ' + item.coverage + ' · ' + profile.seconds / 60 + ' min ELL timed practice · ' + profile.plays[1] + ' timed play(s) per source.' : '';
        renderProfile();
    });
    void fetch(new URL('../../content/j6/pack.json', import.meta.url)).then(async (response) => {
        if (!response.ok)
            throw Error();
        const data = await response.json();
        if (data.schemaVersion !== 1)
            throw Error();
        sessions = data.sessions;
        references = data.references;
        for (const item of sessions)
            selector.add(new Option(profiles.find(row => row.id === item.profile)?.title + ' · ' + item.title, item.id));
        selector.dispatchEvent(new Event('change'));
        begin.disabled = false;
        renderButtons();
    }).catch(() => { detail.textContent = 'Certification pack unavailable.'; });
    function clear() {
        interrupt();
        invalidateTake();
        current = undefined;
        pack = undefined;
        saved = true;
        loaded = undefined;
        groupId = undefined;
        audio.delete('reference');
        review.replaceChildren();
        render();
    }
    window.addEventListener('pagehide', event => { clear(); if (!event.persisted) {
        clearInterval(clock);
        void audio.dispose().catch(() => undefined);
    } });
    return { clear, refresh: renderProfile, isRecording: () => recording,
        catalogue: () => sessions.slice(),
        open(id, link) {
            if (!sessions.some(item => item.id === id))
                return;
            selector.value = id;
            selector.dispatchEvent(new Event('change'));
            start(link);
            host.scrollIntoView({ block: 'start' });
        } };
}
