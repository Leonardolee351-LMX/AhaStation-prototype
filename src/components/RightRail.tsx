import { useState } from 'react'
import { HOST_ID, INITIAL_USAGE, REPO_TREES } from '../data'
import { IconChevronDown, IconChevronRight, IconFile, IconFolder } from '../icons'
import { useWorkspace } from '../store'
import { TASK_STATUS_LABEL, type Device, type Project, type ProjectPane, type PullRequest, type RemoteHost, type RepoNode, type Task } from '../types'
import { displayedPercent, PROVIDER_LABEL, tightestSection } from '../usage'
import { Avatar, Badge, Button, Meter } from '../ui'

export function RightRail() {
  const { state, scope, project, task } = useWorkspace()
  if (!state.relatedOpen) return null
  const inProject = (scope.type === 'project' || scope.type === 'task') && Boolean(scope.projectId)
  const scopedTask = scope.type === 'task' ? task(scope.taskId) : undefined
  const projectName = inProject ? project(scope.projectId)?.name : undefined
  return (
    <aside id="desktop-related" className="aha-right" aria-label="关联信息">
      <header className="aha-desktop-related-head">
        <div>
          <h2>关联信息</h2>
          {scopedTask || projectName ? <p>{scopedTask?.name ?? projectName}</p> : null}
        </div>
      </header>
      <div className={`aha-right-stack${inProject ? ' is-repo' : ''}`}>
        {scopedTask ? <TaskRelated key={scopedTask.id} task={scopedTask} /> : inProject && scope.projectId
          ? <RepoExplorer key={scope.projectId} projectId={scope.projectId} />
          : <OverviewPane />}
      </div>
    </aside>
  )
}

function hostStatusLabel(value: RemoteHost['connectionState']) {
  if (value === 'simulated') return '已连接 · 模拟'
  return value === 'online' ? '已连接' : '离线'
}

function Metric({ label, value }: { label: string; value?: number }) {
  return value === undefined
    ? <div className="aha-meter-row"><span>{label}</span><span aria-label="数据不可用">—</span></div>
    : <Meter label={label} value={value / 100} />
}

function DeviceMetrics({ device }: { device?: Device }) {
  return (
    <div className="aha-host-meters">
      <Metric label="CPU" value={device?.cpuPercent} />
      <Metric label="内存" value={device?.memoryPercent} />
      <Metric label="磁盘" value={device?.diskPercent} />
    </div>
  )
}

function OverviewPane() {
  const { state, pendingOf } = useWorkspace()
  const pendingIds = new Set(pendingOf().map((item) => item.taskId))
  const reviewCount = state.tasks.filter((task) => task.status === 'review' && !pendingIds.has(task.id)).length
  const workingCount = state.tasks.filter((task) => task.status === 'doing' && !pendingIds.has(task.id)).length

  return (
    <>
      <section className="aha-desktop-related-card">
        <h3>远程主机</h3>
        {state.hosts.length ? (
          <ul className="aha-host-list">
            {state.hosts.map((host) => {
              const offline = host.connectionState === 'offline'
              const device = offline ? undefined : state.devices.find((item) => item.id === host.id)
              return (
                <li key={host.id}>
                  <div className="aha-desktop-host-line">
                    <strong>{host.name}</strong>
                    <Badge tone={offline ? 'neutral' : 'success'}>{hostStatusLabel(host.connectionState)}</Badge>
                  </div>
                  <DeviceMetrics device={device} />
                </li>
              )
            })}
          </ul>
        ) : <p className="aha-muted">暂无远程主机。</p>}
      </section>
      <section className="aha-desktop-related-card">
        <h3>任务概况</h3>
        <ul className="aha-stat-list">
          <li><span>待审批</span><strong>{pendingIds.size}</strong></li>
          <li><span>待验收</span><strong>{reviewCount}</strong></li>
          <li><span>工作中</span><strong>{workingCount}</strong></li>
        </ul>
      </section>
      <section className="aha-desktop-related-card">
        <h3>模型额度 <span>工作区共享 · 剩余</span></h3>
        <div className="aha-host-meters">
          {INITIAL_USAGE.map((provider) => {
            const usage = tightestSection(provider)
            const value = usage ? displayedPercent(usage.window.usedPercent, 'remaining') : undefined
            return <Metric key={provider.provider} label={PROVIDER_LABEL[provider.provider]} value={value} />
          })}
        </div>
      </section>
    </>
  )
}

