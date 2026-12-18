// Collect mono PCM in the audio rendering thread, without playing it back.
class AerisMicrophone extends AudioWorkletProcessor {
  process(inputs) {
    const samples = inputs[0]?.[0]
    if (samples?.length) this.port.postMessage(samples)
    return true
  }
}
registerProcessor('aeris-microphone', AerisMicrophone)
