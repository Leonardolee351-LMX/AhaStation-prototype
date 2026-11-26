import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Composer, VoiceBar } from '../components/Composer'
import { DesktopApprovalDeck } from '../components/DesktopApprovalDeck'
import { PuzzleCompanion } from '../components/PuzzleCompanion'
import { IconHistory } from '../icons'
import { formatTime } from '../lib'
import { useWorkspace } from '../store'
import type { ChatMessage } from '../types'
import { Avatar, Button } from '../ui'

export function HostChat() {
  const { state, dispatch, openOrStartProjectDiscussion } = useWorkspace()
  const [expanded, setExpanded] = useState(false)
  const historyId = useId()
  const log = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const messages = state.messages.filter((message) => message.channelType === 'host' && message.channelId === 'host')
  const latest = messages.at(-1)
  const latestId = latest?.id
  const interacted = messages.some((message) => message.role === 'you')
  const thinking = latest?.role === 'you'
  const recording = state.voice?.origin.channelType === 'host'
  const railVoice = recording && state.voice?.target === 'rail'
  const suggestion = state.hostDiscussionSuggestion

  useLayoutEffect(() => {
    if (expanded && log.current && atEnd.current) log.current.scrollTop = log.current.scrollHeight
  }, [expanded, latestId, messages.length])

  function discussSuggestion() {
    if (!suggestion) return
    dispatch({ type: 'set-host-discussion-suggestion', suggestion: null })
    if (suggestion.projectId) openOrStartProjectDiscussion(suggestion.projectId, { topic: suggestion.topic })
    else dispatch({ type: 'set-dialog', dialog: { type: 'project-picker', topic: suggestion.topic } })
  }
  return (
    <section className="aha-desktop-home" aria-label="Aha 首页">
      <div className="aha-desktop-home-inner">
        <header className="aha-home-hero">
          <PuzzleCompanion size={112} mood={recording ? 'listening' : 'present'} className="aha-home-avatar" label="Aha 虚拟形象" />
          <div className="aha-home-heading">
            <h1>Aha</h1>
            {recording && <p>正在听</p>}
          </div>
          <Button className="aha-home-history-toggle" variant="ghost" aria-expanded={expanded} aria-controls={historyId}
            onClick={() => { atEnd.current = true; setExpanded(!expanded) }}>
            <IconHistory size={18} /> {expanded ? '收起历史对话' : '历史对话'}
          </Button>
        </header>

        <div id={historyId} className={`aha-home-history${expanded ? ' is-expanded' : ''}`} inert={!expanded} aria-hidden={!expanded}>
          <div className="aha-home-history-inner">
            <div className="aha-home-history-log" ref={log} role="region" aria-label="历史对话" tabIndex={expanded ? 0 : -1}
              onScroll={(event) => {
                const viewport = event.currentTarget
                atEnd.current = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 8
              }}>
              {messages.length ? messages.map((message) => <HomeMessage key={message.id} message={message} />)
                : <p className="aha-muted">暂无历史对话</p>}
              {thinking && <p className="aha-muted" role="status">Aha 正在整理回复…</p>}
            </div>
          </div>
        </div>

        {!expanded && interacted && <div className="aha-home-reply" role="status">
          {thinking ? 'Aha 正在整理回复…' : latest?.text}
        </div>}

        <DesktopApprovalDeck />

        <div className="aha-home-composer">
          {suggestion && <Button size="sm" onClick={discussSuggestion}>发起讨论</Button>}
          {railVoice ? <VoiceBar /> : <Composer channelType="host" channelId="host" placeholder="给 Aha 发消息…" />}
        </div>
      </div>
    </section>
  )
}

function HomeMessage({ message }: { message: ChatMessage }) {
  const { agent } = useWorkspace()
  const person = agent(message.authorId)
  const outgoing = message.role === 'you'
  return (
    <article className={`aha-msg${outgoing ? ' aha-msg--you' : ''}`}>
      {person && <Avatar agent={person} size="sm" />}
      <div>
        <p className="aha-msg-who">
          {outgoing ? '你' : person?.name ?? 'Aha'}
          {message.interrupted && <span className="aha-interrupted">已打断</span>}
          <time className="aha-msg-time" dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
        </p>
        <p className="aha-msg-body">{message.text}</p>
      </div>
    </article>
  )
}