function ProjectOverview({ item, prs }: { item: Project; prs: PullRequest[] }) {
  const { state, agent, pendingOf, openTask } = useWorkspace()
  const owners = new Map<string, Task[]>()
  for (const task of state.tasks) {
    if (task.projectId !== item.id || task.status !== 'doing' || task.ownerAgentId === HOST_ID) continue
    owners.set(task.ownerAgentId, [...(owners.get(task.ownerAgentId) ?? []), task])
  }
  const pending = pendingOf(item.id)

  return (
    <div className="aha-desktop-related-sections">
      <section className="aha-desktop-related-card">
        <h3>子 Agent 工作概况 <span>{owners.size} 个</span></h3>
        {owners.size ? (
          <ul className="aha-desktop-related-owners">
            {[...owners].map(([id, tasks]) => {
              const person = agent(id)
              const device = state.devices.find((host) => host.id === person?.deviceId)
              return (
                <li key={id}>
                  <div className="aha-desktop-related-agent">
                    {person ? <Avatar agent={person} size="sm" /> : null}
                    <div>
                      <strong>{person?.name ?? '任务负责人'}</strong>
                      {device || person?.aiModel ? (
                        <p className="aha-muted">{[device?.name, person?.aiModel].filter(Boolean).join(' · ')}</p>
                      ) : null}
                    </div>
                  </div>
                  <ul className="aha-desktop-related-links">
                    {tasks.map((task) => {
                      const approvals = pending.filter((approval) => approval.taskId === task.id)
                      const stateLabel = approvals.some((approval) => approval.blocked) ? '审批阻塞' : approvals.length ? '待确认' : '执行中'
                      return (
                        <li key={task.id}>
                          <button type="button" onClick={() => openTask(task.id)}>
                            <span>{task.name}</span>
                            <Badge tone={approvals.length ? 'warning' : 'soft'}>{stateLabel}</Badge>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </li>
              )
            })}
          </ul>
        ) : <p className="aha-muted">暂无进行中的智能体任务。</p>}
      </section>
      <RelatedPullRequests prs={prs} showTask />
    </div>
  )
}

function RelatedPullRequests({ prs, showTask = false }: { prs: PullRequest[]; showTask?: boolean }) {
  const { task, activeTab, openPr } = useWorkspace()
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? prs : prs.slice(0, 2)
  return (
    <section className="aha-desktop-related-card">
      <h3>产物 <span>{prs.length}</span></h3>
      {visible.length ? (
        <ul className="aha-desktop-related-links">
          {visible.map((pr) => (
            <li key={`${pr.repositoryId}:${pr.number}`}>
              <button type="button" onClick={() => openPr(pr.taskId, activeTab?.kind === 'task-file' ? activeTab.filePath : undefined)}>
                <span>
                  <strong>{showTask ? task(pr.taskId)?.name ?? pr.title : `PR #${pr.number}`}</strong>
                  <small>{showTask ? `PR #${pr.number}` : pr.status}</small>
                </span>
                <IconChevronRight size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="aha-muted">暂无 PR 产物。</p>}
      {prs.length > 2 ? (
        <Button variant="ghost" size="sm" onClick={() => setShowAll((current) => !current)}>
          {showAll ? '收起其余产物' : `查看其余 ${prs.length - 2} 项`}
        </Button>
      ) : null}
    </section>
  )
}

function TaskRelated({ task }: { task: Task }) {
  const { state, project, agent, openTaskFiles, openOrStartProjectDiscussion, pendingOf } = useWorkspace()
  const person = agent(task.ownerAgentId)
  const device = state.devices.find((item) => item.id === person?.deviceId)
  const files = state.files.filter((item) => item.taskId === task.id)
  const prs = state.prs.filter((pr) => pr.taskId === task.id || (
    pr.projectId === task.projectId && pr.repositoryId === task.repositoryId && task.pullRequests?.includes(pr.number)
  ))
  const pending = pendingOf(task.projectId).filter((item) => item.taskId === task.id)
  const rows = [
    ['负责人', person?.name],
    ['模型', person?.aiModel],
    ['仓库', task.repositoryId],
    ['分支', task.branch],
  ]

  return (
    <div className="aha-desktop-related-sections">
      <section className="aha-desktop-related-card">
        <p className="aha-muted">{project(task.projectId)?.name}</p>
        <h3>{task.name}</h3>
        <div className="aha-desktop-related-status">
          <Badge tone={task.status === 'done' || task.status === 'review' ? 'success' : 'soft'}>
            {TASK_STATUS_LABEL[task.status]}
          </Badge>
          {pending.length ? <Badge tone="warning">{pending.some((item) => item.blocked) ? '阻塞' : '待审批'}</Badge> : null}
        </div>
        <dl className="aha-desktop-related-fields">
          {rows.map(([label, value]) => value ? <div key={label}><dt>{label}</dt><dd>{value}</dd></div> : null)}
        </dl>
      </section>
      <section className="aha-desktop-related-card">
        <h3>任务目标</h3>
        <p>{task.goal || '暂无任务目标。'}</p>
        {task.latestUpdate ? <><h4>最近进展</h4><p>{task.latestUpdate}</p></> : null}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => openOrStartProjectDiscussion(task.projectId, { taskId: task.id })}
        >
          与 Aha 讨论此任务
        </Button>
      </section>
      <RelatedPullRequests prs={prs} />
      <section className="aha-desktop-related-card">
        <h3>任务文件 <span>只读</span></h3>
        {files.length ? (
          <ul className="aha-desktop-related-links">
            {files.map((file) => (
              <li key={`${file.repositoryId}:${file.path}`}>
                <button type="button" onClick={() => openTaskFiles(task.id, file.path)}>
                  <IconFile size={16} />
                  <span>{file.path}</span>
                  <IconChevronRight size={14} />
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="aha-muted">暂无可预览的任务文件。</p>}
      </section>
      <section className="aha-desktop-related-card">
        <h3>运行设备</h3>
        {device ? <><p>{device.name}</p><DeviceMetrics device={device.connectionState === 'offline' ? undefined : device} /></> : <p className="aha-muted">暂无运行设备信息。</p>}
      </section>
    </div>
  )
}

function RepoExplorer({ projectId }: { projectId: string }) {
  const { state, dispatch, project, openRepoFile } = useWorkspace()
  const item = project(projectId)
  const pane = state.projectPane[projectId] === 'files' ? 'files' : 'overview'
  const repository = item?.repository
  const trees = repository
    ? REPO_TREES[repository] ?? buildRepoTree(state.files.filter((file) => file.repositoryId === repository).map((file) => file.path))
    : []
  const prs = state.prs.filter((pr) => pr.projectId === projectId)

  const setPane = (next: ProjectPane) => dispatch({ type: 'set-pane', projectId, pane: next })

  return (
    <div className="aha-repo-shell">
      <div className="aha-repo-tabs" role="tablist" aria-label="项目关联信息">
        {([['overview', '概况'], ['files', '仓库文件']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={pane === id}
            className={`aha-repo-tab${pane === id ? ' is-selected' : ''}`}
            onClick={() => setPane(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="aha-repo-body">
        {pane === 'overview' && item ? <ProjectOverview item={item} prs={prs} /> : null}
        {pane === 'files' ? (
          <section className="aha-desktop-related-card">
            <h3>仓库文件 <span>只读</span></h3>
            {trees.length === 0 ? (
              <p className="aha-muted">{item?.source === 'local' ? '暂无已载入的仓库文件。' : item?.repository ? '仓库暂无文件。' : '此项目暂无关联仓库。'}</p>
            ) : (
              <details className="aha-tree-root" open>
                <summary className="aha-tree-root-name">{item?.repository}</summary>
                <FileTree nodes={trees} onOpen={(path) => repository && openRepoFile(projectId, repository, path)} />
              </details>
            )}
          </section>
        ) : null}
      </div>
    </div>
  )
}

function buildRepoTree(paths: string[], prefix = ''): RepoNode[] {
  const folders = new Map<string, string[]>()
  const files: RepoNode[] = []
  for (const path of new Set(paths)) {
    const relative = path.slice(prefix.length)
    const slash = relative.indexOf('/')
    if (slash < 0) {
      files.push({ path, name: relative, kind: 'file' })
    } else {
      const name = relative.slice(0, slash)
      const children = folders.get(name) ?? []
      children.push(path)
      folders.set(name, children)
    }
  }
  return [
    ...Array.from(folders, ([name, children]): RepoNode => {
      const directory = prefix + name
      return { path: directory, name, kind: 'dir', children: buildRepoTree(children, directory + '/') }
    }),
    ...files,
  ]
}

function FileTree({ nodes, onOpen }: { nodes: RepoNode[]; onOpen: (path: string) => void }) {
  return (
    <ul className="aha-tree">
      {nodes.map((node) => (
        <li key={node.path}>
          {node.kind === 'dir' ? (
            <details open>
              <summary>
                <IconChevronDown size={14} className="aha-disclose-chevron" />
                <IconFolder size={14} />
                {node.name}
              </summary>
              {node.children ? <FileTree nodes={node.children} onOpen={onOpen} /> : null}
            </details>
          ) : (
            <button type="button" className="aha-tree-file" onClick={() => onOpen(node.path)}>
              <IconFile size={14} />
              {node.name}
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
