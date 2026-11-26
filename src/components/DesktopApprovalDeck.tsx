import { useEffect, useId, useRef, useState, type Ref } from 'react'
import { IconChevronRight } from '../icons'
import { formatWait } from '../lib'
import { useWorkspace } from '../store'
import type { Approval } from '../types'
import { Badge, Button } from '../ui'
import './desktop-approval-deck.css'

export function DesktopApprovalDeck() {
  const { state, dispatch, pendingOf, openTask } = useWorkspace()
  const pending = pendingOf()
  const front = pending[0]
  const [previous, setPrevious] = useState(front)
  const [outgoing, setOutgoing] = useState<Approval | null>(null)
  const headingId = useId()
  const deck = useRef<HTMLElement>(null)
  const nextHeading = useRef<HTMLHeadingElement>(null)
  const decisionMadeHere = useRef<string | null>(null)

  if (previous !== front) {
    setPrevious(front)
    if (previous && previous.id !== front?.id && !pending.some((item) => item.id === previous.id)) {
      setOutgoing(previous)
    }
  }

  useEffect(() => {
    if (!outgoing) return
    // Fallback for an interrupted CSS animation, such as a motion preference change.
    const timer = window.setTimeout(() => setOutgoing(null), 400)
    return () => window.clearTimeout(timer)
  }, [outgoing])

  useEffect(() => {
    const decisionId = decisionMadeHere.current
    if (!decisionId || outgoing || state.dialog) return
    decisionMadeHere.current = null
    if (decisionId === front?.id) return
    const active = document.activeElement
    if (active === document.body || deck.current?.contains(active)) {
      nextHeading.current?.focus({ preventScroll: true })
    }
  }, [front?.id, outgoing, state.dialog])

  function decide(id: string, decision: 'approved' | 'rejected') {
    decisionMadeHere.current = id
    dispatch({ type: 'resolve-approval', approvalId: id, decision })
  }

  const backLayers = Math.min(2, Math.max(pending.length - 1 + Number(Boolean(outgoing)), 0))

  return (
    <section className="aha-approval-deck" ref={deck} aria-labelledby={headingId}>
      <header className="aha-approval-deck-head">
        <h2 id={headingId}>待审批</h2>
        <span aria-live="polite">{pending.length} 项待审批</span>
      </header>
      <div className={`aha-approval-deck-stack has-${backLayers}-layers`}>
        {backLayers > 0 && <span className="aha-approval-deck-layer" aria-hidden="true" />}
        {backLayers > 1 && <span className="aha-approval-deck-layer is-back" aria-hidden="true" />}
        {front ? (
          <ApprovalCard
            key={front.id}
            approval={front}
            inactive={Boolean(outgoing)}
            headingRef={nextHeading}
            onView={() => openTask(front.taskId)}
            onDecision={(decision) => decide(front.id, decision)}
          />
        ) : (
          <div className="aha-approval-deck-empty">
            <h3 tabIndex={-1} ref={nextHeading}>暂无待审批事项</h3>
          </div>
        )}
        {outgoing && (
          <div
            key={outgoing.id}
            className="aha-approval-deck-departure"
            inert
            aria-hidden="true"
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget) setOutgoing(null)
            }}
          >
            <ApprovalCard approval={outgoing} />
          </div>
        )}
      </div>
    </section>
  )
}

function ApprovalCard({ approval, inactive, headingRef, onView, onDecision }: {
  approval: Approval
  inactive?: boolean
  headingRef?: Ref<HTMLHeadingElement>
  onView?: () => void
  onDecision?: (decision: 'approved' | 'rejected') => void
}) {
  const { project, task } = useWorkspace()
  const item = task(approval.taskId)
  const projectName = item ? project(item.projectId)?.name : undefined
  const headingId = useId()

  return (
    <article className="aha-approval-deck-card" aria-labelledby={headingId} inert={inactive}>
      <div className="aha-approval-deck-meta">
        <span>{[projectName, approval.kind].filter(Boolean).join(' · ')}</span>
        <span>{approval.blocked && <Badge tone="warning">阻塞</Badge>}<span>{formatWait(approval.requestedAt)}</span></span>
      </div>
      <h3 id={headingId} ref={headingRef} tabIndex={-1}>{approval.title}</h3>
      {item && item.name !== approval.title && <p className="aha-approval-deck-task">{item.name}</p>}
      <p className="aha-approval-deck-detail">{approval.impact || approval.detail}</p>
      <div className="aha-approval-deck-actions">
        <Button size="sm" variant="ghost" className="aha-approval-deck-view" onClick={onView} disabled={!item}>
          查看任务 <IconChevronRight size={14} />
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onDecision?.('rejected')}>拒绝</Button>
        <Button size="sm" variant="primary" onClick={() => onDecision?.('approved')}>允许</Button>
      </div>
    </article>
  )
}
