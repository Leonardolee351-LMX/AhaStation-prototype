import { useEffect, useRef, useState } from 'react'
import { IconChevronLeft, IconChevronRight } from '../icons'
import { useWorkspace } from '../store'
import type { Task, TaskStatus } from '../types'
import { TASK_STATUS_LABEL, TASK_STATUS_ORDER } from '../types'
import { ViewTitle } from '../components/SurfaceLogo'
import { Badge, Button } from '../ui'

export function TaskBoard({ projectId }: { projectId: string }) {
  const { state, project, agent, openTask, pendingOf } = useWorkspace()
  const item = project(projectId)
  const tasks = state.tasks.filter((task) => task.projectId === projectId)
  const scroller = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: true })
  const pendingTaskIds = new Set(pendingOf(projectId).map((approval) => approval.taskId))

  useEffect(() => {
    const root = scroller.current
    if (!root) return
    function measure() {
      if (!root) return
      const start = root.scrollLeft <= 1
      const end = root.scrollWidth - root.clientWidth - root.scrollLeft <= 1
      setEdges((current) => current.start === start && current.end === end ? current : { start, end })
    }
    const resize = new ResizeObserver(measure)
    resize.observe(root)
    root.querySelectorAll('[data-col]').forEach((col) => resize.observe(col))
    root.addEventListener('scroll', measure, { passive: true })
    measure()
    return () => {
      resize.disconnect()
      root.removeEventListener('scroll', measure)
    }
  }, [projectId])

  useEffect(() => {
    const focus = state.boardFocus
    if (!focus || focus.projectId !== projectId) return
    const col = scroller.current?.querySelector<HTMLElement>(`[data-col="${focus.column}"]`)
    col?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: 'smooth' })
  }, [projectId, state.boardFocus])

  function scroll(dir: -1 | 1) {
    const root = scroller.current
    if (!root) return
    const [first, second] = root.querySelectorAll('[data-col]')
    if (!first || !second) return
    const width = second.getBoundingClientRect().left - first.getBoundingClientRect().left
    root.scrollBy({ left: dir * width, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  return (
    <section className="aha-page aha-boardview">
      <header className="aha-view-head">
        <ViewTitle kind="project" title="任务面板">
          <p className="aha-lead">{item?.name ?? '项目'} · {tasks.length} 项任务</p>
        </ViewTitle>
        {!edges.start || !edges.end ? (
          <div className="aha-board-nav" role="group" aria-label="横向浏览任务列">
            <Button size="sm" icon aria-label="向左浏览任务列" onClick={() => scroll(-1)} disabled={edges.start}>
              <IconChevronLeft />
            </Button>
            <Button size="sm" icon aria-label="向右浏览任务列" onClick={() => scroll(1)} disabled={edges.end}>
              <IconChevronRight />
            </Button>
          </div>
        ) : null}
      </header>
      <div className="aha-board-scroll" ref={scroller}>
        {TASK_STATUS_ORDER.map((status) => {
          const list = tasks.filter((task) => task.status === status)
          return (
            <section key={status} className="aha-board-col" data-col={status}>
              <header>
                <h2>{TASK_STATUS_LABEL[status]}</h2>
                <span>{list.length}</span>
              </header>
              <ul>
                {list.length === 0 ? <li className="aha-empty-col">暂无任务</li> : null}
                {list.map((task) => (
                  <li key={task.id}>
                    <TaskCard task={task} projectName={item?.name} ownerName={agent(task.ownerAgentId)?.name}
                      pending={pendingTaskIds.has(task.id)} onOpen={() => openTask(task.id)} />
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </section>
  )
}

function TaskCard({
  task,
  projectName,
  ownerName,
  pending,
  onOpen,
}: {
  task: Task
  projectName?: string
  ownerName?: string
  pending: boolean
  onOpen: () => void
}) {
  return (
    <button type="button" className={`aha-taskcard${pending ? ' is-pending' : ''}`} onClick={onOpen}>
      <div className="aha-desktop-taskcard-head">
        {projectName ? <span className="aha-taskcard-project">{projectName}</span> : null}
        {pending ? <Badge tone="warning">待审批</Badge> : null}
      </div>
      <h3>{task.name}</h3>
      <p className="aha-muted">{task.repositoryId ?? '非代码任务'}</p>
      <div className="aha-taskcard-foot">
        {task.pullRequests?.map((number) => (
          <Badge key={number}>PR #{number}</Badge>
        ))}
        {ownerName ? <span>{ownerName}</span> : null}
      </div>
    </button>
  )
}

export function statusOf(_status: TaskStatus) {
  return _status
}
