// Run from the project root with Node 24+ and pnpm exec node --test tests/peaks.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { computePeaks } from '../src/audio/peaks.ts'

function waveform(width, ...tracks) {
  const length = tracks[0].length
  const reads = new Set()
  const { buckets, values } = computePeaks({
    numberOfChannels: tracks.length,
    length,
    getChannelData: channel => new Proxy(tracks[channel], {
      get(samples, key) {
        const index = Number(key)
        assert.ok(Number.isInteger(index) && index >= 0 && index < length, 'out-of-range sample')
        reads.add(index)
        return samples[index]
      },
    }),
  }, width)
  assert.equal(buckets, width)
  assert.equal(values.length, width * 2)
  if (length) assert.ok(reads.has(length - 1), 'last frame omitted')
  return [...values]
}

test('two constant frames fill all eight columns', () => {
  assert.deepEqual(waveform(8, [0.5, 0.5]), Array(8).fill([0, 0.5]).flat())
})

test('one negative frame repeats and silence stays silent', () => {
  assert.deepEqual(waveform(3, [-0.5]), [-0.5, 0, -0.5, 0, -0.5, 0])
  assert.deepEqual(waveform(5, [0]), Array(10).fill(0))
  assert.deepEqual(waveform(3, []), Array(6).fill(0))
})

test('upsampling retains the stereo average and changes at frame boundaries', () => {
  assert.deepEqual(waveform(4, [1, 0], [0, -1]), [0, 0.5, 0, 0.5, -0.5, 0, -0.5, 0])
})

test('downsampling keeps isolated peaks and includes the final partial group', () => {
  assert.deepEqual(waveform(3, [0, 1, 0, 0, 0, 0, -0.75]), [0, 1, 0, 0, -0.75, 0])
  const frames = Array(61).fill(0)
  frames[60] = 1
  assert.deepEqual(waveform(7, frames), [...Array(13).fill(0), 1])
})
