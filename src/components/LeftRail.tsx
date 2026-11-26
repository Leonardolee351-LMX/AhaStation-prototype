import { useState } from 'react'
import { IconChevronRight, IconPlus } from '../icons'
import { findProjectDiscussion } from '../lib'
import { useWorkspace } from '../store'
import { TASK_STATUS_LABEL } from '../types'
import { Button } from '../ui'
import { SurfaceLogo } from './SurfaceLogo'

export function LeftRail() {
  const { state, activeTab, dispatch, openRoom, openBoard, openTask, openOrStartProjectDiscussion } = useWorkspace()
  const [collapsed, setCollapsed] = useState<string[]>([])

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
            const expanded = !collapsed.includes(project.id)
            const items = state.tasks.filter((item) => item.projectId === project.id)
            const existingDiscussion = findProjectDiscussion(state.discussions, project.id)
            const projectSelected = activeTab?.projectId === project.id
            const openListId = `project-nav-${project.id}`
            return (
              <li key={project.id}>
                <div className={`aha-sidebar-project${projectSelected ? ' is-current' : ''}`}>
                  <button type="button" className="aha-sidebar-project-link"
                    aria-current={activeTab?.kind === 'board' && projectSelected ? 'page' : undefined}
                    onClick={() => openBoard(project.id)} title={project.name}>
                    <SurfaceLogo kind="project" size={18} />
                    <span>{project.name}</span>
                  </button>
                  <button type="button" className="aha-sidebar-project-toggle"
                    aria-label={`${expanded ? '收起' : '展开'}${project.name}的任务`}
                    aria-expanded={expanded} aria-controls={openListId} onClick={() => {
                      setCollapsed((current) => expanded ? [...current, project.id] : current.filter((id) => id !== project.id))
                    }}>
                    <IconChevronRight size={14} />
                  </button>
                </div>

                <ul className="aha-sidebar-items" id={openListId} hidden={!expanded}>
                  {items.map((item) => <li key={item.id}>
                    <button type="button" title={`${item.name} · ${TASK_STATUS_LABEL[item.status]}`}
                      aria-current={activeTab?.kind === 'task' && activeTab.entityId === item.id ? 'page' : undefined}
                      onClick={() => openTask(item.id)}>
                      <span className={`aha-sidebar-task-status is-${item.status}`} aria-hidden="true" />
                      <span>{item.name}</span>
                    </button>
                  </li>)}
                  <li>
                    <button type="button" className="aha-sidebar-discussion"
                      aria-label={`${existingDiscussion ? '打开' : '新建'}${project.name}讨论`}
                      aria-current={activeTab?.kind === 'discussion' && activeTab.entityId === existingDiscussion?.id ? 'page' : undefined}
                      onClick={() => openOrStartProjectDiscussion(project.id)}>
                      <IconChevronRight size={12} /> 项目讨论
                    </button>
                  </li>
                </ul>
              </li>
            )
          })}
        </ul>
        {!state.projects.length && <p className="aha-muted aha-sidebar-empty">暂无项目</p>}
      </nav>
    </aside>
  )
}
