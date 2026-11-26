import { useEffect, useRef, useState } from 'react'
import { PROVIDER_MODELS, PROVIDERS, SKILL_CATALOG } from '../data'
import { IconClone, IconFolder, IconSpark } from '../icons'
import { formatRange, uid, validateHostAddress } from '../lib'
import {
  buildProject,
  makeCustomAgent,
  useWorkspace,
  validateNewProject,
  type NewProjectFields,
} from '../store'
import type { EntryMode, ProjectSource } from '../types'
import { TASK_STATUS_LABEL } from '../types'
import { LocalScanView } from '../components/LocalScanView'
import { Button, Dialog, Field, TextArea, TextInput } from '../ui'

const EMPTY_FIELDS: NewProjectFields = {
  source: 'local',
  path: '',
  repository: '',
  name: '',
  location: '',
  entry: 'discussion',
}

export function WorkspaceDialogs() {
  const { state } = useWorkspace()
  const dialog = state.dialog
  if (!dialog) return null
  if (dialog.type === 'new-project') return <NewProjectDialog />
  if (dialog.type === 'project-picker') return <ProjectPickerDialog topic={dialog.topic} />
  if (dialog.type === 'approval' || dialog.type === 'scheme') {
    return <ApprovalDialog key={dialog.approvalId} approvalId={dialog.approvalId} chooseScheme={dialog.type === 'scheme'} />
  }
  if (dialog.type === 'proposal') return <ProposalDialog proposalId={dialog.proposalId} />
  if (dialog.type === 'history') return <HistoryDialog recordId={dialog.recordId} />
  if (dialog.type === 'new-agent') return <NewAgentDialog />
  if (dialog.type === 'edit-agent') return <EditAgentDialog agentId={dialog.agentId} />
  if (dialog.type === 'remote-host') return <RemoteHostDialog />
  if (dialog.type === 'confirm-delete-agent') return <DeleteAgentDialog agentId={dialog.agentId} />
  if (dialog.type === 'local-scan') return <LocalScanView variant="dialog" mode={dialog.mode ?? 'scan'} />
  return null
}

