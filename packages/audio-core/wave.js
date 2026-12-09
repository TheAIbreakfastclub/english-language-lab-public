import { error, ok, limits, referenceLimits } from './contracts.js';
/** Bounded RIFF/PCM parser. Only canonical linear PCM is admitted before native decoding. */
export async function inspectWave(blob, signal, purpose = 'short') {
    const bounds = purpose === 'reference' ? referenceLimits : limits;
    if (signal?.aborted)
        return error('cancelled');
    if (blob.size > bounds.encodedBytes)
        return error('limit');
    if (blob.size < 44)
        return error('bad-input');
    const read = async (position, length) => new DataView(await blob.slice(position, position + length).arrayBuffer());
    const tag = (view, index) => view.getUint32(index);
    const header = await read(0, 12);
    if (tag(header, 0) !== 0x52494646 || tag(header, 8) !== 0x57415645 ||
        header.getUint32(4, true) !== blob.size - 8)
        return error('bad-input');
    let format;
    let frames;
    let offset = 12;
    let chunks = 0;
    while (offset + 8 <= blob.size && chunks++ < 64) {
        if (signal?.aborted)
            return error('cancelled');
        const chunk = await read(offset, 8);
        const size = chunk.getUint32(4, true);
        const start = offset + 8;
        offset = start + size + size % 2;
        if (offset > blob.size)
            return error('bad-input');
        if (tag(chunk, 0) === 0x666d7420) {
            if (format || size !== 16)
                return error('unsupported');
            const fmt = await read(start, 16);
            const channels = fmt.getUint16(2, true), rate = fmt.getUint32(4, true);
            const alignment = fmt.getUint16(12, true), bits = fmt.getUint16(14, true);
            if (fmt.getUint16(0, true) !== 1 || ![8, 16, 24, 32].includes(bits))
                return error('unsupported');
            if (channels > limits.channels || rate > limits.maxRate)
                return error('limit');
            if (channels < 1 || rate < 8000 || alignment !== channels * bits / 8 ||
                fmt.getUint32(8, true) !== rate * alignment)
                return error('bad-input');
            format = { rate, channels, alignment };
        }
        else if (tag(chunk, 0) === 0x64617461) {
            if (!format || frames !== undefined || !size || size % format.alignment)
                return error('bad-input');
            frames = size / format.alignment;
            if (frames > format.rate * bounds.duration)
                return error('limit');
        }
    }
    if (offset !== blob.size || !format || !frames)
        return error('bad-input');
    return ok({ sampleRateHz: format.rate, channels: format.channels, frames });
}
