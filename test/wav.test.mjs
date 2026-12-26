import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encodeWav } from '../src/audio/wav.ts'

async function encode(sampleRate, ...channels) {
  const blob = encodeWav({
    numberOfChannels: channels.length,
    length: channels[0].length,
    sampleRate,
    getChannelData: (index) => Float32Array.from(channels[index]),
  })
  assert.equal(blob.type, 'audio/wav')
  return new DataView(await blob.arrayBuffer())
}

test('writes a 16-bit PCM header and interleaves left and right samples', async () => {
  const wav = await encode(48000, [1, -0.25, 0], [-1, 0.5, 0.25])
  const tag = (offset) => new TextDecoder().decode(new Uint8Array(wav.buffer, offset, 4))
  assert.equal(tag(0), 'RIFF')
  assert.equal(wav.getUint32(4, true), wav.byteLength - 8)
  assert.equal(tag(8), 'WAVE')
  assert.equal(tag(12), 'fmt ')
  assert.equal(wav.getUint32(16, true), 16)
  assert.equal(wav.getUint16(20, true), 1)
  assert.equal(wav.getUint16(22, true), 2)
  assert.equal(wav.getUint32(24, true), 48000)
  assert.equal(wav.getUint32(28, true), 192000)
  assert.equal(wav.getUint16(32, true), 4)
  assert.equal(wav.getUint16(34, true), 16)
  assert.equal(tag(36), 'data')
  assert.equal(wav.getUint32(40, true), 12)
  assert.equal(wav.byteLength, 56)
  const samples = Array.from({ length: 6 }, (_, i) => wav.getInt16(44 + 2 * i, true))
  assert.deepEqual(samples, [32767, -32768, -8192, 16383, 0, 8191])
})

test('keeps mono silence at zero and clips samples outside the PCM range', async () => {
  const wav = await encode(44100, [0, -2, 2])
  assert.equal(wav.getUint16(22, true), 1)
  assert.equal(wav.getUint32(28, true), 88200)
  assert.equal(wav.getUint16(32, true), 2)
  assert.equal(wav.getUint32(40, true), 6)
  assert.equal(wav.byteLength, 50)
  assert.deepEqual([...new Uint8Array(wav.buffer, 44)], [0, 0, 0, 128, 255, 127])
})
