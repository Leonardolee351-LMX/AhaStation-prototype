import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PuzzleCompanion } from '../components/PuzzleCompanion'
import { HOST_ID, YOU_ID } from '../data'
import { IconChevronDown, IconChevronRight, IconPlus } from '../icons'
import { nowIso, sameName, uid } from '../lib'
import { buildProject, useWorkspace } from '../store'
import { TASK_STATUS_LABEL, type Agent, type Approval, type Project, type ProjectSource, type Task, type TaskStatus } from '../types'
import {
  PortraitApproval,
  PortraitApprovalStack,
  PortraitComposer,
  PortraitDialog,
  PortraitMessage,
  taskProgress,
} from './PortraitUI'
import './handheld-projects.css'

const SOURCES = [
  { value: 'blank', label: '新建空项目' },
  { value: 'local', label: '打开工作设备上的文件夹' },
  { value: 'clone', label: '从 Git 或 GitHub 克隆' },
] as const

const TASK_FILTERS = ['all', 'todo', 'doing', 'review', 'done'] as const
const OVERVIEW_ORDER: Record<TaskStatus, number> = { doing: 1, todo: 2, done: 3, review: 4 }
type Workspace = ReturnType<typeof useWorkspace>

function workerIds(tasks: Task[]) {
  return [...new Set(tasks.filter((task) => task.status === 'doing').map((task) => task.ownerAgentId))]
    .filter((id) => id !== HOST_ID && id !== YOU_ID)
}

export function ensureHandheldDiscussion(workspace: Workspace, project: Project, task?: Task) {
  if (workspace.state.discussions.some((item) => item.projectId === project.id && item.taskId === task?.id)) return
  const tasks = workspace.state.tasks.filter((task) => task.projectId === project.id)
  const participants = new Set([YOU_ID, HOST_ID, ...(task ? [task.ownerAgentId] : workerIds(tasks))])
  workspace.dispatch({
    type: 'create-discussion',
    discussion: {
      id: uid('disc'),
      projectId: project.id,
      taskId: task?.id,
      title: task ? `${task.name}讨论` : `${project.name}讨论`,
      goal: task?.goal ?? '',
      startedAt: nowIso(),
      participantIds: [...participants],
      relatedTaskIds: task ? [task.id] : tasks.map((item) => item.id),
      invitedIds: [],
      mentionedIds: [],
    },
  })
}

function projectReport(workspace: Workspace, projectId: string) {
  const tasks = workspace.state.tasks.filter((task) => task.projectId === projectId)
  const request = workspace.pendingOf(projectId)[0]
  const task = tasks.find((item) => item.id === request?.taskId)
    ?? tasks.find((item) => item.status === 'doing')
    ?? tasks.find((item) => item.status === 'review')
    ?? tasks[0]
  if (!task) return '项目暂无任务'
  const status = request ? (request.options?.length ? '待决策' : '待审批') : TASK_STATUS_LABEL[task.status]
  return `${task.name} · ${taskProgress(task, workspace.state.events)}% · ${status}`
}

