import { useId, useState } from 'react'
import { IconChevronDown, IconChevronRight, IconCode, IconFile } from '../icons'
import { useWorkspace } from '../store'
import { TASK_STATUS_LABEL, type PullRequest, type RepoFile, type Task } from '../types'
import { PortraitDialog } from './PortraitUI'
import './handheld-task-related.css'

type TaskRelatedProps = {
  task: Task
  pullRequests: PullRequest[]
  onOpenPr: (pr: PullRequest) => void
  onDiscuss: () => void
  inert?: boolean
}

export function HandheldTaskRelated({ task, pullRequests, onOpenPr, onDiscuss, inert }: TaskRelatedProps) {
  const { state, project, agent, pendingOf } = useWorkspace()
  const titleId = useId()
  const [file, setFile] = useState<RepoFile | null>(null)
  const owner = agent(task.ownerAgentId)
  const device = state.devices.find((item) => item.id === owner?.deviceId)
  const files = state.files.filter((item) => item.taskId === task.id)
  const pending = pendingOf(task.projectId).filter((item) => item.taskId === task.id)
  const fields = [
    ['负责人', owner?.name ?? '未指定'],
    ['模型', owner?.aiModel],
    ['仓库', task.repositoryId],
    ['分支', task.branch],
  ]
  const online = device && device.connectionState !== 'offline'

  return (
    <section className="hhp-task-related-section" aria-labelledby={titleId} tabIndex={-1} inert={inert}>
      <h2 id={titleId} className="hhp-section-title">关联信息</h2>
      <div className="hhp-card hhp-related-overview">
        <div className="hhp-related-overview-head">
          <h3>{project(task.projectId)?.name ?? '任务概况'}</h3>
          <div className="hhp-related-status">
            <span className={`hhp-tag${task.status === 'done' || task.status === 'review' ? ' is-success' : ''}`}>
              {TASK_STATUS_LABEL[task.status]}
            </span>
            {pending.length > 0 && <span className="hhp-tag is-warning">{pending.some((item) => item.blocked) ? '阻塞' : '待审批'}</span>}
          </div>
        </div>
        <dl className="hhp-related-fields">
          {fields.map(([label, value]) => value ? (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ) : null)}
        </dl>
        <div className="hhp-related-goal">
          <h3>任务目标</h3>
          <p>{task.goal || '暂无任务目标。'}</p>
          {task.latestUpdate && <><h4>最近进展</h4><p>{task.latestUpdate}</p></>}
          <button type="button" className="hhp-button" onClick={onDiscuss}>与 Aha 讨论此任务</button>
        </div>
      </div>

      <div className="hhp-card hhp-related-resources">
        <details className="hhp-related-disclosure">
          <summary>
            <span>产物</span><small>{pullRequests.length} 项</small><IconChevronDown size={16} aria-hidden="true" />
          </summary>
          {pullRequests.length > 0 ? <ul className="hhp-related-links">
            {pullRequests.map((pr) => <li key={`${pr.repositoryId}:${pr.number}`}>
              <button type="button" className="hhp-button is-quiet" aria-label={`查看 PR #${pr.number} 变更`} onClick={() => onOpenPr(pr)}>
                <IconCode size={16} aria-hidden="true" />
                <span><strong>PR #{pr.number}</strong><small>{pr.status}</small></span>
                <IconChevronRight size={14} aria-hidden="true" />
              </button>
            </li>)}
          </ul> : <p className="hhp-muted hhp-related-empty">暂无 PR 产物。</p>}
        </details>
        <details className="hhp-related-disclosure">
          <summary>
            <span>任务文件</span><small>{files.length} 项 · 只读</small><IconChevronDown size={16} aria-hidden="true" />
          </summary>
          {files.length > 0 ? <ul className="hhp-related-links">
            {files.map((item) => <li key={`${item.repositoryId}:${item.path}:${item.ref ?? ''}`}>
              <button type="button" className="hhp-button is-quiet" onClick={() => setFile(item)}>
                <IconFile size={16} aria-hidden="true" /><span>{item.path}</span><IconChevronRight size={14} aria-hidden="true" />
              </button>
            </li>)}
          </ul> : <p className="hhp-muted hhp-related-empty">暂无可预览的任务文件。</p>}
        </details>
        <details className="hhp-related-disclosure">
          <summary>
            <span>运行设备</span>
            <small>{device?.name ?? '暂无设备'}</small>
            <IconChevronDown size={16} aria-hidden="true" />
          </summary>
          {device ? (
            <div className="hhp-related-device">
              {!online && <p className="hhp-muted">设备离线</p>}
              <div className="hhp-related-metrics">
                <DeviceMetric label="CPU" value={online ? device.cpuPercent : undefined} />
                <DeviceMetric label="内存" value={online ? device.memoryPercent : undefined} />
                <DeviceMetric label="磁盘" value={online ? device.diskPercent : undefined} />
              </div>
            </div>
          ) : <p className="hhp-muted hhp-related-empty">暂无运行设备信息。</p>}
        </details>
      </div>
      {file && <PortraitDialog title="任务文件 · 只读" onClose={() => setFile(null)}>
        <div className="hhp-related-file">
          <strong>{file.path}</strong>
          <p className="hhp-muted">{[file.repositoryId, file.ref].filter(Boolean).join(' · ')}</p>
          {file.content ? <pre aria-label="文件内容" tabIndex={0}>{file.content}</pre> : <p className="hhp-empty">文件为空。</p>}
        </div>
        <div className="hhp-dialog-actions">
          <button type="button" className="hhp-button" onClick={() => setFile(null)}>关闭</button>
        </div>
      </PortraitDialog>}
    </section>
  )
}

function DeviceMetric({ label, value }: { label: string; value?: number }) {
  return (
    <div className="hhp-related-metric">
      <span>{label}</span>
      {typeof value === 'number' ? (
        <>
          <strong>{value}%</strong>
          <meter min={0} max={100} value={value} aria-label={label} />
        </>
      ) : <span aria-label="数据不可用">—</span>}
    </div>
  )
}
