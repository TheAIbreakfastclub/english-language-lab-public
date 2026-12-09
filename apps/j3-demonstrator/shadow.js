import { playbackEvidence } from '../../packages/listening-core/index.js';
import { AudioSession } from '../../packages/audio-core/index.js';
import { compareSequentially, referenceGeneration, transcriptStage, validPhrase, waitForPlaybackEnd } from '../../packages/shadowing-core/index.js';
export function mountShadow(host, canRecord, publish) {
    function add(tag, text = '') {
        const node = document.createElement(tag);
        node.textContent = text;
        host.append(node);
        return node;
    }
    function button(text, run) {
        const node = add('button', text);
        node.type = 'button';
        node.addEventListener('click', run);
        return node;
    }
    const sources = [
        { id: 'listen-03', transcript: 'Please leave your keys on the small table by the door.', cue: 'Please leave … by the door.' },
        { id: 'listen-08', transcript: 'I brought my umbrella, but look at the sky now. Let us sit outside while we can.', cue: 'I brought … Let us …' },
    ];
    add('p', 'Listen, repeat, then compare your recording by ear. Included audio is provisional synthetic speech.');
    const player = add('audio');
    player.controls = true;
    player.setAttribute('aria-label', 'Shadowing audio');
    if ('preservesPitch' in player)
        player.preservesPitch = true;
    const audio = new AudioSession(player);
    let index = 0, round = 0, loaded = false, capturing = false, imported = false, listened = false;
    let version = 0, captureVersion = 0, sourceId;
    let operation = new AbortController();
    const status = add('p');
    status.setAttribute('role', 'status');
    const exposureText = add('p');
    let exposures = playbackEvidence(), exposureTicket, segmentStarts = 0;
    function showExposure() {
        const counts = exposures.counts();
        exposureText.textContent = counts.started + ' reference starts · ' + counts.completed + ' completed · ' + counts.interrupted +
            ' interrupted · ' + segmentStarts + ' loop practice starts';
    }
    function finishExposure(completed) {
        if (exposureTicket === undefined)
            return;
        exposures.settle(exposureTicket, completed);
        exposureTicket = undefined;
        showExposure();
    }
    player.addEventListener('ended', () => finishExposure(true));
    player.addEventListener('pause', () => { if (!player.ended)
        finishExposure(false); });
    showExposure();
    const transcript = add('p');
    function showTranscript() {
        const stage = transcriptStage(round);
        transcript.textContent = imported ? 'Human or supplied reference: no included transcript.' : stage === 'full' ? sources[index].transcript :
            stage === 'cue' ? sources[index].cue : 'Transcript hidden for this round.';
    }
    showTranscript();
    function restart() {
        finishExposure(false);
        operation.abort();
        operation = new AbortController();
        version++;
        audio.stopPreciseLoop();
        player.pause();
        return operation.signal;
    }
    async function load(signal) {
        if (loaded)
            return true;
        const url = new URL('../../content/j5/reference/' + sources[index].id + '.wav', import.meta.url);
        const response = await fetch(url, { signal, redirect: 'error' });
        if (!response.ok)
            return false;
        const result = await audio.import('reference', await response.blob(), signal);
        loaded = result.kind === 'ok' && !signal.aborted;
        if (loaded && end.valueAsNumber === 0)
            end.value = String(audio.get('reference').frames.length / audio.get('reference').sampleRateHz);
        return loaded;
    }
    button('Listen to phrase', () => {
        const signal = restart();
        void (async () => {
            if (!await load(signal) || signal.aborted)
                throw Error();
            const result = await audio.play('reference');
            if (!signal.aborted) {
                listened = result.kind === 'ok';
                if (listened) {
                    exposureTicket = exposures.start();
                    showExposure();
                }
                status.textContent = listened ? 'Listen, then repeat when ready.' : 'Playback unavailable.';
            }
        })().catch(() => { if (!signal.aborted)
            status.textContent = 'Reference unavailable.'; });
    });
    const speedLabel = add('label', 'Shadowing speed');
    speedLabel.htmlFor = 'shadow-speed';
    const speed = add('select');
    speed.id = 'shadow-speed';
    for (const rate of [.75, 1, 1.25])
        speed.add(new Option(rate + '×', String(rate), rate === 1, rate === 1));
    speed.onchange = () => { audio.setSpeed(Number(speed.value)); };
    function endpoint(id, name) {
        const label = add('label', name);
        label.htmlFor = id;
        const field = add('input');
        field.id = id;
        field.type = 'number';
        field.min = '0';
        field.step = 'any';
        field.value = '0';
        return field;
    }
    const start = endpoint('shadow-start', 'Loop start (seconds)');
    const end = endpoint('shadow-end', 'Loop end (seconds)');
    button('Loop phrase', () => {
        const signal = restart();
        void (async () => {
            if (!await load(signal) || signal.aborted)
                throw Error();
            const pcm = audio.get('reference');
            const phrase = { start: start.valueAsNumber, end: end.valueAsNumber };
            if (!validPhrase(phrase, pcm.frames.length / pcm.sampleRateHz)) {
                status.textContent = 'Choose valid phrase boundaries of at least 0.1 seconds.';
                return;
            }
            audio.select('reference');
            const result = await audio.playPreciseLoop(phrase.start, phrase.end);
            if (!signal.aborted) {
                listened = result.kind === 'ok';
                if (listened) {
                    segmentStarts++;
                    showExposure();
                }
                status.textContent = listened ? 'Phrase looping. Loop speed can change pitch.' : 'Loop unavailable.';
            }
        })().catch(() => { if (!signal.aborted)
            status.textContent = 'Reference unavailable.'; });
    });
    button('Stop shadow playback', () => { restart(); status.textContent = 'Playback stopped.'; });
    button('Reduce transcript assistance', () => { round++; showTranscript(); });
    const importLabel = add('label', 'Import permitted PCM WAV');
    importLabel.htmlFor = 'shadow-import';
    const file = add('input');
    file.id = 'shadow-import';
    file.type = 'file';
    file.accept = '.wav,audio/wav';
    const speakerLabel = add('label', 'Speaker or variety for this reference (optional, not saved)');
    speakerLabel.htmlFor = 'shadow-speaker';
    const speaker = add('input');
    speaker.id = 'shadow-speaker';
    speaker.maxLength = 80;
    file.onchange = async () => {
        const blob = file.files?.[0];
        file.value = '';
        if (!blob)
            return;
        const signal = restart();
        invalidateTake();
        sourceId = undefined;
        const result = await audio.import('reference', blob, signal);
        if (signal.aborted)
            return;
        if (result.kind === 'ok') {
            imported = loaded = true;
            listened = false;
            start.value = '0';
            end.value = String(result.value.frames.length / result.value.sampleRateHz);
            showTranscript();
            status.textContent = 'Imported reference ready' + (speaker.value.trim() ? ' · ' + speaker.value.trim() : '.');
        }
        else
            status.textContent = 'Unsupported or oversized WAV.';
    };
    button('Record shadowing take', () => {
        if (capturing || !canRecord() || !listened) {
            status.textContent = 'Listen first and finish any other recording.';
            return;
        }
        restart();
        const current = ++captureVersion;
        compared = false;
        review.checked = false;
        capturing = true;
        void (async () => {
            const result = await audio.startRecording();
            if (current !== captureVersion)
                return;
            if (result.kind !== 'ok') {
                capturing = false;
                status.textContent = 'Microphone unavailable.';
                return;
            }
            status.textContent = 'Recording locally.';
            const take = await audio.recordingResult();
            if (current !== captureVersion)
                return;
            capturing = false;
            status.textContent = take.kind === 'ok' ? 'Take ready for manual comparison.' : 'No take saved.';
        })();
    });
    button('Stop and keep shadowing take', () => audio.stopRecording());
    button('Delete shadowing take', () => {
        restart();
        captureVersion++;
        capturing = false;
        audio.delete('learner');
        review.checked = false;
        compared = false;
        status.textContent = 'Take deleted.';
    });
    let compared = false;
    const referenceChanges = referenceGeneration();
    function invalidateTake() {
        referenceChanges.replace();
        captureVersion++;
        capturing = false;
        audio.delete('learner');
        review.checked = false;
        compared = false;
        listened = false;
    }
    button('Compare reference then take (A/B)', () => {
        const signal = restart();
        if (!audio.get('reference') || !audio.get('learner')) {
            status.textContent = 'Record a take first.';
            return;
        }
        const current = version, generation = referenceChanges.current();
        void compareSequentially(async (kind) => (await audio.play(kind)).kind === 'ok', abort => waitForPlaybackEnd(player, abort), signal).then(async (ok) => {
            if (ok)
                ok = await waitForPlaybackEnd(player, signal);
            if (current === version && referenceChanges.accepts(generation)) {
                compared = ok;
                status.textContent = ok ? 'Compare phrasing and emphasis by ear.' : 'Comparison interrupted.';
            }
        });
    });
    const review = add('input');
    review.id = 'shadow-review';
    review.type = 'checkbox';
    const reviewLabel = add('label', 'I listened back and compared phrasing or emphasis.');
    reviewLabel.htmlFor = review.id;
    button('Save manual review', () => {
        if (!compared || !review.checked) {
            status.textContent = 'Finish A/B playback and confirm your self-review first.';
            return;
        }
        if (!index && !sourceId)
            sourceId = publish(false);
        else if (index && sourceId) {
            publish(true, sourceId);
            sourceId = undefined;
        }
        else {
            status.textContent = 'Review the practice phrase before saving transfer.';
            return;
        }
        compared = false;
        review.checked = false;
        status.textContent = 'Manual review saved without audio or a grade.';
    });
    button('Open unseen shadowing phrase', () => {
        if (!sourceId) {
            status.textContent = 'Save the first manual review before transfer.';
            return;
        }
        restart();
        invalidateTake();
        audio.delete('reference');
        loaded = listened = imported = compared = false;
        review.checked = false;
        index = 1;
        round = 2;
        showTranscript();
        status.textContent = 'Unseen phrase ready to play.';
    });
    function clear() {
        restart();
        invalidateTake();
        audio.delete('reference');
        loaded = listened = compared = imported = false;
        review.checked = false;
        sourceId = undefined;
        index = 0;
        round = 0;
        exposures = playbackEvidence();
        segmentStarts = 0;
        showExposure();
        showTranscript();
    }
    window.addEventListener('pagehide', event => {
        clear();
        if (!event.persisted)
            void audio.dispose().catch(() => undefined);
    });
    return { isRecording: () => capturing, clear };
}
