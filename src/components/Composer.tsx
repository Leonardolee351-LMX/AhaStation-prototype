import { useEffect, useRef } from 'react'
import { VOICE_SAMPLE } from '../data'
import { IconMic } from '../icons'
import { isHandheldView, useWorkspace } from '../store'
import type { ChannelType } from '../types'
import { Button } from '../ui'
import './desktop-composer.css'

const LIMITS: Record<ChannelType, number> = { host: 1000, discussion: 1000, task: 600 }

export function Composer({ channelType, channelId, projectId, placeholder }: {
  channelType: ChannelType
  channelId: string
  projectId?: string
  placeholder: string
}) {
  const { state, dispatch, sendText, startVoice } = useWorkspace()
  const limit = LIMITS[channelType]
  const draft = channelType === 'host' ? state.drafts.host
    : channelType === 'task' ? state.drafts.tasks[channelId] ?? '' : state.drafts.discussions[channelId] ?? ''
  const recording = state.voice?.target === 'composer' && state.voice.origin.channelType === channelType && state.voice.origin.channelId === channelId
  const field = useRef<HTMLTextAreaElement>(null)
  const voiceButton = useRef<HTMLButtonElement | null>(null)
  const returnFocus = useRef<'voice' | 'text' | null>(null)

  useEffect(() => {
    if (recording || !field.current) return
    const input = field.current
    input.style.height = 'auto'
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`
    if (returnFocus.current === 'voice') voiceButton.current?.focus({ preventScroll: true })
    else if (returnFocus.current === 'text') input.focus({ preventScroll: true })
    returnFocus.current = null
  }, [draft, recording])

  const submit = () => {
    if (draft.trim()) sendText(channelType, channelId, draft.slice(0, limit), projectId)
  }
  if (recording) return <VoiceBar onFinish={(sent) => { returnFocus.current = sent ? 'text' : 'voice' }} />

  return (
    <form className="aha-composer aha-demo-composer" onSubmit={(event) => { event.preventDefault(); submit() }}>
      <textarea ref={field} rows={1} value={draft} maxLength={limit} placeholder={placeholder} aria-label={placeholder}
        onChange={(event) => dispatch({ type: 'set-draft', channelType, channelId, text: event.target.value })}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
          event.preventDefault()
          submit()
        }}
      />
      <div className="aha-composer-actions">
        <button ref={voiceButton} type="button" className="aha-btn aha-btn--ghost aha-btn--sm aha-btn--icon aha-composer-voice"
          aria-label="开始语音输入" title="开始语音输入" disabled={Boolean(state.voice)}
          onClick={() => startVoice({ channelType, channelId, projectId }, 'composer')}>
          <IconMic size={16} />
        </button>
        <Button type="submit" size="sm" variant="primary" disabled={!draft.trim()}>发送</Button>
      </div>
    </form>
  )
}

export function VoiceBar({ onFinish }: { onFinish?: (sent: boolean) => void } = {}) {
  const { state, dispatch, sendText } = useWorkspace()
  const voice = state.voice
  const phase = voice?.phase
  const channelType = voice?.origin.channelType
  const channelId = voice?.origin.channelId
  const projectId = voice?.origin.projectId
  const target = voice?.target

  useEffect(() => {
    if (isHandheldView()) return
    if (phase !== 'listening' || !channelType || !channelId || !target) return
    const sample = channelType === 'task' ? '请汇报这项任务的进展。'
      : channelType === 'discussion' ? '请总结当前讨论的进展。' : VOICE_SAMPLE
    let index = 0
    const origin = { channelType, channelId, projectId }
    const timer = window.setInterval(() => {
      index += 1
      dispatch({ type: 'set-voice', voice: { phase: 'listening', origin, target, transcript: sample.slice(0, index) } })
      if (index >= sample.length) window.clearInterval(timer)
    }, 42)
    return () => window.clearInterval(timer)
  }, [phase, channelType, channelId, projectId, target, dispatch])

  useEffect(() => {
    if (!phase) return
    function cancelWithEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return
      event.preventDefault()
      onFinish?.(false)
      dispatch({ type: 'set-voice', voice: null })
    }
    window.addEventListener('keydown', cancelWithEscape)
    return () => window.removeEventListener('keydown', cancelWithEscape)
  }, [phase, onFinish, dispatch])

  if (!voice) return null
  return (
    <div className="aha-voice aha-voice--promoted" aria-label="语音输入">
      <div className="aha-voice-head"><IconMic size={20} /><p className="aha-voice-kicker" role="status">正在听 · 实时转写</p></div>
      <Waveform />
      <p className="aha-voice-text">{voice.transcript || '正在聆听…'}</p>
      <div className="aha-voice-actions">
        <Button size="sm" onClick={() => { onFinish?.(false); dispatch({ type: 'set-voice', voice: null }) }}>取消</Button>
        <Button size="sm" variant="primary" disabled={!voice.transcript.trim()} onClick={() => {
          onFinish?.(true)
          sendText(voice.origin.channelType, voice.origin.channelId, voice.transcript.slice(0, LIMITS[voice.origin.channelType]), voice.origin.projectId, { preserveDraft: true })
        }}>发送</Button>
      </div>
    </div>
  )
}

export function Waveform() {
  return (
    <div className="aha-wave" aria-hidden="true">
      {Array.from({ length: 16 }, (_, index) => <span key={index} style={{ animationDelay: `${index * 0.07}s` }} />)}
    </div>
  )
}
