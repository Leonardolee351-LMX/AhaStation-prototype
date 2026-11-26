import { IconChevronRight, IconPlus } from '../icons'
import { ATTENTION_LABEL, attentionItems, countByStatus, formatWait, uniqueOwners } from '../lib'
import { useWorkspace } from '../store'
import type { Project, TaskStatus } from '../types'
import { TASK_STATUS_LABEL, TASK_STATUS_ORDER } from '../types'
import { SurfaceLogo, ViewTitle } from '../components/SurfaceLogo'
import { AvatarStack, Badge, Button } from '../ui'

export function ProjectRoom() {
  const { state, dispatch, agent, openBoard, openTask, pendingOf } = useWorkspace()
  const visible = state.projects
  const totalTasks = visible.reduce(
    (sum, project) => sum + state.tasks.filter((task) => task.projectId === project.id).length,
    0,
  )
  const layoutClass = visible.length <= 1 ? 'is-one' : visible.length === 2 ? 'is-two' : 'is-many'

  return (
    <section className="aha-page aha-roomview">
      <header className="aha-view-head">
        <ViewTitle kind="room" title="项目室">
          <p className="aha-lead">{visible.length} 个项目 · {totalTasks} 项任务</p>
        </ViewTitle>
        <div className="aha-view-actions">
          <Button variant="primary" onClick={() => dispatch({ type: 'set-dialog', dialog: { type: 'new-project' } })}>
            <IconPlus size={16} />
            新建项目
          </Button>
        </div>
      </header>
      {visible.length === 0 ? <p className="aha-empty">还没有项目，可以新建一个项目。</p> : null}
      <div className={`aha-room-grid ${layoutClass}`}>
        {visible.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            compact={visible.length >= 3}
            onOpen={() => openBoard(project.id)}
            onTask={openTask}
            onColumn={(column) => openBoard(project.id, column)}
            agents={uniqueOwners(state.tasks, project.id)
              .map((id) => agent(id))
              .filter((item): item is NonNullable<typeof item> => Boolean(item))}
            pendingCount={pendingOf(project.id).length}
            busy={state.tasks.some((task) => task.projectId === project.id && task.status === 'doing')}
            reviewCount={state.tasks.filter((task) => task.projectId === project.id && task.status === 'review').length}
          />
        ))}
      </div>
    </section>
  )
}

function projectPace(pendingCount: number, reviewCount: number, busy: boolean) {
  if (pendingCount) return { label: `${pendingCount} 项待审批`, tone: 'pending' as const }
  if (reviewCount) return { label: `${reviewCount} 项待验收`, tone: 'review' as const }
  if (busy) return { label: '进行中', tone: 'busy' as const }
  return { label: '暂无待办', tone: 'idle' as const }
}

function ProjectCard({
  project,
  compact,
  onOpen,
  onTask,
  onColumn,
  agents,
  pendingCount,
  busy,
  reviewCount,
}: {
  project: Project
  compact: boolean
  onOpen: () => void
  onTask: (id: string) => void
  onColumn: (column: TaskStatus) => void
  agents: NonNullable<ReturnType<ReturnType<typeof useWorkspace>['agent']>>[]
  pendingCount: number
  busy: boolean
  reviewCount: number
}) {
  const pace = projectPace(pendingCount, reviewCount, busy)
  const { state, agentName, pendingOf } = useWorkspace()
  const pendingTaskIds = new Set(pendingOf(project.id).map((item) => item.taskId))
  const counts = countByStatus(state.tasks, project.id)
  const taskCount = Object.values(counts).reduce((a, b) => a + b, 0)
  const limit = compact ? 1 : 2
  const attention = attentionItems(project.id, state.tasks, state.approvals, limit)
  const items = attention.filter((item) => item.kind === attention[0]?.kind)

  return (
    <article className="aha-project-card">
      <button type="button" className="aha-project-entry" onClick={onOpen} aria-label={`进入${project.name}任务面板`}>
        <div className="aha-project-entry-head">
          <div className="aha-project-entry-title">
            <SurfaceLogo kind="project" size={32} />
            <div className="aha-project-entry-copy">
              <h2>{project.name}</h2>
              <p className="aha-muted" title={project.path}>{project.path}</p>
            </div>
          </div>
          <span className="aha-desktop-project-arrow">进入项目 <IconChevronRight size={16} /></span>
        </div>
      </button>
      <div className="aha-project-meta">
        <span>{taskCount} 项任务</span>
        <div className="aha-desktop-project-agents">
          {agents.length ? <AvatarStack agents={agents} /> : null}
          <span>{agents.length} 个智能体</span>
        </div>
      </div>
      {compact ? (
        <ul className="aha-status-counts">
          {TASK_STATUS_ORDER.map((status) => (
            <li key={status}>
              <span>{TASK_STATUS_LABEL[status]}</span>
              <strong>{counts[status]}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <div className="aha-stacks">
          {TASK_STATUS_ORDER.map((status) => {
            const stack = state.tasks
              .filter((task) => task.projectId === project.id && task.status === status)
              .sort((a, b) => Number(pendingTaskIds.has(b.id)) - Number(pendingTaskIds.has(a.id)))
            return (
              <div key={status} className="aha-stack">
                <button type="button" className="aha-stack-head" onClick={() => onColumn(status)}>
                  {TASK_STATUS_LABEL[status]}
                  <span>{stack.length}</span>
                </button>
                {stack[0] ? (
                  <button type="button" className="aha-stack-card" onClick={() => onTask(stack[0].id)}>
                    <strong>{stack[0].name}</strong>
                    {pendingTaskIds.has(stack[0].id) ? <Badge tone="warning">待审批</Badge> : null}
                    <span className="aha-muted">{agentName(stack[0].ownerAgentId)}</span>
                  </button>
                ) : (
                  <p className="aha-stack-empty">暂无任务</p>
                )}
              </div>
            )
          })}
        </div>
      )}
      <div className="aha-attention-list">
        <h3 className={`aha-desktop-attention-label aha-project-pace is-${pace.tone}`}>{pace.label}</h3>
        {items.map((item) => (
          <article
            key={item.approval?.id ?? `${item.kind}-${item.task.id}`}
            className={`aha-attention${item.kind === 'approval' ? ' is-pending' : ''}`}
          >
            <button type="button" className="aha-attention-main" onClick={() => onTask(item.task.id)} aria-label={`查看任务：${item.task.name}`}>
              <div className="aha-attention-top">
                <Badge tone={item.kind === 'approval' ? 'warning' : item.kind === 'review' ? 'success' : 'soft'}>
                  {item.approval?.blocked ? '阻塞' : ATTENTION_LABEL[item.kind]}
                </Badge>
                {item.approval ? <span>{formatWait(item.approval.requestedAt)}</span> : null}
              </div>
              <h3>{item.task.name}</h3>
              <p>{item.approval?.title ?? item.task.latestUpdate}</p>
              <span className="aha-attention-foot">查看任务 <IconChevronRight size={14} /></span>
            </button>
          </article>
        ))}
      </div>
    </article>
  )
}