export function sendHandheldDiscussionText(workspace: Workspace, projectId: string, text: string, preserveDraft = false, taskId?: string) {
  const { state, dispatch, agent } = workspace
  const discussion = state.discussions.find((item) => item.projectId === projectId && item.taskId === taskId)
  const note = text.trim()
  if (!discussion || !note) return

  const mention = discussion.participantIds
    .filter((id) => id !== YOU_ID && id !== HOST_ID)
    .map(agent)
    .filter((person): person is Agent => Boolean(person))
    .sort((a, b) => b.name.length - a.name.length)
    .find((person) => note.includes(`@${person.name}`))
  const wantsTask = !mention && /(?:新建|创建|拆成|派发).{0,8}任务/u.test(note)
  const reply = (answer: string, authorId = HOST_ID) => dispatch({
    type: 'send-message', channelType: 'discussion', channelId: discussion.id, projectId,
    text: answer, authorId, role: authorId === HOST_ID ? 'host' : 'agent',
  })
  dispatch({ type: 'send-message', channelType: 'discussion', channelId: discussion.id, projectId, text: note, preserveDraft })

  if (wantsTask) {
    if (state.proposals.some((item) => item.discussionId === discussion.id && item.status === 'pending')) {
      reply('请先处理这条对话中已有的任务提议。')
      return
    }
    const assignee = discussion.participantIds.find((id) => id !== HOST_ID && id !== YOU_ID && agent(id))
      ?? state.agents.find((person) => person.projectId === projectId)?.id
      ?? state.agents.find((person) => person.id !== HOST_ID && person.id !== YOU_ID)?.id
      ?? HOST_ID
    const quotedTitle = note.match(/[「“]([^」”]+)[」”]/u)?.[1]
    const requestedTitle = note.replace(/^.*?(?:任务|待办)[：:\s]*/u, '').trim()
    const name = (quotedTitle || requestedTitle || discussion.title).slice(0, 60).replace(/[。！？!?]$/u, '')
    dispatch({
      type: 'add-proposal',
      proposal: {
        id: uid('prop'),
        discussionId: discussion.id,
        projectId,
        newTask: true,
        draftName: name,
        ownerAgentId: assignee,
        goal: note,
        acceptance: '交付结果符合讨论中约定的目标。',
        status: 'pending',
      },
      note: '我整理了一条任务提议，请确认负责人和目标后派发。',
    })
    return
  }

  if (mention) {
    const activeTask = state.tasks.find((item) => item.projectId === projectId && item.ownerAgentId === mention.id && item.status === 'doing')
    reply(activeTask?.latestUpdate || '我已收到讨论内容，可以补充执行范围和验收项。', mention.id)
  } else if (/进展|进度|审批|汇报|状态/u.test(note)) {
    reply(projectReport(workspace, projectId))
  } else reply('收到。我们可以先明确方案和验收要求。需要派发时，可以在这里让我创建任务提议。')
}

function ProjectTaskRow({
  task,
  pending,
  overview = false,
  onOpen,
}: {
  task: Task
  pending: boolean
  overview?: boolean
  onOpen: () => void
}) {
  const { state, agentName } = useWorkspace()
  const status = pending ? '待审批' : overview && task.status === 'todo' ? '待开始' : TASK_STATUS_LABEL[task.status]
  return (
    <button type="button" className={`hhp-project-task${overview ? ' is-overview' : ''}`} onClick={onOpen}>
      <span className="hhp-project-task-copy">
        <strong>{task.name}</strong>
        <small>{agentName(task.ownerAgentId)}</small>
      </span>
      <span className="hhp-project-task-meta">
        <span className={`hhp-project-status is-${pending ? 'pending' : task.status}`}>{status}</span>
        {overview ? <small>{taskProgress(task, state.events)}%</small> : null}
      </span>
      <IconChevronRight size={16} />
    </button>
  )
}

function NewProjectDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (id: string) => void }) {
  const { state, dispatch } = useWorkspace()
  const [source, setSource] = useState<ProjectSource>('blank')
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [error, setError] = useState<{ field: 'name' | 'location'; message: string } | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const locationRef = useRef<HTMLInputElement>(null)
  const locationLabel = source === 'local' ? '文件夹路径' : 'Git 仓库地址'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = name.trim()
    const target = location.trim()
    const problem = !title
      ? { field: 'name' as const, message: '请填写项目名称。' }
      : state.projects.some((project) => sameName(title, project.name))
        ? { field: 'name' as const, message: '已存在同名项目。' }
        : source !== 'blank' && !target
          ? { field: 'location' as const, message: `请填写${locationLabel}。` }
          : null
    if (problem) {
      setError(problem)
      const field = problem.field === 'name' ? nameRef : locationRef
      field.current?.focus()
      return
    }

    const project = {
      ...buildProject({
        source,
        name: title,
        path: source === 'local' ? target : '',
        repository: source === 'clone' ? target : '',
        location: '',
        entry: 'discussion',
      }),
      name: title,
    }
    dispatch({ type: 'create-project', project, entry: 'discussion', openDesktop: false })
    onCreate(project.id)
  }

  return (
    <PortraitDialog title="新建项目" onClose={onClose}>
      <form className="hhp-project-form" onSubmit={submit} noValidate>
        <p className="hhp-muted">模拟创建项目</p>
        <label className="hhp-project-field">
          <span>项目名称</span>
          <input
            ref={nameRef}
            value={name}
            maxLength={40}
            placeholder="输入项目名称"
            aria-required="true"
            aria-invalid={error?.field === 'name'}
            aria-describedby={error?.field === 'name' ? 'hhp-project-name-error' : undefined}
            onChange={(event) => {
              setName(event.target.value)
              if (error?.field === 'name') setError(null)
            }}
          />
          {error?.field === 'name' ? <small id="hhp-project-name-error" role="alert">{error.message}</small> : null}
        </label>
        <label className="hhp-project-field">
          <span>创建方式</span>
          <select value={source} onChange={(event) => {
            setSource(event.currentTarget.value as ProjectSource)
            setLocation('')
            if (error?.field === 'location') setError(null)
          }}>
            {SOURCES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {source !== 'blank' ? (
          <label className="hhp-project-field">
            <span>{locationLabel}</span>
            <input
              ref={locationRef}
              value={location}
              maxLength={250}
              placeholder={source === 'local' ? '~/Projects/AhaStation' : 'owner/repo、HTTPS 或 SSH'}
              aria-required="true"
              aria-invalid={error?.field === 'location'}
              aria-describedby={error?.field === 'location' ? 'hhp-project-location-error' : undefined}
              onChange={(event) => {
                setLocation(event.target.value)
                if (error?.field === 'location') setError(null)
              }}
            />
            {error?.field === 'location' ? <small id="hhp-project-location-error" role="alert">{error.message}</small> : null}
          </label>
        ) : null}
        <div className="hhp-project-form-actions">
          <button type="button" className="hhp-button is-quiet" onClick={onClose}>取消</button>
          <button type="submit" className="hhp-button is-primary">创建项目</button>
        </div>
      </form>
    </PortraitDialog>
  )
}

