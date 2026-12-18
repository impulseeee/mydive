import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { providerTranscript, speechConfig } from './remote-speech.mjs'
export { speechConfig } from './remote-speech.mjs'
import { check } from './errors.mjs'

export function makeRecognizer(folder) {
  if (
    !folder ||
    !fs.existsSync(path.resolve(folder, 'model.int8.onnx')) ||
    !fs.existsSync(path.resolve(folder, 'tokens.txt'))
  )
    return null
  let asr
  const require = createRequire(path.resolve(folder, 'recognizer.cjs'))
  const warm = async () => {
    if (!asr) {
      const { OfflineRecognizer } = require('sherpa-onnx-node')
      asr = OfflineRecognizer.createAsync({
        featConfig: { sampleRate: 16000, featureDim: 80 },
        modelConfig: {
          senseVoice: {
            model: path.resolve(folder, 'model.int8.onnx'),
            language: 'auto',
            useInverseTextNormalization: 1,
          },
          tokens: path.resolve(folder, 'tokens.txt'),
          provider: 'cpu',
          numThreads: 3,
          debug: 0,
        },
      }).catch((e) => {
        asr = undefined
        throw e
      })
    }
    return asr
  }
  const recognize = async (wav) => {
    const recognizer = await warm()
    const stream = recognizer.createStream()
    // Silence around utterances protects phonemes near the window boundaries.
    const length = (wav.length - 44) / 2
    const padding = 6000
    const samples = new Float32Array(length + 2 * padding)
    for (let i = 0; i < length; i++) samples[padding + i] = wav.readInt16LE(i * 2 + 44) / 32768
    stream.acceptWaveform({ samples, sampleRate: 16000 })
    const { text } = await recognizer.decodeAsync(stream)
    return text.replace(/<\|.*?\|>/g, '').trim()
  }
  return Object.assign(recognize, { warm })
}
export async function transcribe({ state, recognize, local, signal, wav }) {
  check(
    Buffer.isBuffer(wav) &&
      wav.length >= 3200 &&
      wav.length <= 3_840_044 &&
      wav.length % 2 === 0 &&
      wav.toString('ascii', 0, 4) === 'RIFF' &&
      wav.toString('ascii', 8, 12) === 'WAVE' &&
      wav.readUInt16LE(20) === 1 &&
      wav.readUInt16LE(22) === 1 &&
      wav.readUInt32LE(24) === 16000 &&
      wav.readUInt16LE(34) === 16 &&
      wav.toString('ascii', 36, 40) === 'data' &&
      wav.readUInt32LE(40) === wav.length - 44,
    '请录制 0.1 到 120 秒的有效语音。',
  )
  const { kind, ready } = speechConfig(state, recognize)
  check(ready, '请先在语音设置中配置识别服务。')
  if (kind !== 'device') return providerTranscript({ state, local, signal, wav })
  const text = await recognize(wav)
  check(text?.trim(), '没有识别到语音，请靠近麦克风再试。')
  return text.trim().slice(0, 16_000)
}