function NewProjectDialog() {
  const { state, dispatch } = useWorkspace()
  const dialog = state.dialog
  const lock = dialog?.type === 'new-project' ? dialog.lockEntry : false
  const topic = dialog?.type === 'new-project' ? dialog.topic : undefined
  const fromPicker = dialog?.type === 'new-project' ? dialog.fromPicker : false
  const [step, setStep] = useState<'source' | 'params'>('source')
  const [fields, setFields] = useState<NewProjectFields>(EMPTY_FIELDS)
  const [error, setError] = useState<{ field: string; message: string } | null>(null)
  const pathRef = useRef<HTMLInputElement>(null)
  const repoRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const locationRef = useRef<HTMLInputElement>(null)
  const sourceRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const active = fields.source === 'local' ? pathRef : fields.source === 'clone' ? repoRef : nameRef
    const initialFocus = step === 'source' ? sourceRef.current : active.current
    initialFocus?.focus()
  }, [fields.source, step])

  useEffect(() => {
    if (!error) return
    const map: Record<string, HTMLInputElement | null> = { path: pathRef.current, repository: repoRef.current, name: nameRef.current, location: locationRef.current }
    map[error.field]?.focus()
  }, [error])

  function patch(partial: Partial<NewProjectFields>) {
    setFields((current) => ({ ...current, ...partial }))
    setError(null)
  }

  function submit() {
    const next = { ...fields, entry: lock ? 'discussion' as EntryMode : fields.entry }
    const invalid = validateNewProject(next, state.projects)
    if (invalid) {
      setError(invalid)
      return
    }
    const project = buildProject(next)
    dispatch({ type: 'create-project', project, entry: next.entry, topic })
  }

  function close() {
    if (fromPicker) dispatch({ type: 'set-dialog', dialog: { type: 'project-picker', topic: topic ?? '' } })
    else dispatch({ type: 'set-dialog', dialog: null })
  }

  const sources: { id: ProjectSource; title: string; text: string; icon: typeof IconFolder }[] = [
    { id: 'local', title: '打开本机文件夹', text: '使用已经在本机的工作目录。', icon: IconFolder },
    { id: 'clone', title: '从 Git 或 GitHub 克隆', text: '填写仓库地址，默认放到 ~/Projects。', icon: IconClone },
    { id: 'blank', title: '新建空项目', text: '只需要一个名称，即可创建一个空目录。', icon: IconSpark },
  ]

  const source = sources.find((item) => item.id === fields.source) ?? sources[0]
  const entry = <fieldset className="aha-fieldset">
    <legend className="aha-fieldset-legend">进入方式</legend>
    {lock ? <p>开启讨论</p> : <>
      <label className="aha-radio">
        <input type="radio" name="entry" checked={fields.entry === 'discussion'} onChange={() => patch({ entry: 'discussion' })} />
        开启讨论
      </label>
      <label className="aha-radio">
        <input type="radio" name="entry" checked={fields.entry === 'cli'} onChange={() => patch({ entry: 'cli' })} />
        只开 CLI 工作区
      </label>
    </>}
  </fieldset>

  return (
    <Dialog open title="新建项目室" onClose={close} width="lg">
      {step === 'source' ? (
        <div className="aha-form">
          {sources.map((choice) => (
            <button key={choice.id} ref={fields.source === choice.id ? sourceRef : undefined} type="button"
              className="aha-choice aha-project-source"
              onClick={() => { patch({ source: choice.id }); setStep('params') }}>
              <choice.icon size={20} />
              <span className="aha-choice-body"><strong>{choice.title}</strong><em>{choice.text}</em></span>
            </button>
          ))}
          {entry}
          {fromPicker ? <Button onClick={close}>返回选择项目</Button> : <p className="aha-muted">模拟项目操作</p>}
        </div>
      ) : (
        <form className="aha-form" onSubmit={(event) => { event.preventDefault(); submit() }}>
          <p className="aha-muted">{source.title}</p>
          {fields.source === 'local' && <Field label="文件夹路径" error={error?.field === 'path' ? error.message : undefined}>
            <TextInput ref={pathRef} value={fields.path} maxLength={240} aria-invalid={error?.field === 'path'}
              placeholder="~/Projects/sample-project" onChange={(event) => patch({ path: event.target.value })} />
          </Field>}
          {fields.source === 'clone' && <Field label="仓库地址" error={error?.field === 'repository' ? error.message : undefined}>
            <TextInput ref={repoRef} value={fields.repository} maxLength={240} aria-invalid={error?.field === 'repository'}
              placeholder="https://github.com/owner/repo 或 owner/repo" onChange={(event) => patch({ repository: event.target.value })} />
          </Field>}
          {fields.source === 'blank' && <>
            <Field label="项目名称" error={error?.field === 'name' ? error.message : undefined}>
              <TextInput ref={nameRef} value={fields.name} maxLength={36} aria-invalid={error?.field === 'name'}
                placeholder="例如 新的设计项目" onChange={(event) => patch({ name: event.target.value })} />
            </Field>
            <Field label="存放位置（可选）" error={error?.field === 'location' ? error.message : undefined}>
              <TextInput ref={locationRef} value={fields.location} maxLength={200} aria-invalid={error?.field === 'location'}
                placeholder="默认 ~/Projects" onChange={(event) => patch({ location: event.target.value })} />
            </Field>
          </>}
          {entry}
          <p className="aha-muted">模拟项目操作</p>
          <div className="aha-dialog-actions">
            <Button onClick={() => { setError(null); setStep('source') }}>返回</Button>
            <Button variant="primary" type="submit">
              {fields.source === 'local' ? '打开项目' : fields.source === 'clone' ? '克隆项目' : '创建项目'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

function ProjectPickerDialog({ topic }: { topic: string }) {
  const { state, dispatch, openOrStartProjectDiscussion } = useWorkspace()
  return (
    <Dialog open title="为讨论指定项目" onClose={() => dispatch({ type: 'set-dialog', dialog: null })}>
      <p className="aha-dialog-copy">已在所选项目中工作的助理会自动加入。</p>
      <ul className="aha-picker-list">
        {state.projects.map((project) => (
          <li key={project.id}>
            <button
              type="button"
              onClick={() => {
                dispatch({ type: 'set-dialog', dialog: null })
                openOrStartProjectDiscussion(project.id, { topic })
              }}
            >
              <strong>{project.name}</strong>
              <span>{project.path}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="aha-dialog-actions">
        <Button
          variant="primary"
          onClick={() => dispatch({ type: 'set-dialog', dialog: { type: 'new-project', lockEntry: true, topic, fromPicker: true } })}
        >
          新建项目并讨论
        </Button>
      </div>
    </Dialog>
  )
}

function ApprovalDialog({ approvalId, chooseScheme }: { approvalId: string; chooseScheme: boolean }) {
  const { state, dispatch, task } = useWorkspace()
  const [selected, setSelected] = useState('')
  const selector = useRef<HTMLSelectElement>(null)
  const approval = state.approvals.find((item) => item.id === approvalId)
  useEffect(() => {
    if (chooseScheme) selector.current?.focus()
  }, [chooseScheme])
  if (!approval || approval.status !== 'pending') return null
  const close = () => dispatch({ type: 'set-dialog', dialog: null })
  const options = approval.options ?? []
  const canConfirm = options.some((option) => option.id === selected)
  return (
    <Dialog open title={chooseScheme ? '选择执行方案' : approval.title} onClose={close}>
      <strong>{chooseScheme ? approval.title : task(approval.taskId)?.name}</strong>
      <p className="aha-dialog-copy">{approval.detail}</p>
      {chooseScheme ? (
        <form className="aha-form" onSubmit={(event) => {
          event.preventDefault()
          if (canConfirm) dispatch({ type: 'resolve-approval', approvalId, decision: 'approved', optionId: selected })
        }}>
          <Field label="执行方案">
            <select ref={selector} className="aha-input" aria-label="执行方案" value={selected} onChange={(event) => setSelected(event.target.value)}>
              <option value="">请选择</option>
              {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </Field>
          <div className="aha-dialog-actions">
            <Button onClick={close}>取消</Button>
            <Button variant="primary" type="submit" disabled={!canConfirm}>允许</Button>
          </div>
        </form>
      ) : <>
        {approval.effect && <p className="aha-muted">{approval.effect}</p>}
        {approval.blocked && approval.impact && <p className="aha-muted">{approval.impact}</p>}
        {options.length > 0 && <p className="aha-muted">可选方案 · {options.map((option) => option.label).join('、')}</p>}
        <div className="aha-dialog-actions"><Button onClick={close}>关闭</Button></div>
      </>}
    </Dialog>
  )
}

function ProposalDialog({ proposalId }: { proposalId: string }) {
  const { state, dispatch, project, task, agent } = useWorkspace()
  const proposal = state.proposals.find((item) => item.id === proposalId)
  if (!proposal) return null
  const existing = proposal.taskId ? task(proposal.taskId) : undefined
  return (
    <Dialog open title={proposal.newTask ? '新建任务提议' : '修改任务提议'} onClose={() => dispatch({ type: 'set-dialog', dialog: null })} width="lg">
      <dl className="aha-meta">
        <div>
          <dt>项目</dt>
          <dd>{project(proposal.projectId)?.name}</dd>
        </div>
        {existing ? (
          <div>
            <dt>任务</dt>
            <dd>{existing.name}</dd>
          </div>
        ) : (
          <div>
            <dt>拟定任务</dt>
            <dd>{proposal.draftName}</dd>
          </div>
        )}
        {proposal.oldGoal ? (
          <div>
            <dt>原目标</dt>
            <dd>{proposal.oldGoal}</dd>
          </div>
        ) : null}
        <div>
          <dt>目标</dt>
          <dd>{proposal.goal}</dd>
        </div>
        <div>
          <dt>验收要求</dt>
          <dd>{proposal.acceptance}</dd>
        </div>
        <div>
          <dt>负责人</dt>
          <dd>{agent(proposal.ownerAgentId)?.name}</dd>
        </div>
      </dl>
      <div className="aha-dialog-actions">
        <Button onClick={() => dispatch({ type: 'set-dialog', dialog: null })}>返回提议卡</Button>
      </div>
    </Dialog>
  )
}

function HistoryDialog({ recordId }: { recordId: string }) {
  const { state, dispatch, project, task, openTask, openDiscussion } = useWorkspace()
  const record = state.history.find((item) => item.id === recordId)
  if (!record) return null
  const live = record.liveDiscussionId ? state.discussions.find((item) => item.id === record.liveDiscussionId) : undefined
  const continuation = record.continuationId ? state.discussions.find((item) => item.id === record.continuationId) : undefined
  const previous = record.previousRecordId ? state.history.find((item) => item.id === record.previousRecordId) : undefined

  return (
    <Dialog open title={record.title} onClose={() => dispatch({ type: 'set-dialog', dialog: null })} width="lg">
      <p className="aha-kicker">
        {project(record.projectId)?.name} · {formatRange(record.startedAt, record.endedAt)}
      </p>
      <dl className="aha-meta">
        <div>
          <dt>目标</dt>
          <dd>{record.goal}</dd>
        </div>
        {record.conclusion ? (
          <div>
            <dt>结论</dt>
            <dd>{record.conclusion}</dd>
          </div>
        ) : null}
        {previous ? (
          <div>
            <dt>接续来源</dt>
            <dd>{previous.title}</dd>
          </div>
        ) : null}
      </dl>
      <h3 className="aha-subhead">参与者</h3>
      <p>{record.participants.map((item) => item.name).join('、')}</p>
      <h3 className="aha-subhead">对话历史</h3>
      {record.transcriptTruncated ? <p className="aha-muted">仅显示可见范围内的片段。</p> : null}
      <ul className="aha-transcript">
        {record.transcript.map((line, index) => (
          <li key={index}>
            <strong>{line.name}</strong>
            <span>{line.text}</span>
          </li>
        ))}
      </ul>
      <h3 className="aha-subhead">关联任务</h3>
      <ul className="aha-related-tasks">
        {record.relatedTaskIds.map((id) => {
          const item = task(id)
          const outcome = record.outcomes.find((row) => row.taskId === id)
          if (!item) {
            return (
              <li key={id} className="aha-muted">
                {outcome?.title ?? '历史任务'} · 当前状态暂无法查看
              </li>
            )
          }
          const pending = state.approvals.some((row) => row.taskId === item.id && row.status === 'pending')
          return (
            <li key={id}>
              <div>
                <strong>{item.name}</strong>
                <span>
                  {outcome ? (outcome.type === 'created' ? '新建' : '修改') : '关联'} · {TASK_STATUS_LABEL[item.status]}
                  {pending ? ' · 待审批' : ''}
                </span>
                <span className="aha-muted">{item.latestUpdate}</span>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  dispatch({ type: 'set-dialog', dialog: null })
                  openTask(item.id)
                }}
              >
                查看任务详情
              </Button>
            </li>
          )
        })}
      </ul>
      <div className="aha-dialog-actions">
        <Button
          variant="primary"
          onClick={() => {
            if (live) {
              dispatch({ type: 'set-dialog', dialog: null })
              openDiscussion(live.id)
              return
            }
            if (continuation) {
              dispatch({ type: 'set-dialog', dialog: null })
              openDiscussion(continuation.id)
              return
            }
            dispatch({ type: 'continue-history', recordId: record.id, mode: 'reopen' })
          }}
        >
          {live ? '继续讨论' : '重新开启讨论'}
        </Button>
      </div>
    </Dialog>
  )
}

function NewAgentDialog() {
  const { state, dispatch } = useWorkspace()
  const [method, setMethod] = useState<'manual' | 'external'>('manual')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<{ field: 'name' | 'description'; text: string } | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  const close = () => dispatch({ type: 'set-dialog', dialog: null })

  useEffect(() => {
    if (method === 'manual') nameRef.current?.focus()
  }, [method])

  return (
    <Dialog open title="新建智能体" onClose={close} width="lg">
      <div className="aha-agent-methods" role="group" aria-label="创建方式">
        <Button size="sm" variant={method === 'manual' ? 'primary' : 'secondary'} aria-pressed={method === 'manual'} onClick={() => setMethod('manual')}>手动创建</Button>
        <Button size="sm" variant={method === 'external' ? 'primary' : 'secondary'} aria-pressed={method === 'external'} onClick={() => setMethod('external')}>接入外部智能体</Button>
      </div>
      <div hidden={method !== 'manual'}>
        <form className="aha-form" onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) {
            setError({ field: 'name', text: '请填写名称。' })
            nameRef.current?.focus()
            return
          }
          if (!description.trim()) {
            setError({ field: 'description', text: '请填写描述。' })
            descriptionRef.current?.focus()
            return
          }
          dispatch({ type: 'create-agent', agent: makeCustomAgent(name, description, state.agents.map((item) => item.slug)) })
        }}>
          <Field label="名字" error={error?.field === 'name' ? error.text : undefined}>
            <TextInput ref={nameRef} value={name} maxLength={36} placeholder="例如 PR 审查助理"
              onChange={(event) => { setName(event.target.value); setError(null) }} />
          </Field>
          <Field label="描述" hint="其他智能体查找协作对象时会读取这段描述。" error={error?.field === 'description' ? error.text : undefined}>
            <TextArea ref={descriptionRef} value={description} maxLength={220} rows={3}
              placeholder="它负责什么、什么时候找它" onChange={(event) => { setDescription(event.target.value); setError(null) }} />
          </Field>
          <div className="aha-dialog-actions">
            <Button onClick={close}>取消</Button>
            <Button variant="primary" type="submit">创建</Button>
          </div>
        </form>
      </div>
      <div hidden={method !== 'external'}><ExternalAgentWizard active={method === 'external'} onClose={close} /></div>
    </Dialog>
  )
}

const AGENT_TOOLS = [
  { id: 'read-files', name: '读取项目文件' },
  { id: 'search', name: '搜索资料' },
  { id: 'run-tests', name: '运行项目测试' },
]

const AGENT_SKILLS = [
  { id: 'code-review', name: '代码审查' },
  { id: 'test-plan', name: '测试方案' },
  { id: 'organize-notes', name: '整理讨论纪要' },
]

function AgentCapabilities({ title, action, choices, selected, onChange }: {
  title: string
  action: string
  choices: { id: string; name: string }[]
  selected: string[]
  onChange: (values: string[]) => void
}) {
  const items = [...choices, ...selected
    .filter((id) => !choices.some((choice) => choice.id === id))
    .map((id) => ({ id, name: SKILL_CATALOG.find((skill) => skill.id === id)?.name ?? id }))]
  return (
    <section className="aha-agent-capabilities">
      <h3>{title} <span className="aha-muted">· {selected.length}</span></h3>
      <p className="aha-muted">{items.filter((item) => selected.includes(item.id)).map((item) => item.name).join('、') || '未添加'}</p>
      <details>
        <summary>{action}</summary>
        {items.map((item) => (
          <label key={item.id} className="aha-radio">
            <input type="checkbox" checked={selected.includes(item.id)}
              onChange={(event) => onChange(event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} />
            {item.name}
          </label>
        ))}
      </details>
    </section>
  )
}

function EditAgentDialog({ agentId }: { agentId: string }) {
  const { state, dispatch } = useWorkspace()
  const agent = state.agents.find((item) => item.id === agentId)
  const [name, setName] = useState(agent?.name ?? '')
  const [slug, setSlug] = useState(agent?.slug ?? '')
  const [description, setDescription] = useState(agent?.description ?? '')
  const [role, setRole] = useState(agent?.role ?? '')
  const [provider, setProvider] = useState(agent?.aiProvider || 'Anthropic')
  const [model, setModel] = useState(agent?.aiModel || PROVIDER_MODELS[provider]?.[0] || '')
  const [reasoning, setReasoning] = useState(agent?.reasoning ?? 'medium')
  const [tools, setTools] = useState(agent?.tools ?? [])
  const [skills, setSkills] = useState(agent?.skills ?? [])
  const [error, setError] = useState<{ field: 'name' | 'slug'; text: string } | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const slugRef = useRef<HTMLInputElement>(null)
  useEffect(() => { nameRef.current?.focus() }, [])
  if (!agent) return null
  const models = PROVIDER_MODELS[provider] ?? []
  const options = models.includes(model) || !model ? models : [model, ...models]
  const close = () => dispatch({ type: 'set-dialog', dialog: null })

  return (
    <Dialog open title="编辑智能体" onClose={close} width="lg">
      <form className="aha-form" onSubmit={(event) => {
        event.preventDefault()
        if (!name.trim()) {
          setError({ field: 'name', text: '请填写名称。' })
          nameRef.current?.focus()
          return
        }
        const nextSlug = slug.trim()
        const valid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(nextSlug)
        const duplicate = state.agents.some((item) => item.id !== agentId && item.slug === nextSlug)
        if (!valid || duplicate) {
          setError({ field: 'slug', text: duplicate ? '这个标识已被使用。' : '请使用小写字母、数字和单个连字符。' })
          slugRef.current?.focus()
          return
        }
        dispatch({
          type: 'update-agent', agentId,
          patch: { name: name.trim(), slug: nextSlug, description: description.trim(), role: role.trim(), aiProvider: provider, aiModel: model, reasoning, tools, skills },
        })
      }}>
        <Field label="名字" error={error?.field === 'name' ? error.text : undefined}>
          <TextInput ref={nameRef} value={name} maxLength={36} onChange={(event) => { setName(event.target.value); setError(null) }} />
        </Field>
        <Field label="描述">
          <TextArea value={description} maxLength={220} rows={2} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field label="唯一标识" hint="工作区内唯一，可用小写字母、数字和连字符。" error={error?.field === 'slug' ? error.text : undefined}>
          <TextInput ref={slugRef} value={slug} maxLength={32} spellCheck={false}
            onChange={(event) => { setSlug(event.target.value); setError(null) }} />
        </Field>
        <fieldset className="aha-fieldset">
          <legend className="aha-fieldset-legend">模型与推理强度</legend>
          <div className="aha-agent-runtime-fields">
            <Field label="AI 服务商">
              <select className="aha-input" value={provider} onChange={(event) => {
                const next = event.target.value
                setProvider(next)
                setModel(PROVIDER_MODELS[next][0])
              }}>
                {PROVIDERS.map((item) => <option key={item}>{item}</option>)}
              </select>
            </Field>
            <Field label="模型">
              <select className="aha-input" value={model} onChange={(event) => setModel(event.target.value)}>
                {options.map((item) => <option key={item}>{item}</option>)}
              </select>
            </Field>
            <Field label="推理强度">
              <select className="aha-input" value={reasoning} onChange={(event) => setReasoning(event.target.value as typeof reasoning)}>
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
              </select>
            </Field>
          </div>
        </fieldset>
        <div className="aha-agent-capability-fields">
          <AgentCapabilities title="Agent 工具" action="添加工具" choices={AGENT_TOOLS} selected={tools} onChange={setTools} />
          <AgentCapabilities title="用户技能" action="集成技能" choices={AGENT_SKILLS} selected={skills} onChange={setSkills} />
        </div>
        <details className="aha-agent-more"><summary>更多资料</summary>
          <Field label="角色">
            <TextInput value={role} maxLength={36} onChange={(event) => setRole(event.target.value)} />
          </Field>
        </details>
        <div className="aha-dialog-actions">
          <Button onClick={close}>取消</Button>
          <Button variant="primary" type="submit">保存</Button>
        </div>
      </form>
    </Dialog>
  )
}

const EXTERNAL_AGENTS = [
  { name: 'Codex', role: '编码助理', detail: 'OpenAI 编码助理 CLI', local: '0.162.1', remote: '0.162.1', provider: 'OpenAI' },
  { name: 'Kimi Code', role: '编码助理', detail: 'Moonshot AI 编码助理 CLI', local: '2.0.0', remote: '', provider: 'Kimi Code' },
  { name: 'Qoder', role: '编码助理', detail: 'Qoder 编码助理 CLI', local: '1.1.67', remote: '1.1.67' },
  { name: 'OpenClaw', role: '通用助理', detail: '个人助理平台', local: '2026.4.15', remote: '' },
  { name: 'Amp', role: '编码助理', detail: '通用编码助理 CLI', local: '', remote: '' },
  { name: 'Claude Code', role: '编码助理', detail: 'Anthropic 编码助理 CLI', local: '', remote: '2.1.0', provider: 'Anthropic' },
]

function ExternalAgentWizard({ active, onClose }: { active: boolean; onClose: () => void }) {
  const { state, dispatch } = useWorkspace()
  const hosts = state.hosts.filter((item) => item.connectionState !== 'offline')
  const [hostId, setHostId] = useState(hosts[0]?.id ?? '')
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [selected, setSelected] = useState<string[]>([])
  const [drafts, setDrafts] = useState<Record<string, { name: string; description: string }>>({})
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const host = hosts.find((item) => item.id === hostId)
  const known = EXTERNAL_AGENTS.map((item) => ({
    ...item,
    version: hostId === 'device-studio' ? item.local : item.remote,
    attached: state.agents.some((agent) => agent.source === 'external' && agent.deviceId === hostId && agent.externalProvider === item.name),
  }))
  const chosen = known.filter((item) => item.version && !item.attached && selected.includes(item.name))

  useEffect(() => {
    if (!scanning || !active) return
    const timer = window.setTimeout(() => setScanning(false), 360)
    return () => window.clearTimeout(timer)
  }, [scanning, active])

  const scan = () => {
    setStep(2)
    setScanning(true)
  }

  const editDraft = (key: string, patch: Partial<{ name: string; description: string }>) => {
    setDrafts((current) => ({ ...current, [key]: { ...(current[key] ?? { name: key, description: '' }), ...patch } }))
    setError(null)
  }

  return (
    <div className="aha-form">
      <p className="aha-muted">第 {step} 步，共 3 步 · {step === 1 ? '选择主机' : step === 2 ? host?.name : '为智能体命名'} · 模拟接入</p>
      {step === 1 ? (
        <>
          <fieldset className="aha-fieldset">
            <legend className="aha-fieldset-legend">主机</legend>
            <ul className="aha-scan-list">
              {hosts.map((item) => <li key={item.id}>
                <label>
                  <input type="radio" name="external-host" checked={hostId === item.id} onChange={() => {
                    setHostId(item.id)
                    setSelected([])
                    setDrafts({})
                    setError(null)
                  }} />
                  <strong>{item.name}</strong><span>已连接</span>
                </label>
              </li>)}
            </ul>
            {!hosts.length ? <p className="aha-muted">暂无已连接主机</p> : null}
          </fieldset>
          <div className="aha-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={!host} onClick={scan}>扫描主机</Button></div>
        </>
      ) : null}
      {step === 2 ? (
        <>
          <div className="aha-agent-methods">
            <p role="status" className="aha-muted">{scanning ? `正在扫描 ${host?.name ?? ''}…` : `检测到 ${known.filter((item) => item.version).length} 个智能体，${known.filter((item) => item.version && !item.attached).length} 个可接入。`}</p>
            <Button size="sm" variant="ghost" disabled={scanning || !host} onClick={scan}>重新扫描</Button>
          </div>
          {!scanning ? <ul className="aha-scan-list" aria-label="扫描结果">
            {known.map((item) => {
              const disabled = !item.version || item.attached
              return (
                <li key={item.name}><label className={disabled ? 'is-disabled' : undefined}>
                  <input type="checkbox" disabled={disabled} checked={!disabled && selected.includes(item.name)}
                    onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.name] : current.filter((name) => name !== item.name))} />
                  <strong>{item.name}</strong><span>{item.attached ? '已接入' : item.version || '未安装'} · {item.detail}</span>
                </label></li>
              )
            })}
          </ul> : null}
          <div className="aha-dialog-actions">
            <Button onClick={() => { setScanning(false); setStep(1) }}>上一步</Button>
            <Button variant="primary" disabled={scanning || !chosen.length} onClick={() => setStep(3)}>下一步</Button>
          </div>
        </>
      ) : null}
      {step === 3 ? (
        <form className="aha-form" onSubmit={(event) => {
          event.preventDefault()
          if (!host || !chosen.length) return
          const missing = chosen.find((item) => !(drafts[item.name] ?? { name: item.name }).name.trim())
          if (missing) {
            setError(`请输入 ${missing.name} 的名称。`)
            const field = event.currentTarget.elements.namedItem(`name-${missing.name}`)
            if (field instanceof HTMLInputElement) field.focus()
            return
          }
          const slugs = state.agents.map((item) => item.slug)
          const agents = chosen.map((item) => {
            const draft = drafts[item.name] ?? { name: item.name, description: '' }
            const agent = makeCustomAgent(draft.name, draft.description, slugs, { aiProvider: item.provider })
            slugs.push(agent.slug)
            return { ...agent, source: 'external' as const, role: item.role, deviceId: host.id, externalProvider: item.name, version: item.version }
          })
          agents.forEach((agent) => dispatch({ type: 'create-agent', agent }))
          dispatch({ type: 'toast', message: `已接入 ${agents.length} 个外部智能体。` })
        }}>
          {chosen.map((item) => {
            const draft = drafts[item.name] ?? { name: item.name, description: '' }
            return (
              <fieldset key={item.name} className="aha-fieldset">
                <legend className="aha-fieldset-legend">{item.name} · {item.version}</legend>
                <Field label="名称">
                  <TextInput name={`name-${item.name}`} value={draft.name} maxLength={36} onChange={(event) => editDraft(item.name, { name: event.target.value })} />
                </Field>
                <Field label="描述（可选）">
                  <TextArea value={draft.description} maxLength={240} rows={2}
                    onChange={(event) => editDraft(item.name, { description: event.target.value })} />
                </Field>
              </fieldset>
            )
          })}
          <p className="aha-muted">运行于 {host?.name}</p>
          {error ? <p className="aha-field-error" role="alert">{error}</p> : null}
          <div className="aha-dialog-actions">
            <Button onClick={() => { setError(null); setStep(2) }}>上一步</Button>
            <Button variant="primary" type="submit" disabled={!chosen.length}>{chosen.length === 1 ? `接入 ${chosen[0].name}` : `接入 ${chosen.length} 个智能体`}</Button>
          </div>
        </form>
      ) : null}
    </div>
  )
}

function parseHostAddress(value: string) {
  try { return new URL(value.trim()).href } catch { return null }
}

function RemoteHostDialog() {
  const { state, dispatch } = useWorkspace()
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [error, setError] = useState<{ field: 'name' | 'address'; text: string } | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const addressRef = useRef<HTMLInputElement>(null)
  useEffect(() => { nameRef.current?.focus() }, [])

  return (
    <Dialog open title="新增远程主机" onClose={() => dispatch({ type: 'set-dialog', dialog: null })}>
      <form className="aha-form" onSubmit={(event) => {
        event.preventDefault()
        const title = name.trim()
        const nameError = !title ? '请填写主机名称。' : state.hosts.some((item) => item.name.toLowerCase() === title.toLowerCase()) ? '已有同名主机。' : null
        if (nameError) {
          setError({ field: 'name', text: nameError })
          nameRef.current?.focus()
          return
        }
        const normalized = parseHostAddress(address)
        const addressError = validateHostAddress(address) ?? (!normalized ? '请使用有效的 HTTP 或 HTTPS 地址。'
          : state.hosts.some((item) => parseHostAddress(item.hostAddress) === normalized) ? '这个地址已经添加过了。' : null)
        if (addressError) {
          setError({ field: 'address', text: addressError })
          addressRef.current?.focus()
          return
        }
        dispatch({
          type: 'add-host',
          host: {
            id: uid('host'),
            name: title,
            hostAddress: address.trim(),
            connectionState: 'simulated',
            remoteReconnect: state.prefs.remoteReconnect ?? true,
          },
        })
      }}>
        <Field label="主机名称" error={error?.field === 'name' ? error.text : undefined}>
          <TextInput ref={nameRef} value={name} maxLength={40} placeholder="例如 构建主机"
            onChange={(event) => { setName(event.target.value); setError(null) }} />
        </Field>
        <Field label="连接地址" error={error?.field === 'address' ? error.text : undefined}>
          <TextInput ref={addressRef} value={address} maxLength={240} placeholder="https://build.example.com:8080" inputMode="url"
            autoComplete="off" spellCheck={false} onChange={(event) => { setAddress(event.target.value); setError(null) }} />
        </Field>
        <div className="aha-dialog-actions">
          <Button onClick={() => dispatch({ type: 'set-dialog', dialog: null })}>取消</Button>
          <Button variant="primary" type="submit">添加并连接</Button>
        </div>
      </form>
    </Dialog>
  )
}

function DeleteAgentDialog({ agentId }: { agentId: string }) {
  const { state, dispatch } = useWorkspace()
  const agent = state.agents.find((item) => item.id === agentId)
  return (
    <Dialog open title="删除助理" onClose={() => dispatch({ type: 'set-dialog', dialog: null })} width="sm">
      <p className="aha-dialog-copy">确定删除「{agent?.name}」吗？历史记录和任务记录会保留。</p>
      <div className="aha-dialog-actions">
        <Button onClick={() => dispatch({ type: 'set-dialog', dialog: null })}>取消</Button>
        <Button variant="danger" onClick={() => dispatch({ type: 'delete-agent', agentId })}>
          删除
        </Button>
      </div>
    </Dialog>
  )
}
