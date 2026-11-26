import { useEffect, useRef, useState } from 'react'
import { Composer } from '../components/Composer'
import { ViewTitle } from '../components/SurfaceLogo'
import { formatTime, formatWait } from '../lib'
import { useWorkspace } from '../store'
import type { Approval, WorkflowEvent } from '../types'
import { Avatar, Badge, Button, Dialog } from '../ui'

export function TaskSession({ taskId }: { taskId: string }) {
  const { state, task, agent, project } = useWorkspace()
  const item = task(taskId)
  const owner = agent(item?.ownerAgentId ?? '')
  const log = useRef<HTMLDivElement>(null)
  const events = state.events.filter((event) => event.taskId === taskId && event.type !== 'chat' && event.type !== 'approval')
  const chats = state.messages.filter((message) => message.channelType === 'task' && message.channelId === taskId)
  const approvals = state.approvals.filter((row) => row.taskId === taskId)
  const previous = useRef({ taskId, count: chats.length })

  useEffect(() => {
    const viewport = log.current
    if (viewport && previous.current.taskId !== taskId) viewport.scrollTop = 0
    else if (viewport && chats.length > previous.current.count) viewport.scrollTop = viewport.scrollHeight
    previous.current = { taskId, count: chats.length }
  }, [taskId, chats.length])

  if (!item) return <div className="aha-empty">找不到这个任务。</div>
  const showAcceptance = item.status === 'review' && approvals.every((request) => request.status !== 'pending')

  return (
    <section className="aha-page aha-session">
      <header className="aha-session-head">
        <ViewTitle kind="agent" letter={owner?.name} kicker={project(item.projectId)?.name} title={item.name} />
      </header>
      <section className="aha-session-log aha-workflow-log" ref={log} aria-label="智能体工作流">
        <h2 className="aha-workflow-title">智能体工作流</h2>
        {events.filter((event) => event.type !== 'acceptance').map((event) => <EventBlock key={event.id} event={event} />)}
        {!events.length && <p className="aha-muted">{item.status === 'todo' ? '任务已排队，等待 Aha Host 指派。' : item.latestUpdate}</p>}
        {approvals.map((approval) => <ApprovalCard key={approval.id} approval={approval} />)}
        {showAcceptance && <AcceptanceCard taskId={item.id} name={item.name} />}
        {events.filter((event) => event.type === 'acceptance').map((event) => <EventBlock key={event.id} event={event} />)}
        {chats.map((message) => {
          const person = agent(message.authorId)
          return (
            <article key={message.id} className={`aha-msg${message.role === 'you' ? ' aha-msg--you' : ''}`}>
              {person && <Avatar agent={person} size="sm" />}
              <div>
                <p className="aha-msg-who">
                  {message.role === 'you' ? `你 → ${owner?.name ?? '负责人'}` : `${person?.name ?? '智能体'} → 你`}
                  <time className="aha-msg-time">{formatTime(message.createdAt)}</time>
                </p>
                <p className="aha-msg-body">{message.text}</p>
              </div>
            </article>
          )
        })}
      </section>
      <Composer channelType="task" channelId={item.id} projectId={item.projectId} placeholder={`发消息给 ${owner?.name ?? '负责人'}…`} />
    </section>
  )
}

function EventBlock({ event }: { event: WorkflowEvent }) {
  const { agent } = useWorkspace()
  const actor = agent(event.actorId)
  const recipient = event.recipientId ? agent(event.recipientId) : undefined
  const label =
    event.type === 'assign'
      ? '指派'
      : event.type === 'step'
        ? '步骤'
        : event.type === 'report'
          ? '回报'
          : event.type === 'approval'
            ? '审批'
            : event.type === 'acceptance'
              ? '验收'
              : '对话'
  return (
    <article className="aha-flow">
      {actor ? <Avatar agent={actor} size="sm" /> : null}
      <div>
        <p className="aha-msg-who">
          <Badge tone="neutral">{label}</Badge>
          <span>{actor?.name ?? '系统'}{recipient ? ` → ${recipient.name}` : ''}</span>
          <time className="aha-msg-time">{formatTime(event.occurredAt)}</time>
        </p>
        <p className="aha-msg-body">{event.text}</p>
      </div>
    </article>
  )
}

function ApprovalCard({ approval }: { approval: Approval }) {
  const { dispatch } = useWorkspace()
  const pending = approval.status === 'pending'
  const option = approval.options?.find((choice) => choice.id === approval.decision)
  const result = approval.status === 'rejected' ? '已拒绝' : option ? `已允许 · ${option.label}` : '已允许'

  return (
    <article className="aha-decision" aria-label="审批卡片">
      <div className="aha-decision-top">
        <Badge tone={pending ? 'warning' : approval.status === 'approved' ? 'success' : 'neutral'}>
          {pending ? approval.blocked ? '阻塞' : '待审批' : result}
        </Badge>
        <span>{approval.kind}{pending ? ` · ${formatWait(approval.requestedAt)}` : ''}</span>
      </div>
      <h3>{approval.title}</h3>
      {pending && <div className="aha-decision-actions">
        <Button size="sm" onClick={() => dispatch({ type: 'set-dialog', dialog: { type: 'approval', approvalId: approval.id } })}>查看</Button>
        <Button size="sm" onClick={() => dispatch({ type: 'resolve-approval', approvalId: approval.id, decision: 'rejected' })}>拒绝</Button>
        <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'resolve-approval', approvalId: approval.id, decision: 'approved' })}>允许</Button>
      </div>}
    </article>
  )
}

function AcceptanceCard({ taskId, name }: { taskId: string; name: string }) {
  const { dispatch, task } = useWorkspace()
  const [viewing, setViewing] = useState(false)
  const item = task(taskId)
  function decide(allow: boolean) {
    dispatch({ type: 'accept-delivery', taskId, allow })
  }

  return (
    <article className="aha-decision">
      <div className="aha-decision-top">
        <Badge tone="success">待验收</Badge>
      </div>
      <h3>交付待验收</h3>
      <p>交付说明与验证记录已就绪。</p>
      <div className="aha-decision-actions">
        <Button size="sm" onClick={() => setViewing(true)}>查看</Button>
        <Button size="sm" onClick={() => decide(false)}>拒绝</Button>
        <Button size="sm" variant="primary" onClick={() => decide(true)}>允许</Button>
      </div>
      {viewing && <Dialog open title="交付验收" onClose={() => setViewing(false)}>
        <div className="aha-form">
          <strong>{name}</strong>
          {item?.goal && <p>{item.goal}</p>}
          <p>{item?.latestUpdate || '交付说明与验证记录已就绪。'}</p>
          <div className="aha-dialog-actions"><Button onClick={() => setViewing(false)}>关闭</Button></div>
        </div>
      </Dialog>}
    </article>
  )
}

