import { AudioSession } from '../../packages/audio-core/index.js';
import { contrasts } from '../../packages/phonetics-lab/index.js';
export function mountPhoneticsLab(host, canRecord, publish) {
    function element(tag, text = '') {
        const node = document.createElement(tag);
        node.textContent = text;
        return node;
    }
    const diagrams = element('img');
    diagrams.src = new URL('./lab-diagrams.svg', import.meta.url).href;
    diagrams.alt = 'Schematic airflow, vocal-fold vibration, vowel quality and syllable prominence. Each contrast has a text explanation.';
    diagrams.className = 'contrast-guide';
    host.append(diagrams, element('p', 'Synthetic practice audio. Diagrams and instructions are pending human phonetic review.'));
    const label = element('label', 'Contrast');
    const select = element('select');
    select.id = 'lab-contrast';
    label.htmlFor = select.id;
    for (const contrast of contrasts)
        select.add(new Option(contrast.title, contrast.id));
    const description = element('p');
    const instructions = element('p');
    const controls = element('div');
    controls.className = 'buttons';
    const choices = element('fieldset');
    const legend = element('legend', 'Which sound or stress pattern did you hear?');
    const options = element('div');
    options.className = 'buttons';
    choices.append(legend, options);
    const playback = element('audio');
    playback.controls = true;
    playback.setAttribute('aria-label', 'Phonetics Lab reference or recording');
    const status = element('p');
    status.setAttribute('role', 'status');
    const audio = new AudioSession(playback);
    let lesson = contrasts[0];
    let trial;
    let heard = false;
    let pending;
    let capturing = false;
    let captureVersion = 0;
    let isTransfer = false;
    const sources = new Map();
    function button(text, action) {
        const node = element('button', text);
        node.type = 'button';
        node.addEventListener('click', action);
        return node;
    }
    async function play(example, quiz) {
        pending?.abort();
        pending = new AbortController();
        const job = pending;
        trial = quiz ? example : undefined;
        heard = false;
        options.querySelectorAll('button').forEach(button => { button.disabled = true; });
        status.textContent = 'Loading synthetic reference.';
        try {
            const url = new URL('../../content/' + example.lot + '/reference/' + example.id + '.wav', import.meta.url);
            const response = await fetch(url, { signal: job.signal, redirect: 'error' });
            if (!response.ok)
                throw Error();
            const clip = await audio.import('reference', await response.blob(), job.signal);
            if (job.signal.aborted)
                return;
            if (clip.kind === 'error')
                throw Error();
            const result = await audio.play('reference');
            if (job.signal.aborted)
                return;
            if (result.kind === 'error')
                throw Error();
            status.textContent = quiz ? 'Listen to the clip before choosing.' : 'Playing ' + example.label + '.';
        }
        catch {
            if (!job.signal.aborted)
                status.textContent = 'Could not play this reference.';
        }
    }
    function challenge(transfer) {
        isTransfer = transfer;
        const pair = transfer ? lesson.transfer : lesson.example;
        const selected = pair[crypto.getRandomValues(new Uint8Array(1))[0] % 2];
        choices.hidden = false;
        options.replaceChildren(...pair.map(example => {
            const node = button(example.label, () => {
                if (!heard || !trial)
                    return;
                const correct = example.id === trial.id;
                status.textContent = (isTransfer ? 'Unseen item. ' : 'Practice item. ') + (correct ? 'Matched. ' : 'Review the contrast. ') +
                    'The reference was ' + trial.label + '.';
                const source = sources.get(lesson.id);
                const id = (!isTransfer || source) ? publish?.(lesson.id, correct, isTransfer, trial.id, isTransfer ? source : undefined) : undefined;
                if (!isTransfer && id)
                    sources.set(lesson.id, id);
                trial = undefined;
                options.querySelectorAll('button').forEach(button => { button.disabled = true; });
            });
            node.disabled = true;
            return node;
        }));
        void play(selected, true);
    }
    playback.addEventListener('ended', () => {
        if (!trial)
            return;
        heard = true;
        options.querySelectorAll('button').forEach(button => { button.disabled = false; });
        options.querySelector('button')?.focus();
        status.textContent = 'Choose the sound or stress pattern you heard.';
    });
    const practice = button('Listen and identify', () => challenge(false));
    const transfer = button('Try an unseen example', () => challenge(true));
    const examples = element('div');
    examples.className = 'buttons';
    const record = button('Record a comparison', () => { void capture(); });
    const stop = button('Stop Lab recording', () => { audio.stopRecording(); });
    const replay = button('Listen to my comparison', () => {
        trial = undefined;
        pending?.abort();
        void audio.play('learner').then(result => {
            status.textContent = result.kind === 'ok' ? 'Compare your take with the examples by ear.' : 'Recording unavailable.';
        });
    });
    const remove = button('Delete Lab recording', () => {
        captureVersion++;
        audio.delete('learner');
        capturing = false;
        update();
        status.textContent = 'Lab recording deleted.';
    });
    function update() {
        record.disabled = capturing;
        stop.disabled = !capturing;
        replay.disabled = capturing || !audio.get('learner');
        remove.disabled = !capturing && !audio.get('learner');
    }
    async function capture() {
        if (capturing || !canRecord()) {
            status.textContent = 'Finish the active recording first.';
            return;
        }
        const version = ++captureVersion;
        pending?.abort();
        playback.pause();
        trial = undefined;
        capturing = true;
        update();
        const started = await audio.startRecording();
        if (version !== captureVersion)
            return;
        if (started.kind !== 'ok') {
            capturing = false;
            status.textContent = 'Microphone unavailable (' + started.code + ').';
            update();
            return;
        }
        status.textContent = 'Lab recording stays in this tab.';
        const result = await audio.recordingResult();
        if (version !== captureVersion)
            return;
        capturing = false;
        status.textContent = result.kind === 'ok' ? 'Recording ready for manual comparison.' : 'No recording saved.';
        update();
    }
    function renderContrast() {
        pending?.abort();
        audio.delete('reference');
        if (capturing) {
            captureVersion++;
            audio.cancelRecording();
            capturing = false;
            update();
        }
        trial = undefined;
        choices.hidden = true;
        description.textContent = lesson.description;
        instructions.textContent = lesson.compare;
        status.textContent = '';
        examples.replaceChildren(...lesson.example.map(example => button('Play ' + example.label, () => {
            choices.hidden = true;
            void play(example, false);
        })));
    }
    select.addEventListener('change', () => {
        lesson = contrasts.find(contrast => contrast.id === select.value);
        renderContrast();
    });
    controls.append(practice, transfer, record, stop, replay, remove);
    host.append(label, select, description, examples, instructions, controls, choices, playback, status);
    renderContrast();
    update();
    window.addEventListener('pagehide', event => {
        pending?.abort();
        audio.delete('reference');
        audio.delete('learner');
        captureVersion++;
        capturing = false;
        update();
        if (!event.persisted)
            void audio.dispose().catch(() => undefined);
    });
    return { isRecording: () => capturing, clear() {
            sources.clear();
            captureVersion++;
            capturing = false;
            audio.delete('learner');
            renderContrast();
            update();
        } };
}
