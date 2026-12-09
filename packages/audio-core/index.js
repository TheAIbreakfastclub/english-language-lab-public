import { inspectWave } from './wave.js';
export { fetchReference } from './reference.js';
export { inspectWave } from './wave.js';
import { error, ok, limits } from './contracts.js';
export * from './contracts.js';
const ratesOk = (rate) => Number.isInteger(rate) && rate >= 8000 && rate <= limits.maxRate;
export function validPcm(pcm) {
    return ratesOk(pcm.sampleRateHz) && pcm.frames.length > 0 &&
        pcm.frames.length <= pcm.sampleRateHz * limits.duration && pcm.frames.every(Number.isFinite);
}
export function mono(channels, rate) {
    const size = channels[0]?.length ?? 0;
    if (!ratesOk(rate) || !size || channels.length > limits.channels ||
        channels.some(channel => channel.length !== size || !channel.every(Number.isFinite)))
        return error('bad-input');
    if (size > rate * limits.duration)
        return error('limit');
    const frames = new Float32Array(size);
    for (const channel of channels) {
        for (let i = 0; i < size; i++)
            frames[i] += channel[i] / channels.length;
    }
    return ok({ sampleRateHz: rate, frames });
}
/** Finite, DC-normalized windowed-sinc low-pass interpolation. */
export function resample(pcm, targetRate) {
    if (!validPcm(pcm) || !ratesOk(targetRate))
        return error('bad-input');
    if (targetRate === pcm.sampleRateHz)
        return ok(pcm);
    const ratio = pcm.sampleRateHz / targetRate;
    const cutoff = 0.9 * Math.min(1, 1 / ratio);
    const radius = Math.ceil(32 * Math.max(1, ratio));
    const size = Math.max(1, Math.round(pcm.frames.length / ratio));
    const frames = new Float32Array(size);
    for (let i = 0; i < size; i++) {
        const center = i * ratio;
        let sum = 0, weight = 0;
        for (let j = Math.max(0, Math.ceil(center - radius)); j <= Math.min(pcm.frames.length - 1, center + radius); j++) {
            const distance = j - center;
            const argument = Math.PI * cutoff * distance;
            const gain = (argument === 0 ? 1 : Math.sin(argument) / argument) *
                (0.5 + 0.5 * Math.cos(Math.PI * distance / radius));
            sum += gain * pcm.frames[j];
            weight += gain;
        }
        frames[i] = sum / weight;
    }
    return ok({ sampleRateHz: targetRate, frames });
}
export function signalQuality(pcm) {
    let peak = 0, square = 0, clipped = 0;
    for (const sample of pcm.frames) {
        peak = Math.max(peak, Math.abs(sample));
        square += sample * sample;
        if (Math.abs(sample) >= 0.999)
            clipped++;
    }
    return { peak, rms: Math.sqrt(square / Math.max(1, pcm.frames.length)),
        clippedSamples: clipped, nearSilence: square < pcm.frames.length * 1e-6 };
}
const recordingTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const playbackTypes = ['audio/wav', 'audio/mpeg', ...recordingTypes];
export function browserCodecs() {
    const audio = typeof document === 'undefined' ? undefined : document.createElement('audio');
    return {
        recording: recordingTypes.filter(type => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)),
        playback: playbackTypes.filter(type => !!audio?.canPlayType(type)),
    };
}
function browserFailure(reason) {
    if (reason instanceof DOMException) {
        if (reason.name === 'NotAllowedError' || reason.name === 'SecurityError')
            return error('permission-denied');
        if (reason.name === 'AbortError')
            return error('cancelled');
        if (reason.name === 'EncodingError' || reason.name === 'NotSupportedError')
            return error('bad-input');
        if (reason.name === 'NotFoundError' || reason.name === 'NotReadableError')
            return error('unavailable');
    }
    return error('internal');
}
export function channelQuality(channels, mixed) {
    const perChannel = channels.map(frames => signalQuality({ sampleRateHz: mixed.sampleRateHz, frames }));
    const monoRms = signalQuality(mixed).rms;
    const stereoRms = Math.sqrt(perChannel.reduce((sum, channel) => sum + channel.rms ** 2, 0) / perChannel.length);
    return { perChannel, cancellation: channels.length === 2 && stereoRms > 0.001 && monoRms < stereoRms / 4 };
}
export class AudioSession {
    player;
    clips = {};
    jobs = {};
    context;
    active;
    capture;
    micRequest;
    segment;
    looping = false;
    loopNode;
    loopRevision = 0;
    disposed = false;
    constructor(player) {
        this.player = player;
        player.addEventListener('timeupdate', this.onTime);
        player.addEventListener('ended', this.onTime);
        player.addEventListener('play', this.stopPreciseLoop);
    }
    onTime = () => {
        if (!this.looping || !this.segment || !this.active)
            return;
        if (this.player.ended || this.player.currentTime >= this.segment.end) {
            const ended = this.player.ended;
            this.player.currentTime = this.segment.start;
            if (ended)
                void this.player.play().catch(() => undefined);
        }
    };
    import(source, blob, signal) {
        return this.decode(source, blob, false, signal);
    }
    /** Attach an inspected PCM document for native playback without allocating decoded PCM. */
    async loadReference(blob, signal) {
        if (this.disposed || signal?.aborted)
            return error('cancelled');
        this.jobs.reference?.abort();
        const job = new AbortController();
        this.jobs.reference = job;
        const abort = () => job.abort();
        signal?.addEventListener('abort', abort, { once: true });
        try {
            const metadata = await inspectWave(blob, job.signal, 'reference');
            if (job.signal.aborted)
                return error('cancelled');
            if (metadata.kind === 'error')
                return metadata;
            const url = URL.createObjectURL(blob);
            this.release('reference');
            this.clips.reference = { blob, url, duration: metadata.value.frames / metadata.value.sampleRateHz };
            return ok(undefined);
        }
        catch {
            return error(job.signal.aborted ? 'cancelled' : 'internal');
        }
        finally {
            signal?.removeEventListener('abort', abort);
            if (this.jobs.reference === job)
                delete this.jobs.reference;
        }
    }
    async decode(source, blob, captured, signal) {
        if (this.disposed || signal?.aborted)
            return error('cancelled');
        if (!blob.size)
            return error('bad-input');
        if (blob.size > limits.encodedBytes)
            return error('limit');
        this.jobs[source]?.abort();
        const job = new AbortController();
        this.jobs[source] = job;
        const abort = () => job.abort();
        signal?.addEventListener('abort', abort, { once: true });
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            abort();
        }, 10000);
        try {
            if (!captured && typeof AudioContext === 'undefined')
                return error('unsupported');
            if (!captured) {
                const metadata = await inspectWave(blob, job.signal);
                if (job.signal.aborted)
                    return error(timedOut ? 'timeout' : 'cancelled');
                if (metadata.kind === 'error')
                    return metadata;
            }
            this.context ??= new AudioContext({ sampleRate: 48000 });
            const decode = blob.arrayBuffer().then(data => {
                if (job.signal.aborted)
                    throw new DOMException('Cancelled', 'AbortError');
                return this.context.decodeAudioData(data);
            });
            const stopped = new Promise(resolve => {
                job.signal.addEventListener('abort', () => resolve(undefined), { once: true });
            });
            const decoded = await Promise.race([decode, stopped]);
            if (!decoded || job.signal.aborted)
                return error(timedOut ? 'timeout' : 'cancelled');
            if (decoded.duration > limits.duration || decoded.numberOfChannels > limits.channels)
                return error('limit');
            const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
            const mixed = mono(channels, decoded.sampleRate);
            if (mixed.kind === 'error')
                return mixed;
            const url = URL.createObjectURL(blob);
            this.release(source);
            this.clips[source] = { blob, url, pcm: mixed.value, duration: decoded.duration, quality: channelQuality(channels, mixed.value) };
            return mixed;
        }
        catch (reason) {
            return job.signal.aborted ? error(timedOut ? 'timeout' : 'cancelled') : browserFailure(reason);
        }
        finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
            if (this.jobs[source] === job)
                delete this.jobs[source];
        }
    }
    async startRecording() {
        if (this.disposed)
            return error('cancelled');
        if (this.capture || this.micRequest)
            return error('unavailable');
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
            return error('unsupported');
        this.jobs.learner?.abort();
        const pending = new AbortController();
        this.micRequest = pending;
        const streamRequest = navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
            if (pending.signal.aborted) {
                stream.getTracks().forEach(track => track.stop());
                return undefined;
            }
            return stream;
        });
        let stream;
        try {
            const cancelled = new Promise(resolve => {
                pending.signal.addEventListener('abort', () => resolve(undefined), { once: true });
            });
            stream = await Promise.race([streamRequest, cancelled]);
            if (!stream || this.disposed || pending.signal.aborted) {
                stream?.getTracks().forEach(track => track.stop());
                return error('cancelled');
            }
            const mimeType = browserCodecs().recording[0];
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
            const tracks = stream.getTracks();
            let bytes = 0;
            let chunks = [];
            let interruption;
            let timer;
            let settle;
            const result = new Promise(resolve => { settle = resolve; });
            const finish = (value) => {
                clearTimeout(timer);
                tracks.forEach(track => track.stop());
                chunks = [];
                settle(value);
            };
            const stop = (code) => {
                interruption ??= code;
                if (recorder.state !== 'inactive')
                    recorder.stop();
                tracks.forEach(track => track.stop());
                if (code)
                    finish(error(code));
            };
            recorder.ondataavailable = ({ data }) => {
                bytes += data.size;
                if (interruption)
                    return;
                if (bytes > limits.encodedBytes)
                    stop('limit');
                else if (data.size)
                    chunks.push(data);
            };
            recorder.onerror = () => stop('unavailable');
            for (const track of tracks)
                track.addEventListener('ended', () => stop('unavailable'), { once: true });
            recorder.onstop = () => finish(interruption ? error(interruption) :
                chunks.length ? ok(new Blob(chunks, { type: recorder.mimeType })) : error('bad-input'));
            recorder.start(250);
            // Leave room for scheduler drift and the final encoded frame.
            timer = setTimeout(() => stop(), (limits.duration - 1) * 1000);
            this.capture = { stop, result };
            return ok(undefined);
        }
        catch (reason) {
            stream?.getTracks().forEach(track => track.stop());
            return browserFailure(reason);
        }
        finally {
            if (this.micRequest === pending)
                this.micRequest = undefined;
        }
    }
    stopRecording() { this.capture?.stop(); }
    finishRecording() {
        this.stopRecording();
        return this.recordingResult();
    }
    async recordingResult() {
        const capture = this.capture;
        if (!capture)
            return error(this.disposed ? 'cancelled' : 'unavailable');
        const encoded = await capture.result;
        if (this.capture !== capture)
            return error('cancelled');
        this.capture = undefined;
        return encoded.kind === 'ok' ? this.decode('learner', encoded.value, true) : encoded;
    }
    cancelRecording() {
        this.jobs.learner?.abort();
        this.micRequest?.abort();
        this.micRequest = undefined;
        this.capture?.stop('cancelled');
        this.capture = undefined;
    }
    quality(source) { return this.clips[source]?.quality; }
    get(source) { return this.clips[source]?.pcm; }
    select(source) {
        const clip = this.clips[source];
        if (!clip)
            return error('unavailable');
        if (this.active !== source) {
            this.stopPreciseLoop();
            this.player.pause();
            this.player.src = clip.url;
            this.active = source;
            this.segment = undefined;
            this.looping = false;
        }
        return ok(undefined);
    }
    async play(source) {
        const selected = this.select(source);
        if (selected.kind === 'error')
            return selected;
        try {
            await this.player.play();
            return this.active === source ? ok(undefined) : error('cancelled');
        }
        catch (reason) {
            return browserFailure(reason);
        }
    }
    seek(seconds) {
        const clip = this.active && this.clips[this.active];
        if (!clip || !Number.isFinite(seconds) || seconds < 0 || seconds > clip.duration)
            return error('bad-input');
        this.player.currentTime = seconds;
        return ok(undefined);
    }
    setSpeed(rate) {
        if (!Number.isFinite(rate) || rate < 0.5 || rate > 2)
            return error('bad-input');
        this.player.defaultPlaybackRate = rate;
        this.player.playbackRate = rate;
        if (this.loopNode)
            this.loopNode.playbackRate.value = rate;
        return ok(undefined);
    }
    setLoop(start, end, enabled) {
        const clip = this.active && this.clips[this.active];
        if (!enabled) {
            this.looping = false;
            return ok(undefined);
        }
        if (!clip || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 ||
            end - start < 0.25 || end > clip.duration)
            return error('bad-input');
        this.segment = { start, end };
        this.looping = true;
        return this.seek(start);
    }
    async playPreciseLoop(start, end) {
        this.stopPreciseLoop();
        const clip = this.active && this.clips[this.active];
        const context = this.context;
        if (!clip?.pcm || !context || !Number.isFinite(start) || !Number.isFinite(end) ||
            start < 0 || end > clip.duration || end - start < 0.1)
            return error('bad-input');
        const revision = this.loopRevision;
        try {
            await context.resume();
            if (revision !== this.loopRevision)
                return error('cancelled');
            const { frames, sampleRateHz } = clip.pcm;
            const buffer = context.createBuffer(1, frames.length, sampleRateHz);
            buffer.copyToChannel(new Float32Array(frames), 0);
            const node = context.createBufferSource();
            node.buffer = buffer;
            node.loop = true;
            node.loopStart = Math.round(start * sampleRateHz) / sampleRateHz;
            node.loopEnd = Math.round(end * sampleRateHz) / sampleRateHz;
            node.playbackRate.value = this.player.playbackRate;
            this.player.pause();
            this.looping = false;
            node.connect(context.destination);
            node.start(0, node.loopStart);
            this.loopNode = node;
            return ok(undefined);
        }
        catch (reason) {
            return browserFailure(reason);
        }
    }
    stopPreciseLoop = () => {
        this.loopRevision++;
        if (!this.loopNode)
            return;
        this.loopNode.stop();
        this.loopNode.disconnect();
        this.loopNode = undefined;
    };
    /** Return existing bytes only after a host has received an explicit export action. */
    export(source, consent) {
        if (!consent)
            return error('permission-denied');
        const clip = this.clips[source];
        return clip ? ok(clip.blob) : error('unavailable');
    }
    delete(source) {
        this.jobs[source]?.abort();
        if (source === 'learner')
            this.cancelRecording();
        this.release(source);
    }
    release(source) {
        const clip = this.clips[source];
        if (!clip)
            return;
        if (this.active === source) {
            this.stopPreciseLoop();
            this.player.pause();
            this.player.removeAttribute('src');
            this.player.load();
            this.active = undefined;
            this.segment = undefined;
            this.looping = false;
        }
        URL.revokeObjectURL(clip.url);
        delete this.clips[source];
    }
    async dispose() {
        if (this.disposed)
            return;
        this.disposed = true;
        this.delete('learner');
        this.delete('reference');
        this.player.removeEventListener('timeupdate', this.onTime);
        this.player.removeEventListener('ended', this.onTime);
        this.player.removeEventListener('play', this.stopPreciseLoop);
        const context = this.context;
        this.context = undefined;
        if (context && context.state !== 'closed')
            await context.close();
    }
}
