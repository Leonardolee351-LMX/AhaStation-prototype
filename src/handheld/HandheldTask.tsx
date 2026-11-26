import { useId, useRef, useState, type ReactNode } from 'react'
import { useWorkspace } from '../store'
import { Avatar } from '../ui'
import { TASK_STATUS_LABEL, type ChatMessage, type DiffFile, type PullRequest, type Task } from '../types'
import {
  PortraitApproval,
  PortraitDialog,
  PortraitMessage,
} from './PortraitUI'
import { HandheldTaskRelated } from './HandheldTaskRelated'
import { PortraitAssistantHeader, PortraitConversation, PortraitReply, type StreamingReply } from './PortraitConversation'
import './handheld-task.css'

type TaskProps = {
  taskId: string
  onShowApproval: (id: string) => void
  active: boolean
  onDiscuss: (task: Task) => void
  captureState?: string
  voicePreview?: ReactNode
  reply: StreamingReply | null
}

function taskPullRequests(task: Task, pullRequests: PullRequest[]) {
  return pullRequests.filter((pr) => pr.taskId === task.id || (
    pr.projectId === task.projectId && pr.repositoryId === task.repositoryId && task.pullRequests?.includes(pr.number)
  ))
}

function TaskDiffCode({ file, side }: { file: DiffFile; side: 'before' | 'after' }) {
  const before = side === 'before'
  const lines = file.hunks.filter((line) => line.changeType !== (before ? 'add' : 'delete'))
  const emptyText = before && file.changeType === 'add' ? '文件尚未创建'
    : !before && file.changeType === 'delete' ? '文件已删除' : '没有可显示的内容'

  return (
    <section className="hhp-task-diff-version">
      <h3>{before ? '修改前' : '修改后'}</h3>
      {lines.length ? (
        <pre aria-label={before ? '修改前的内容' : '修改后的内容'}><code>{lines.map((line, index) => (
          <span className={`hhp-task-diff-line is-${line.changeType}`} key={index}>
            <span className="hhp-task-diff-number" aria-hidden="true">{before ? line.oldLine : line.newLine}</span>
            <span>{line.text || '\u00a0'}</span>
          </span>
        ))}</code></pre>
      ) : <p className="hhp-muted">{emptyText}</p>}
    </section>
  )
}

function TaskDiff({ pr }: { pr: PullRequest }) {
  const [fileIndex, setFileIndex] = useState(0)
  const file = pr.files[fileIndex]

  return (
    <div className="hhp-task-diff">
      <p className="hhp-task-diff-path">{pr.headRef} → {pr.baseRef} · 只读</p>
      {pr.files.length > 1 ? (
        <div className="hhp-task-diff-files" role="group" aria-label="变更文件">
          {pr.files.map((item, index) => <button type="button" className="hhp-button" key={`${pr.repositoryId}#${pr.number}:${index}`}
            aria-pressed={fileIndex === index} onClick={() => setFileIndex(index)}>{item.path}</button>)}
        </div>
      ) : file ? <p className="hhp-task-diff-path">{file.path}</p> : null}
      {file ? (
        <div className="hhp-task-diff-versions">
          <TaskDiffCode file={file} side="before" />
          <TaskDiffCode file={file} side="after" />
        </div>
      ) : <p className="hhp-empty">此 PR 暂无可查看的文件变更。</p>}
    </div>
  )
}

