import { useEffect, useRef } from 'react'
import { Composer } from '../components/Composer'
import { ViewTitle } from '../components/SurfaceLogo'
import { HOST_ID, YOU_ID } from '../data'
import { IconMic, IconPlus } from '../icons'
import { formatTime } from '../lib'
import { useWorkspace } from '../store'
import type { Proposal } from '../types'
import { Avatar, Badge, Button } from '../ui'

export function DiscussionView({ discussionId }: { discussionId: string }) {
  const { state, dispatch, agent, project, openSettings, proposeDiscussionTask } = useWorkspace()
  const discussion = state.discussions.find((item) => item.id === discussionId)
  const messages = state.messages.filter((message) => message.channelType === 'discussion' && message.channelId === discussionId)
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [messages.length, discussionId])
  if (!discussion) return <div className="aha-empty">找不到这场讨论。</div>

  const proj = project(discussion.projectId)
  const people = discussion.participantIds.filter((id) => id !== HOST_ID && id !== YOU_ID)
    .map(agent).filter((item) => item !== undefined)
  const pending = state.proposals.some((item) => item.discussionId === discussionId && item.status === 'pending')
  const hasTasks = state.tasks.some((task) => task.projectId === discussion.projectId)

  return (
    <section className="aha-page aha-session" aria-label="项目讨论">
      <header className="aha-session-head">
        <ViewTitle kind="project" kicker={`${proj?.name ?? '项目'} · 项目讨论`} title={discussion.title}>
          <section className="aha-discussion-participants" aria-label="参与讨论的智能体助理">
            <strong>参与助理</strong>
            <Button size="sm" variant="ghost" aria-label="邀请智能体助理" onClick={() => openSettings('agents', discussion.id)}>
              <IconPlus size={14} /> 邀请
            </Button>
            {people.length ? people.map((person) => (
              <Button key={person.id} size="sm" aria-label={`点名${person.name}发言`}
                onClick={() => dispatch({ type: 'mention', discussionId, agentId: person.id })}>
                <IconMic size={14} /> {person.name}
              </Button>
            )) : <p className="aha-muted">当前由 Aha 主持，可邀请助理加入。</p>}
          </section>
        </ViewTitle>
      </header>
      <div className="aha-session-log" ref={log} aria-label="讨论对话">
        {messages.map((message) => {
          const person = agent(message.authorId)
          const proposal = message.proposalId ? state.proposals.find((item) => item.id === message.proposalId) : undefined
          if (proposal) return <ProposalCard key={message.id} proposal={proposal} />
          return (
            <article key={message.id} className={`aha-msg${message.role === 'you' ? ' aha-msg--you' : ''}`}>
              {person && <Avatar agent={person} size="sm" />}
              <div>
                <p className="aha-msg-who">
                  {person?.name ?? (message.role === 'you' ? '你' : '系统')}
                  <time className="aha-msg-time">{formatTime(message.createdAt)}</time>
                </p>
                <p className="aha-msg-body">{message.text}</p>
              </div>
            </article>
          )
        })}
        {!pending && (hasTasks
          ? <Button size="sm" onClick={() => proposeDiscussionTask(discussionId)}>请 Aha 整理修改提议</Button>
          : <p className="aha-muted">可告诉 Aha 需要创建的第一项任务。</p>)}
      </div>
      <Composer channelType="discussion" channelId={discussion.id} projectId={discussion.projectId} placeholder="在本次讨论中与 Aha 交流…" />
    </section>
  )
}

function ProposalCard({ proposal }: { proposal: Proposal }) {
  const { dispatch, task } = useWorkspace()
  const status = proposal.status === 'pending' ? '待确认' : proposal.status === 'confirmed' ? '已确认并派发' : '已拒绝'
  return (
    <article className="aha-decision" aria-label="任务提议">
      <div className="aha-decision-top">
        <Badge tone={proposal.status === 'pending' ? 'warning' : proposal.status === 'confirmed' ? 'success' : 'neutral'}>{status}</Badge>
        <span>{proposal.newTask ? '新建任务提议' : '修改任务提议'}</span>
      </div>
      <h3>{proposal.draftName ?? task(proposal.taskId)?.name ?? proposal.goal}</h3>
      {proposal.status === 'pending' && <div className="aha-decision-actions">
        <Button size="sm" onClick={() => dispatch({ type: 'set-dialog', dialog: { type: 'proposal', proposalId: proposal.id } })}>查看</Button>
        <Button size="sm" onClick={() => dispatch({ type: 'resolve-proposal', proposalId: proposal.id, decision: 'discarded' })}>拒绝</Button>
        <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'resolve-proposal', proposalId: proposal.id, decision: 'confirmed' })}>允许</Button>
      </div>}
    </article>
  )
}
