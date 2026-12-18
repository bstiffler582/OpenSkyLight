import { SPEECH_MODELS, type SpeechStatus, type VoiceSettings } from '@shared/speech'
import { useSettings, useSettingsMutation, useSpeechMutations, useSpeechStatus } from '../../api/hooks'
import { BigButton, FieldLabel, SegmentedControl, Toggle } from '../../components/ui'

function describeStatus(status: SpeechStatus): string {
  if (status.state === 'downloading')
    return `Downloading the speech model: ${status.receivedMB} of ${status.totalMB} MB`
  if (status.state === 'loading') return 'Getting the speech model ready…'
  if (status.state === 'ready') return 'Ready. Tap the microphone and talk.'
  return status.state === 'error' ? status.message : ''
}

export function VoiceSection() {
  const { data: settings } = useSettings()
  const { data: status } = useSpeechStatus()
  const mutation = useSettingsMutation()
  const { pickFolder, retry } = useSpeechMutations()
  if (!settings) return null
  const voice = settings.voice
  const set = (patch: Partial<VoiceSettings>): void => mutation.mutate({ voice: { ...voice, ...patch } })
  const model = voice.model === 'custom' ? null : SPEECH_MODELS[voice.model]

  return (
    <div>
      <FieldLabel>Voice</FieldLabel>
      <div className="flex flex-col gap-3 rounded-2xl bg-paper-deep/50 p-4">
        <div className="flex items-center gap-3">
          <span className="flex-1 text-base font-semibold text-ink-soft">
            Talk to the microphone button to add events, list items and timers. What you say stays on this computer.
          </span>
          <Toggle checked={voice.enabled} onChange={(enabled) => set({ enabled })} label="Voice" />
        </div>
        {/* chosen before switching on, so the right one is downloaded */}
        <div className="flex">
          <SegmentedControl
            value={voice.model}
            onChange={(id) => set({ model: id })}
            options={[
              { value: 'parakeet-ultra', label: SPEECH_MODELS['parakeet-ultra'].label },
              { value: 'moonshine-base', label: SPEECH_MODELS['moonshine-base'].label },
              { value: 'custom', label: 'My own model' }
            ]}
          />
        </div>
        {model ? (
          <p className="text-sm font-semibold text-ink-faint">
            {model.hint} Downloaded once ({model.downloadMB} MB).
          </p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-base font-bold text-ink-soft">
                {voice.folder ?? 'No model folder chosen'}
              </span>
              <button
                type="button"
                onClick={() => pickFolder.mutate(undefined)}
                className="pressable rounded-full border-2 border-line bg-card px-4 py-1.5 text-sm font-bold text-ink-soft"
              >
                Choose folder
              </button>
            </div>
            <p className="text-sm font-semibold text-ink-faint">
              A folder with a Parakeet, Moonshine or Whisper model for sherpa-onnx.
            </p>
          </>
        )}
        {voice.enabled && status && status.state !== 'off' && (
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <p
                role="status"
                className={`text-base font-bold ${status.state === 'error' ? 'text-ember-deep' : 'text-ink-soft'}`}
              >
                {describeStatus(status)}
              </p>
              {status.state === 'downloading' && (
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-ember"
                    style={{ width: `${(100 * status.receivedMB) / status.totalMB}%` }}
                  />
                </div>
              )}
            </div>
            {status.state === 'error' && (
              <BigButton variant="ghost" onClick={() => retry.mutate(undefined)}>
                Try again
              </BigButton>
            )}
          </div>
        )}
        {voice.model === 'parakeet-ultra' && (
          <p className="text-xs font-semibold text-ink-faint">
            Parakeet Ultra by Moondream, based on NVIDIA Parakeet TDT 0.6B v3, converted for sherpa-onnx. License:
            CC BY 4.0.
          </p>
        )}
      </div>
    </div>
  )
}
