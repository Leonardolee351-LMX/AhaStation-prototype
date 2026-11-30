import { IconChevronRight, IconKanban, IconPlus } from '../icons'
import { findProjectDiscussion, projectTasks } from '../lib'
import { useWorkspace } from '../store'
import { TASK_STATUS_LABEL, type Task, type TaskStatus } from '../types'
import { Button } from '../ui'
import { SurfaceLogo } from './SurfaceLogo'

const TASK_PREVIEW_LIMIT = 3
const TASK_STATUS_PRIORITY: Record<TaskStatus, number> = { review: 0, doing: 1, todo: 2, done: 3 }

export function LeftRail() {
  const { state, activeTab, dispatch, openRoom, openBoard, openTask, openOrStartProjectDiscussion, pendingOf } = useWorkspace()

  return (
    <aside className="aha-left aha-project-sidebar" aria-label="项目室">
      <header className="aha-project-sidebar-head">
        <Button className="aha-project-sidebar-room" variant={activeTab?.kind === 'room' ? 'secondary' : 'ghost'}
          aria-current={activeTab?.kind === 'room' ? 'page' : undefined} onClick={openRoom}>
          <SurfaceLogo kind="room" size={18} /> 项目室
        </Button>
        <Button variant="ghost" icon aria-label="新建项目" title="新建项目"
          onClick={() => dispatch({ type: 'set-dialog', dialog: { type: 'new-project' } })}>
          <IconPlus size={17} />
        </Button>
      </header>

      <nav className="aha-project-sidebar-nav" aria-label="项目与任务">
        <ul className="aha-sidebar-projects">
          {state.projects.map((project) => {
            const tasks = projectTasks(state.tasks, project.id)
            const pendingTaskIds = [...new Set(pendingOf(project.id).map((approval) => approval.taskId))]
            const pendingRank = new Map(pendingTaskIds.map((id, index) => [id, index]))
            const rank = (task: Task) => pendingRank.get(task.id) ?? pendingRank.size + TASK_STATUS_PRIORITY[task.status]
            const preview = tasks.sort((a, b) => rank(a) - rank(b)).slice(0, TASK_PREVIEW_LIMIT)
            const existingDiscussion = findProjectDiscussion(state.discussions, project.id)
            const discussionSelected = activeTab?.kind === 'discussion' && activeTab.entityId === existingDiscussion?.id
            const projectSelected = activeTab?.projectId === project.id
            const boardLabel = `打开${project.name}任务面板`
            return (
              <li key={project.id}>
                <div className={`aha-sidebar-project${projectSelected ? ' is-current' : ''}`}>
                  <button type="button" className="aha-sidebar-project-link"
                    aria-label={`${project.name} · 项目讨论`}
                    aria-current={discussionSelected ? 'page' : undefined}
                    onClick={() => openOrStartProjectDiscussion(project.id)} title={`${project.name} · 项目讨论`}>
                    <SurfaceLogo kind="project" size={18} />
                    <span>{project.name}</span>
                  </button>
                  <button type="button" className="aha-sidebar-project-board" aria-label={boardLabel} title={boardLabel}
                    aria-current={activeTab?.kind === 'board' && projectSelected ? 'page' : undefined}
                    onClick={() => openBoard(project.id)}>
                    <IconKanban size={16} />
                  </button>
                </div>

                {preview.length > 0 && (
                  <ul className="aha-sidebar-items">
                    {preview.map((item) => <li key={item.id}>
                      <button type="button" title={`${item.name} · ${TASK_STATUS_LABEL[item.status]}`}
                        aria-current={activeTab?.kind === 'task' && activeTab.entityId === item.id ? 'page' : undefined}
                        onClick={() => openTask(item.id)}>
                        <span className={`aha-sidebar-task-status is-${item.status}`} aria-hidden="true" />
                        <span>{item.name}</span>
                      </button>
                    </li>)}
                    {tasks.length > TASK_PREVIEW_LIMIT && <li>
                      <button type="button" className="aha-sidebar-more"
                        aria-label={`查看更多${project.name}任务`} onClick={() => openBoard(project.id)}>
                        查看更多 <IconChevronRight size={12} />
                      </button>
                    </li>}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
        {!state.projects.length && <p className="aha-muted aha-sidebar-empty">暂无项目</p>}
      </nav>
    </aside>
  )
}