export function HandheldProjects({
  creating,
  onCloseCreate,
  onDiscussion,
  onTask,
}: {
  creating: boolean
  onCloseCreate: () => void
  onDiscussion: (projectId: string) => void
  onTask: (taskId: string) => void
}) {
  const workspace = useWorkspace()
  const { state, pendingOf, dispatch } = workspace
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [newest, setNewest] = useState<string | null>(null)
  const newProjectRow = useRef<HTMLButtonElement>(null)
  const projects = state.projects

  useEffect(() => {
    if (!newest) return
    const frame = window.requestAnimationFrame(() => {
      newProjectRow.current?.focus({ preventScroll: true })
      newProjectRow.current?.scrollIntoView({ block: 'nearest' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [newest])

  return (
    <div className="hhp-projects">
      {projects.length ? (
        <ul className="hhp-project-list">
          {projects.map((project) => {
            const pending = new Set(pendingOf(project.id).map((approval) => approval.taskId))
            const overview = state.tasks
              .filter((task) => task.projectId === project.id && task.ownerAgentId !== HOST_ID && task.ownerAgentId !== YOU_ID)
              .filter((task) => pending.has(task.id) || task.status !== 'review')
              .sort((a, b) => (pending.has(a.id) ? 0 : OVERVIEW_ORDER[a.status]) - (pending.has(b.id) ? 0 : OVERVIEW_ORDER[b.status]))
              .slice(0, 3)
            const expanded = !collapsed.includes(project.id)
            const overviewId = `hhp-overview-${project.id}`
            return (
              <li key={project.id} className="hhp-project-item">
                <div className="hhp-project-item-head">
                  <button
                    ref={project.id === newest ? newProjectRow : undefined}
                    type="button"
                    className="hhp-project-title-link"
                    onClick={() => {
                      ensureHandheldDiscussion(workspace, project)
                      onDiscussion(project.id)
                    }}
                  >
                    <span
                      className={`hhp-project-dot${pending.size ? ' is-pending' : ''}`}
                      role="img"
                      aria-label={pending.size ? '有待审批事项' : '暂无待审批事项'}
                    />
                    <strong>{project.name}</strong>
                    <IconChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    className="hhp-project-toggle"
                    aria-label={`${expanded ? '收起' : '展开'}${project.name}任务概览`}
                    aria-controls={overviewId}
                    aria-expanded={expanded}
                    onClick={() => setCollapsed((items) => expanded ? [...items, project.id] : items.filter((id) => id !== project.id))}
                  >
                    <IconChevronDown size={18} />
                  </button>
                </div>
                <div id={overviewId} className="hhp-project-overview" hidden={!expanded}>
                  {overview.length ? (
                    <ul>
                      {overview.map((task) => (
                        <li key={task.id}>
                          <ProjectTaskRow task={task} pending={pending.has(task.id)} overview onOpen={() => onTask(task.id)} />
                        </li>
                      ))}
                    </ul>
                  ) : <p className="hhp-project-overview-empty">暂无子智能体任务</p>}
                </div>
              </li>
            )
          })}
        </ul>
      ) : <p className="hhp-empty">暂无项目，可以先创建一个项目。</p>}
      {creating ? (
        <NewProjectDialog
          onClose={onCloseCreate}
          onCreate={(id) => {
            onCloseCreate()
            setNewest(id)
            dispatch({ type: 'toast', message: '项目已创建。' })
          }}
        />
      ) : null}
    </div>
  )
}

function DiscussionProposal({ id, onTask }: { id: string; onTask: (id: string) => void }) {
  const { state, dispatch, agentName } = useWorkspace()
  const proposal = state.proposals.find((item) => item.id === id)
  if (!proposal) return null

  return (
    <article className="hhp-card hhp-project-proposal">
      <p className={`hhp-project-status${proposal.status === 'pending' ? ' is-pending' : ''}`}>
        {proposal.status === 'pending' ? '待确认 · 新任务' : proposal.status === 'confirmed' ? '已派发' : '已取消'}
      </p>
      <h3>{proposal.draftName ?? proposal.goal}</h3>
      <p className="hhp-muted">负责人 · {agentName(proposal.ownerAgentId)}</p>
      {proposal.status === 'pending' ? (
        <div className="hhp-project-form-actions">
          <button
            className="hhp-button is-quiet"
            type="button"
            onClick={() => dispatch({ type: 'resolve-proposal', proposalId: id, decision: 'discarded' })}
          >取消</button>
          <button
            className="hhp-button is-primary"
            type="button"
            onClick={() => dispatch({ type: 'resolve-proposal', proposalId: id, decision: 'confirmed' })}
          >确认并派发</button>
        </div>
      ) : proposal.status === 'confirmed' && proposal.taskId ? (
        <div className="hhp-project-form-actions">
          <button className="hhp-button is-quiet" type="button" onClick={() => onTask(proposal.taskId!)}>查看任务</button>
        </div>
      ) : null}
    </article>
  )
}

function DiscussionApprovals({
  pending,
  onTask,
  onShowApproval,
}: {
  pending: Approval[]
  onTask: (id: string) => void
  onShowApproval: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  if (!pending.length) return null

  return (
    <section className="hhp-project-approval-stack" aria-label="项目待审批">
      <p className="hhp-message-meta"><strong>Aha Host</strong></p>
      <PortraitApprovalStack lead={pending[0]} remaining={pending.slice(1)} expanded={expanded} onExpand={() => setExpanded(!expanded)}
        onTask={onTask} onShowApproval={onShowApproval} />
    </section>
  )
}

export function HandheldDiscussion({
  projectId,
  taskId,
  onTask,
  onShowApproval,
  draft,
  onDraftChange,
}: {
  projectId: string
  taskId?: string
  onTask: (taskId: string) => void
  onShowApproval: (id: string) => void
  draft: string
  onDraftChange: (value: string) => void
}) {
  const workspace = useWorkspace()
  const { state, agent, dispatch, pendingOf } = workspace
  const [inviting, setInviting] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const discussion = state.discussions.find((item) => item.projectId === projectId && item.taskId === taskId)

  const logEnd = useRef<HTMLDivElement>(null)
  const messages = state.messages.filter((item) => item.channelType === 'discussion' && item.channelId === discussion?.id)
  const lastMessage = messages.at(-1)
  const lastUserId = messages.findLast((item) => item.role === 'you')?.id
  const priorActivity = useRef({ lastMessage, lastUserId })

  useEffect(() => {
    const prior = priorActivity.current
    priorActivity.current = { lastMessage, lastUserId }
    const userJustSent = lastUserId !== prior.lastUserId
    const replyJustArrived = lastMessage !== prior.lastMessage && prior.lastMessage?.role === 'you'
    if ((userJustSent || replyJustArrived) && !logEnd.current?.closest('[hidden]')) {
      logEnd.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [lastMessage, lastUserId])

  if (!discussion) return <p className="hhp-empty">暂无项目讨论。</p>

  const tasks = state.tasks.filter((task) => task.projectId === projectId && (!taskId || task.id === taskId))
  const pending = pendingOf(projectId).filter((request) => !taskId || request.taskId === taskId)
  const report = taskId ? tasks[0]?.name ?? '当前任务' : projectReport(workspace, projectId)
  const people = discussion.participantIds.filter((id) => id !== YOU_ID).map(agent).filter((person): person is Agent => Boolean(person))
  const inviteList = state.agents.filter((person) => person.id !== YOU_ID && person.id !== HOST_ID && !discussion.participantIds.includes(person.id))
  const resolved = state.approvals.filter((item) => item.status !== 'pending' && tasks.some((task) => task.id === item.taskId))
  const resolvedEntries = resolved.map((approval) => {
    const receipt = state.events.findLast((event) => event.type === 'approval' && event.approvalId === approval.id)
    return {
      type: 'approval' as const, id: approval.id, approval, at: receipt?.occurredAt ?? approval.requestedAt,
      receipt: receipt ? `${tasks.find((item) => item.id === approval.taskId)?.name}：${receipt.text}` : undefined,
    }
  })
  const thread = [
    ...messages.filter((message) => message.role !== 'host' || !resolvedEntries.some((item) => item.receipt === message.text))
      .map((message) => ({ type: 'message' as const, id: message.id, at: message.createdAt, message })),
    ...resolvedEntries,
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))

  function jumpToApproval() {
    const card = bodyRef.current?.querySelector<HTMLElement>('[data-pending-approval]')
    const scroll = bodyRef.current?.closest('.hhp-scroll')
    if (!card || !scroll) return
    const headerHeight = bodyRef.current?.previousElementSibling?.getBoundingClientRect().height ?? 0
    scroll.scrollBy({ top: card.getBoundingClientRect().top - scroll.getBoundingClientRect().top - headerHeight })
    card.querySelector<HTMLElement>('.hhp-approval-task')?.focus({ preventScroll: true })
  }

  return (
    <div className="hhp-project-discussion">
      <div className="hhp-project-assistant">
        <PuzzleCompanion mood={pending.length ? 'waiting' : 'present'} size={48} />
        <div>
          <h2>Aha 助理</h2>
          {pending.length ? <button type="button" className="hhp-project-priority" onClick={jumpToApproval}>{report}</button>
            : <p>{report}</p>}
        </div>
      </div>
      <div className="hhp-project-discussion-body" ref={bodyRef}>
        <div className="hhp-project-people">
          <ul aria-label="讨论参与者">
            {people.map((person) => <li key={person.id}>{person.id === HOST_ID ? 'Aha Host' : person.name}</li>)}
          </ul>
          <button type="button" className="hhp-button is-quiet" onClick={() => setInviting(true)}>邀请智能体</button>
        </div>
        <DiscussionApprovals pending={pending} onTask={onTask} onShowApproval={onShowApproval} />
        <section className="hhp-project-log" aria-label="项目讨论记录">
          {thread.length ? thread.map((entry) => entry.type === 'message' ? (
            <div className="hhp-project-log-item" key={entry.id}>
              <PortraitMessage message={entry.message} hostName="Aha Host" />
              {entry.message.proposalId ? <DiscussionProposal id={entry.message.proposalId} onTask={onTask} /> : null}
            </div>
          ) : (
            <article className="hhp-project-log-item" key={entry.id}>
              <p className="hhp-message-meta"><strong>Aha Host</strong></p>
              <PortraitApproval approval={entry.approval} onTask={onTask} onShowApproval={onShowApproval} />
            </article>
          )) : <p className="hhp-empty">我们来讨论{workspace.project(projectId)?.name ?? '这个项目'}。你想先确认哪个问题？</p>}
          <div className="hhp-project-log-end" ref={logEnd} />
        </section>
      </div>
      <div className="hhp-project-composer">
          <PortraitComposer
            value={draft}
            onChange={onDraftChange}
            onSend={(value) => {
              sendHandheldDiscussionText(workspace, projectId, value, false, taskId)
            }}
            label={taskId ? '发消息给 任务讨论' : '发消息给 项目讨论'}
          />
      </div>
      {inviting ? (
        <PortraitDialog title="邀请智能体" onClose={() => setInviting(false)}>
          {inviteList.length ? (
            <ul className="hhp-project-invite">
              {inviteList.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({ type: 'invite-agent', discussionId: discussion.id, agentId: person.id })
                      setInviting(false)
                    }}
                  >
                    <span><strong>{person.name}</strong><small>{person.role ?? person.description}</small></span>
                    <IconPlus size={18} />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="hhp-empty">所有智能体均已参加。</p>}
          <div className="hhp-dialog-actions"><button type="button" className="hhp-button" onClick={() => setInviting(false)}>关闭</button></div>
        </PortraitDialog>
      ) : null}
    </div>
  )
}

export function HandheldBoard({ projectId, onTask }: { projectId: string; onTask: (taskId: string) => void }) {
  const { state, project, pendingOf } = useWorkspace()
  const [filter, setFilter] = useState<(typeof TASK_FILTERS)[number]>('all')
  const context = project(projectId)
  const tasks = state.tasks.filter((task) => task.projectId === projectId)
  const pending = new Set(pendingOf(projectId).map((approval) => approval.taskId))
  const shown = tasks.filter((task) => filter === 'all' || task.status === filter)

  return (
    <div className="hhp-project-board">
      <div className="hhp-project-board-intro">
        <h2>{context?.name ?? '项目'}</h2>
        <p className="hhp-muted">{tasks.length} 项任务</p>
        {context?.source !== 'blank' && context?.path ? <p className="hhp-muted hhp-project-location">
          {context.source === 'clone' ? `Git 仓库地址 · ${context.repository ?? context.path}` : `文件夹路径 · ${context.path}`}
        </p> : null}
      </div>
      <div className="hhp-project-filters" role="group" aria-label="按任务状态筛选">
        {TASK_FILTERS.map((status) => (
          <button key={status} type="button" aria-pressed={filter === status} onClick={() => setFilter(status)}>
            {status === 'all' ? '全部' : TASK_STATUS_LABEL[status]}
          </button>
        ))}
      </div>
      {shown.length ? (
        <ul className="hhp-project-board-list">
          {shown.map((task) => (
            <li key={task.id}><ProjectTaskRow task={task} pending={pending.has(task.id)} onOpen={() => onTask(task.id)} /></li>
          ))}
        </ul>
      ) : <p className="hhp-empty">{filter === 'all' ? '项目暂无任务。' : '此状态暂无任务。'}</p>}
    </div>
  )
}
