import { useEffect, useId, useRef, type ReactNode } from 'react'
import { taskProcessRatio } from '../components/TaskProcess'
import { IconChevronDown, IconChevronRight } from '../icons'
import { formatTime, formatWait } from '../lib'
import { useWorkspace } from '../store'
import type { Approval, ChatMessage, Task, WorkflowEvent } from '../types'

export function taskProgress(task: Task, events: WorkflowEvent[] = []) {
  if (task.status === 'review' || task.status === 'done') return 100
  return Math.round(taskProcessRatio(task.status, events.filter((event) => event.taskId === task.id)) * 100)
}

export function PortraitDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected && !trigger.closest('[hidden]')) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className="hhp-theme hhp-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="hhp-dialog-inner">
        <header className="hhp-dialog-heading">
          <h2 id={titleId}>{title}</h2>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function PortraitMessage({ message, hostName = 'Aha 助理', speaker }: { message: ChatMessage; hostName?: string; speaker?: string }) {
  const { agent } = useWorkspace()
  const outgoing = message.role === 'you'
  const name = speaker ?? (outgoing ? '你' : message.role === 'host' ? hostName : agent(message.authorId)?.name ?? '系统')
  return (
    <article className={`hhp-message${outgoing ? ' is-outgoing' : ''}`}>
      <div className="hhp-message-meta">
        <strong>{name}</strong>
        <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
      </div>
      <p className="hhp-message-bubble">{message.text}</p>
    </article>
  )
}

export function PortraitComposer({ value, onChange, onSend, label, rows = 1, sendDisabled = false }: {
  value: string
  onChange: (value: string) => void
  onSend: (value: string) => void
  label: string
  rows?: number
  sendDisabled?: boolean
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const submit = () => {
    if (!sendDisabled && value.trim()) {
      onSend(value.trim())
      input.current?.focus({ preventScroll: true })
    }
  }
  return (
    <form className="hhp-composer" onSubmit={(event) => { event.preventDefault(); submit() }}>
      <textarea
        ref={input}
        aria-label={label}
        placeholder={`${label}…`}
        rows={rows}
        maxLength={600}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
          event.preventDefault()
          submit()
        }}
      />
      <button type="submit" className="hhp-button is-primary" disabled={sendDisabled || !value.trim()}>发送</button>
    </form>
  )
}

export function PortraitApproval({ approval, onTask, onShowApproval, inTask = false }: {
  approval: Approval
  onTask?: (id: string) => void
  onShowApproval: (id: string) => void
  inTask?: boolean
}) {
  const { agent, task, project, dispatch, state } = useWorkspace()
  const item = task(approval.taskId)
  const owner = item ? agent(item.ownerAgentId)?.name : undefined
  const projectName = item ? project(item.projectId)?.name : undefined
  const pending = approval.status === 'pending'
  const approved = approval.status === 'approved'
  const chosen = approval.options?.find((option) => option.id === approval.decision)
  const result = approved ? (chosen ? `已确认 · ${chosen.label}` : '已允许') : '已拒绝'
  const receipt = state.events.findLast((event) => event.approvalId === approval.id && event.type === 'approval')
  const detail = pending ? approval.impact ?? approval.detail : receipt?.text ?? (approved ? approval.effect : `${owner ?? '负责人'}会补充说明。`)
  const context = [owner, item?.repositoryId, item?.pullRequests?.[0] ? `PR #${item.pullRequests[0]}` : undefined].filter(Boolean).join(' · ')
  return (
    <article className={`hhp-card hhp-approval${approval.blocked && pending ? ' is-blocking' : ''}`} data-pending-approval={pending || undefined}>
      <div className="hhp-approval-meta">
        <span>{[!inTask && projectName, approval.kind].filter(Boolean).join(' · ')}</span>
        <span className={`hhp-tag ${pending ? 'is-warning' : approved ? 'is-success' : 'is-neutral'}`}>
          {pending ? `${approval.blocked ? '阻塞' : '待审批'} · ${formatWait(approval.requestedAt)}` : result}
        </span>
      </div>
      <h3>{approval.title}</h3>
      {detail && <p>{detail}</p>}
      {context && <p className="hhp-approval-context">{context}</p>}
      <div className="hhp-approval-actions">
        {pending && <>
          <button type="button" className="hhp-button is-quiet" onClick={() => dispatch({ type: 'resolve-approval', approvalId: approval.id, decision: 'rejected' })}>{inTask ? '退回' : '拒绝'}</button>
          <button type="button" className="hhp-button is-primary" onClick={() => {
            if (approval.options?.length) onShowApproval(approval.id)
            else dispatch({ type: 'resolve-approval', approvalId: approval.id, decision: 'approved' })
          }}>{inTask ? '确认批准' : '允许'}</button>
        </>}
        {onTask && item && <button type="button" className="hhp-button is-quiet hhp-approval-task" onClick={() => onTask(item.id)}>
          查看任务 <IconChevronRight size={16} />
        </button>}
      </div>
    </article>
  )
}

export function PortraitApprovalStack({ lead, remaining, expanded, onExpand, onTask, onShowApproval }: {
  lead: Approval
  remaining: Approval[]
  expanded: boolean
  onExpand: () => void
  onTask: (id: string) => void
  onShowApproval: (id: string) => void
}) {
  const regionId = useId()
  return (
    <>
      <PortraitApproval approval={lead} onTask={onTask} onShowApproval={onShowApproval} />
      {remaining.length > 0 && <>
        <button type="button" className="hhp-button is-quiet hhp-expand-queue" aria-expanded={expanded} aria-controls={regionId} onClick={onExpand}>
          {expanded ? '收起其他审批' : `展开其余 ${remaining.length} 条审批`}
          <IconChevronDown size={16} />
        </button>
        <div id={regionId} className="hhp-approval-remaining" hidden={!expanded}>
          {expanded && remaining.map((approval) => <PortraitApproval key={approval.id} approval={approval} onTask={onTask} onShowApproval={onShowApproval} />)}
        </div>
      </>}
    </>
  )
}
