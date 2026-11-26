import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { IconHistory } from '../icons'

export type StreamingReply = { user: string; text: string; fading: boolean }

export function PortraitReply({ reply, fallback }: { reply: StreamingReply | null; fallback: string }) {
  return (
    <>
      {reply?.user && <div className={`hhp-transient${reply.fading ? ' is-fading' : ''}`}>
        <div><p className="hhp-message-bubble">{reply.user}</p></div>
      </div>}
      <p className="hhp-message-bubble hhp-latest-reply">
        {reply ? reply.text || <span className="hhp-thinking" role="status">思考中</span> : fallback}
      </p>
    </>
  )
}

export function PortraitAssistantHeader({ title, avatar, summary, conversationId, expanded, disabled, onToggle }: {
  title: string
  avatar: ReactNode
  summary: ReactNode
  conversationId: string
  expanded: boolean
  disabled?: boolean
  onToggle: () => void
}) {
  return (
    <section className="hhp-assistant-header" aria-label={`${title}汇报`}>
      <div className="hhp-assistant-row">
        <div className="hhp-assistant-avatar" aria-hidden="true">{avatar}</div>
        <div className="hhp-assistant-copy">
          <h2>{title}</h2>
          {summary}
        </div>
        <button type="button" className="hhp-button is-quiet hhp-history-button" disabled={disabled}
          aria-expanded={expanded} aria-controls={conversationId} onClick={onToggle}>
          <IconHistory size={15} /> {expanded ? '收起记录' : '对话记录'}
        </button>
      </div>
    </section>
  )
}

export function PortraitConversation({ id, expanded, active = true, inert, history, children }: {
  id: string
  expanded: boolean
  active?: boolean
  inert?: boolean
  history: { id: string; content: ReactNode }[]
  children: ReactNode
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const tail = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const lastId = history.at(-1)?.id

  useLayoutEffect(() => {
    const log = viewport.current
    const visibleMessages = tail.current
    if (!active || !expanded || !log || !visibleMessages) return
    atEnd.current = true
    const sizeWindow = () => {
      log.style.setProperty('--hhp-history-height', `${visibleMessages.offsetHeight}px`)
      if (atEnd.current) log.scrollTop = log.scrollHeight
    }
    sizeWindow()
    const observer = new ResizeObserver(sizeWindow)
    observer.observe(visibleMessages)
    return () => observer.disconnect()
  }, [active, expanded])

  useLayoutEffect(() => {
    const log = viewport.current
    if (active && expanded && log && atEnd.current) log.scrollTop = log.scrollHeight
  }, [active, expanded, lastId, history.length])

  return (
    <div id={id} className={`hhp-latest${expanded ? ' is-expanded' : ''}`} inert={inert}>
      {expanded && <p className="hhp-history-caption">
        {history.length > 2 ? '向上滚动查看更多记录' : history.length ? '最近对话' : '暂无历史消息'}
      </p>}
      <div ref={viewport} className="hhp-conversation-view" role={expanded ? 'region' : undefined}
        aria-label={expanded ? '对话记录' : undefined} tabIndex={expanded ? 0 : undefined}
        onScroll={(event) => {
          const log = event.currentTarget
          atEnd.current = log.scrollHeight - log.clientHeight - log.scrollTop < 4
        }}>
        {expanded && history.length > 2 && <div className="hhp-history-older">
          {history.slice(0, -2).map(({ id, content }) => <div key={id}>{content}</div>)}
        </div>}
        <div ref={tail} className="hhp-conversation-tail">
          {expanded && history.slice(-2).map(({ id, content }) => <div key={id}>{content}</div>)}
          {children}
        </div>
      </div>
    </div>
  )
}