export function HandheldTask({ taskId, onShowApproval, active, onDiscuss, captureState, voicePreview, reply }: TaskProps) {
  const workspace = useWorkspace()
  const { state, dispatch, task, project, agent, agentName, pendingOf } = workspace
  const item = task(taskId)
  const [selectedPr, setSelectedPr] = useState<PullRequest | null>(null)
  const [expanded, setExpanded] = useState(false)
  const conversationId = useId()
  const approvalsRef = useRef<HTMLElement>(null)

  if (!item) return <p className="hhp-empty">此任务暂不可用。</p>

  const pending = pendingOf(item.projectId).filter((approval) => approval.taskId === item.id)
  const blocked = pending.some((approval) => approval.blocked)
  const events = state.events.filter((event) => event.taskId === item.id)
  const pullRequests = taskPullRequests(item, state.prs)
  const canReview = item.status === 'review' && pending.length === 0
  const person = agent(item.ownerAgentId)
  const owner = person?.name ?? '任务负责人'
  const messages = state.messages.filter((message) => message.channelType === 'task' && message.channelId === taskId)
  const latest = messages.findLast((message) => message.authorId === item.ownerAgentId && message.role !== 'you')
  const liveMessageId = reply ? messages.findLast((message) => message.role === 'you')?.id : latest?.id
  const history = expanded ? [
    ...messages.filter((message) => message.id !== liveMessageId).map((message) => ({
      message,
      speaker: undefined,
    })),
    ...events.filter((event) => event.type !== 'chat').map((event) => {
      const message: ChatMessage = {
        id: event.id, channelType: 'task', channelId: taskId, authorId: event.actorId,
        role: 'system', text: event.text, createdAt: event.occurredAt,
      }
      const speaker = event.recipientId
        ? `${agentName(event.actorId)} → ${agentName(event.recipientId)}`
        : agentName(event.actorId)
      return { message, speaker }
    }),
  ].sort((a, b) => Date.parse(a.message.createdAt) - Date.parse(b.message.createdAt)) : []
  const proof = latest?.text || item.latestUpdate || (item.status === 'todo' ? `等待 ${owner} 开始处理。` : `当前任务状态为${TASK_STATUS_LABEL[item.status]}。`)

  return (
    <div className="hhp-task">
      <PortraitAssistantHeader title={owner}
        avatar={<span className="hhp-task-avatar"><Avatar size="lg" agent={person ?? { id: item.ownerAgentId, name: owner }} /></span>}
        summary={captureState ? <p className="hhp-assistant-status">{captureState}</p> : pending.length ? (
          <button type="button" className="hhp-brief" onClick={() => {
            const approvals = approvalsRef.current
            approvals?.scrollIntoView({ block: 'start' })
            approvals?.focus({ preventScroll: true })
          }}>{pending.length} 条待审批{blocked ? ' · 任务阻塞' : ''}</button>
        ) : <p className="hhp-brief">{project(item.projectId)?.name ?? '项目'} · {TASK_STATUS_LABEL[item.status]}</p>}
        conversationId={conversationId} expanded={expanded} disabled={Boolean(captureState)} onToggle={() => setExpanded((open) => !open)} />

      <section className="hhp-assistant-card" aria-label="任务最新回复">
        {voicePreview}
        <PortraitConversation id={conversationId} expanded={expanded} active={active} inert={Boolean(captureState)}
          history={history.map(({ message, speaker }) => ({
            id: message.id, content: <PortraitMessage message={message} hostName="Aha Host" speaker={speaker} />,
          }))}>
          <PortraitReply reply={reply} fallback={proof} />
        </PortraitConversation>
      </section>

      <section className="hhp-task-approvals" aria-label="待审批任务" ref={approvalsRef} tabIndex={-1} inert={Boolean(captureState)}>
        <div className="hhp-section-heading">
          <h2>待审批任务</h2>
          <span className="hhp-muted">{pending.length} 项待审批</span>
        </div>
        {pending.map((approval) => <PortraitApproval key={approval.id} approval={approval} onShowApproval={onShowApproval} inTask />)}
        {canReview ? (
          <article className="hhp-card hhp-task-delivery">
            <h3>交付待验收</h3>
            <p>交付说明和验证记录已就绪。</p>
            <div className="hhp-task-delivery-actions">
              <button className="hhp-button" type="button" onClick={() => dispatch({ type: 'accept-delivery', taskId: item.id, allow: false })}>退回</button>
              <button className="hhp-button is-primary" type="button" onClick={() => dispatch({ type: 'accept-delivery', taskId: item.id, allow: true })}>通过验收</button>
            </div>
          </article>
        ) : !pending.length && <p className="hhp-muted">暂无待审批事项。</p>}
      </section>

      <HandheldTaskRelated task={item} pullRequests={pullRequests} onOpenPr={setSelectedPr}
        onDiscuss={() => onDiscuss(item)} inert={Boolean(captureState)} />

      {selectedPr && <PortraitDialog title={`PR #${selectedPr.number} · ${item.name}`} onClose={() => setSelectedPr(null)}>
        <TaskDiff key={`${selectedPr.repositoryId}#${selectedPr.number}`} pr={selectedPr} />
        <div className="hhp-dialog-actions">
          <button type="button" className="hhp-button" onClick={() => setSelectedPr(null)}>关闭</button>
        </div>
      </PortraitDialog>}
    </div>
  )
}
