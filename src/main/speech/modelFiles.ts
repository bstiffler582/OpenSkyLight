/**
 * Works out which kind of speech model a folder holds from the files in it, so a
 * model can be swapped by pointing at another folder. Covers the layouts the
 * sherpa-onnx project publishes for Parakeet (transducer), Moonshine and Whisper.
 */
export interface ModelFiles {
  family: 'transducer' | 'moonshine' | 'whisper'
  tokens: string
  encoder: string
  decoder: string
  joiner?: string
}

export function detectModelFiles(names: string[]): ModelFiles | null {
  /** the only or the smaller (int8) file for a part; exports often ship both */
  const part = (pattern: RegExp): string | undefined => {
    const found = names.filter((n) => pattern.test(n)).sort()
    return found.find((n) => /int8/i.test(n)) ?? found[0]
  }
  const tokens = names.includes('tokens.txt') ? 'tokens.txt' : part(/tokens\.txt$/i)
  if (!tokens) return null

  const merged = part(/^decoder_model_merged\.(?:ort|onnx)$/i)
  const moonshine = part(/^encoder_model\.(?:ort|onnx)$/i)
  if (merged && moonshine) return { family: 'moonshine', tokens, encoder: moonshine, decoder: merged }

  const encoder = part(/(?:^|-)encoder.*\.onnx$/i)
  const decoder = part(/(?:^|-)decoder.*\.onnx$/i)
  const joiner = part(/(?:^|-)joiner.*\.onnx$/i)
  if (!encoder || !decoder) return null
  if (joiner) return { family: 'transducer', tokens, encoder, decoder, joiner }
  // Whisper's files are named after the model: base.en-encoder.int8.onnx, base.en-tokens.txt
  return /.-tokens\.txt$/i.test(tokens) ? { family: 'whisper', tokens, encoder, decoder } : null
}
