/** The part of sherpa-onnx-node (which ships no types) that speechWorker.ts uses. */
declare module 'sherpa-onnx-node' {
  interface OfflineStream {
    acceptWaveform(wave: { sampleRate: number; samples: Float32Array }): void
  }
  export class OfflineRecognizer {
    constructor(config: Record<string, unknown>)
    /** hints: phrases to expect, separated by "/" (transducer models only) */
    createStream(hints?: string): OfflineStream
    decode(stream: OfflineStream): void
    getResult(stream: OfflineStream): { text: string }
  }
}
