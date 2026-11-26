import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HOST_ID, PROVIDERS, PROVIDER_MODELS, YOU_ID } from '../data'
import { IconChevronDown, IconEye, IconEyeOff, IconNetwork, IconPin, IconPlus } from '../icons'
import { SETTINGS_SECTIONS } from '../settings-sections'
import { useWorkspace } from '../store'
import type { Agent, Discussion } from '../types'
import { Avatar, Badge, Button, TextInput } from '../ui'
import './settings-parity.css'

const DEFAULT_OPEN = ['providers']

export function SettingsView() {
  const { state, dispatch } = useWorkspace()
  const assistantSummary = useRef<HTMLElement>(null)
  const invitationId = state.inviteDiscussionId
  const [collapsedInvitation, setCollapsedInvitation] = useState<string | null>(null)
  const opened = state.prefs.settingsOpenSections ?? DEFAULT_OPEN

  useEffect(() => {
    if (invitationId) {
      assistantSummary.current?.scrollIntoView({ block: 'nearest' })
      assistantSummary.current?.focus({ preventScroll: true })
    }
  }, [invitationId])

  const panels: Record<(typeof SETTINGS_SECTIONS)[number]['id'], ReactNode> = {
    assistants: <AgentsGroup />,
    providers: <ProvidersGroup />,
    remote: <HostsGroup />,
    voice: <VoiceGroup />,
    git: <GitGroup />,
    shortcuts: <ShortcutGroup />,
    notifications: <NoticeGroup />,
  }

  return (
    <section className="aha-page aha-settings-parity" aria-label="基础设置">
      <h1>设置</h1>
      <div className="aha-settings-accordions">
        {SETTINGS_SECTIONS.map(({ id, title, icon: Icon }) => {
          const revealingInvitation = id === 'assistants' && invitationId && collapsedInvitation !== invitationId
          const open = Boolean(revealingInvitation || opened.includes(id))
          return (
            <details key={id} className="aha-settings-accordion" open={open}>
              <summary
                ref={id === 'assistants' ? assistantSummary : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  if (revealingInvitation) setCollapsedInvitation(invitationId)
                  const next = open ? opened.filter((section) => section !== id) : [...opened, id]
                  dispatch({ type: 'set-prefs', patch: { settingsOpenSections: next } })
                }}
              >
                <Icon size={17} />
                <span>{title}</span>
                <IconChevronDown size={16} />
              </summary>
              <div className="aha-settings-accordion-content">{panels[id]}</div>
            </details>
          )
        })}
      </div>
    </section>
  )
}

function AgentsGroup() {
  const { state, dispatch, openDiscussion } = useWorkspace()
  const [expanded, setExpanded] = useState(false)
  const discussion = state.discussions.find((item) => item.id === state.inviteDiscussionId)
  const inventory = state.agents.filter((agent) => agent.id !== HOST_ID && agent.id !== YOU_ID)
  const pinned = inventory.filter((agent) => agent.pinned)
  const contextual = inventory.filter((agent) => !agent.pinned && discussion && agent.projectId === discussion.projectId)
  const remaining = inventory.filter((agent) => !agent.pinned && !contextual.includes(agent))
  let visibleSlots = expanded ? inventory.length : 5

  return (
    <div className="aha-settings-library">
      <div className="aha-settings-library-head">
        {discussion ? <p className="aha-muted">{discussion.title}</p> : null}
        <div className="aha-settings-actions">
          {discussion ? <Button size="sm" onClick={() => openDiscussion(discussion.id)}>返回讨论</Button> : null}
          <Button size="sm" onClick={() => dispatch({ type: 'set-dialog', dialog: { type: 'new-agent' } })}>
            <IconPlus size={14} /> 新建智能体
          </Button>
        </div>
      </div>
      <div id="aha-settings-assistant-list" className="aha-settings-list">
        {([
          { label: '已置顶', agents: pinned },
          { label: `当前讨论项目 · ${state.projects.find((item) => item.id === discussion?.projectId)?.name ?? ''}`, agents: contextual },
          { label: contextual.length ? '其他助理' : '工作区助理', agents: remaining },
        ]).map(({ label, agents }) => {
          const visible = agents.slice(0, visibleSlots)
          visibleSlots -= visible.length
          return visible.length ? (
            <section key={label} className="aha-settings-agent-group" aria-label={label}>
              <h3>{label}</h3>
              <ul className="aha-agent-list">
                {visible.map((agent) => <AgentRow key={agent.id} agent={agent} discussion={discussion} />)}
              </ul>
            </section>
          ) : null
        })}
        {!inventory.length ? <p className="aha-muted">暂无智能体助理</p> : null}
      </div>
      {inventory.length > 5 ? (
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={expanded}
          aria-controls="aha-settings-assistant-list"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? '收起' : `展开更多（${inventory.length - 5}）`}
        </Button>
      ) : null}
    </div>
  )
}

function AgentRow({ agent, discussion }: { agent: Agent; discussion?: Discussion }) {
  const { state, dispatch, project } = useWorkspace()
  const joined = discussion?.participantIds.includes(agent.id)
  const tasks = state.tasks.filter((item) => item.ownerAgentId === agent.id)
  const working = tasks.filter((item) => item.status === 'doing')
  const canDelete = !tasks.some((item) => item.status !== 'done') &&
    !state.discussions.some((item) => item.participantIds.includes(agent.id))
  const device = state.devices.find((item) => item.id === agent.deviceId)
  const invitable = discussion && !joined && (!agent.projectId || agent.projectId === discussion.projectId)
  const origin = agent.source === 'external'
    ? [agent.externalProvider ?? '外部接入', agent.version]
    : [agent.source === 'custom' ? '手动创建' : project(agent.projectId)?.name ?? '工作区共享']
  const meta = [...origin, device?.name, agent.aiProvider, agent.aiModel, agent.slug ? `@${agent.slug}` : undefined]

  return (
    <li className="aha-agent-row">
      <Avatar agent={agent} />
      <div className="aha-agent-copy">
        <div className="aha-settings-agent-head">
          <h4>{agent.name}</h4>
          {agent.role ? <span className="aha-muted">{agent.role}</span> : null}
          <Badge tone={joined ? 'success' : working.length ? 'soft' : 'neutral'}>
            {joined ? '已加入讨论' : working.length ? '正在工作' : '可用'}
          </Badge>
        </div>
        <p className="aha-muted">{meta.filter(Boolean).join(' · ')}</p>
        {agent.description ? <p>{agent.description}</p> : null}
        {working.length ? <p className="aha-muted">进行中 · {working.map((item) => item.name).join('、')}</p> : null}
      </div>
      <div className="aha-agent-actions">
        {invitable ? (
          <Button size="sm" variant="primary" aria-label={`邀请${agent.name}参加`}
            onClick={() => dispatch({ type: 'invite-agent', discussionId: discussion.id, agentId: agent.id })}>
            邀请参加
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" icon aria-label={`${agent.pinned ? '取消置顶' : '置顶'}${agent.name}`}
          aria-pressed={agent.pinned} onClick={() => dispatch({ type: 'pin-agent', agentId: agent.id, pinned: !agent.pinned })}>
          <IconPin size={14} />
        </Button>
        <Button size="sm" aria-label={`编辑${agent.name}`} onClick={() => dispatch({ type: 'set-dialog', dialog: { type: 'edit-agent', agentId: agent.id } })}>
          编辑
        </Button>
        <Button size="sm" variant="ghost" aria-label={`删除${agent.name}`} disabled={!canDelete}
          onClick={() => dispatch({ type: 'set-dialog', dialog: { type: 'confirm-delete-agent', agentId: agent.id } })}>
          删除
        </Button>
      </div>
    </li>
  )
}

function SettingRow({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="aha-setting-row">
      <div className="aha-setting-label">
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
        {hint ? <small>{hint}</small> : null}
      </div>
      {children}
    </div>
  )
}

function ProvidersGroup() {
  const { state, dispatch } = useWorkspace()
  const provider = state.prefs.defaultProvider
  const models = PROVIDER_MODELS[provider] ?? PROVIDER_MODELS.Anthropic
  const [model, setModel] = useState(models[0])
  const [apiKey, setApiKey] = useState('')
  const [proxy, setProxy] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [result, setResult] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  function selectProvider(next: string) {
    dispatch({ type: 'set-prefs', patch: { defaultProvider: next } })
    setModel(PROVIDER_MODELS[next][0])
    setApiKey('')
    setProxy('')
    setShowKey(false)
    setResult(null)
  }

  function check() {
    if (!apiKey.trim()) {
      setResult({ kind: 'error', text: '请先输入示例 API Key。' })
      return
    }
    if (proxy.trim() && !validProxy(proxy.trim())) {
      setResult({ kind: 'error', text: '请输入有效的 http:// 或 https:// 代理地址。' })
      return
    }
    setResult({ kind: 'success', text: '参数格式通过 · 模拟连接成功' })
  }

  return (
    <form className="aha-settings-form" autoComplete="off" onSubmit={(event) => { event.preventDefault(); check() }}>
      <SettingRow label="服务商" htmlFor="aha-settings-provider">
        <select id="aha-settings-provider" className="aha-input" value={provider} onChange={(event) => selectProvider(event.target.value)}>
          {PROVIDERS.map((item) => <option key={item}>{item}</option>)}
        </select>
      </SettingRow>
      <SettingRow label="API Key" htmlFor="aha-settings-key" hint="请输入用于演示的示例密钥">
        <div className="aha-settings-field-actions">
          <TextInput id="aha-settings-key" type={showKey ? 'text' : 'password'} maxLength={300} spellCheck={false}
            value={apiKey} placeholder={`${provider} API Key`} onChange={(event) => { setApiKey(event.target.value); setResult(null) }} />
          <Button size="sm" variant="ghost" icon aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
            aria-pressed={showKey} onClick={() => setShowKey((value) => !value)}>
            {showKey ? <IconEyeOff size={16} /> : <IconEye size={16} />}
          </Button>
        </div>
      </SettingRow>
      <SettingRow label="API 代理地址" htmlFor="aha-settings-proxy" hint="选填，须以 http:// 或 https:// 开头">
        <TextInput id="aha-settings-proxy" inputMode="url" maxLength={300} spellCheck={false}
          value={proxy} placeholder={provider === 'Anthropic' ? 'https://api.anthropic.com' : 'https://proxy.example.com'}
          onChange={(event) => { setProxy(event.target.value); setResult(null) }} />
      </SettingRow>
      <SettingRow label="连通性检查" htmlFor="aha-settings-check-model" hint="选择示例模型，检查配置格式">
        <div className="aha-settings-field-actions">
          <select id="aha-settings-check-model" className="aha-input" aria-label="连通性检查模型" value={model}
            onChange={(event) => { setModel(event.target.value); setResult(null) }}>
            {models.map((item) => <option key={item}>{item}</option>)}
          </select>
          <Button size="sm" type="submit">检查</Button>
        </div>
      </SettingRow>
      {result ? <p className={result.kind === 'success' ? 'aha-ok' : 'aha-field-error'} role="status">{result.text}</p> : null}
      <p className="aha-muted">模拟连通性检查 · 请使用示例参数</p>
    </form>
  )
}

function validProxy(value: string) {
  if (!/^https?:\/\//i.test(value)) return false
  try {
    return Boolean(new URL(value).hostname)
  } catch {
    return false
  }
}

function HostsGroup() {
  const { state, dispatch } = useWorkspace()
  const connected = state.hosts.filter((host) => host.connectionState !== 'offline')
  return (
    <section className="aha-settings-list" aria-label="已连接的主机">
      <div className="aha-settings-library-head">
        <div><h3>已连接的主机</h3><p className="aha-muted">通过 AhaStation 访问远程设备</p></div>
        <Button size="sm" onClick={() => dispatch({ type: 'set-dialog', dialog: { type: 'remote-host' } })}>
          <IconPlus size={14} /> 新增主机
        </Button>
      </div>
      <ul className="aha-settings-host-list">
        {connected.map((host) => (
          <li key={host.id} className="aha-settings-host">
            <IconNetwork size={18} />
            <div><strong>{host.name}</strong><p className="aha-muted">{host.hostAddress}</p></div>
            <Badge tone="success">{host.connectionState === 'simulated' ? '已连接 · 模拟' : '已连接'}</Badge>
          </li>
        ))}
      </ul>
      {!connected.length ? <p className="aha-muted">暂无已连接主机</p> : null}
      <SettingRow label="断线后自动重连" htmlFor="aha-settings-reconnect">
        <input id="aha-settings-reconnect" type="checkbox" checked={state.prefs.remoteReconnect ?? true}
          onChange={(event) => dispatch({ type: 'set-prefs', patch: { remoteReconnect: event.target.checked } })} />
      </SettingRow>
    </section>
  )
}

function VoiceGroup() {
  const { state, dispatch } = useWorkspace()
  return (
    <div className="aha-settings-form">
      <SettingRow label="输入设备" htmlFor="aha-settings-input-device">
        <select id="aha-settings-input-device" className="aha-input" value={state.prefs.inputDevice}
          onChange={(event) => dispatch({ type: 'set-prefs', patch: { inputDevice: event.target.value === 'handheld' ? 'handheld' : 'system' } })}>
          <option value="system">系统默认麦克风</option>
          <option value="handheld">AhaStation 掌机</option>
        </select>
      </SettingRow>
      <SettingRow label="语音输入方式" htmlFor="aha-settings-input-mode">
        <select id="aha-settings-input-mode" className="aha-input" value={state.prefs.voiceInput}
          onChange={(event) => dispatch({ type: 'set-prefs', patch: { voiceInput: event.target.value === 'continuous' ? 'continuous' : 'push' } })}>
          <option value="push">按键说话</option>
          <option value="continuous">连续对话</option>
        </select>
      </SettingRow>
    </div>
  )
}

function GitGroup() {
  const { state, dispatch } = useWorkspace()
  return (
    <div className="aha-settings-form">
      <SettingRow label="默认基准分支" htmlFor="aha-settings-default-branch">
        <TextInput id="aha-settings-default-branch" maxLength={80} value={state.prefs.defaultBranch}
          onChange={(event) => dispatch({ type: 'set-prefs', patch: { defaultBranch: event.target.value } })} />
      </SettingRow>
      <SettingRow label="代码任务隔离"><small className="aha-muted">每个任务使用独立工作树</small></SettingRow>
    </div>
  )
}

function ShortcutGroup() {
  const { state, dispatch } = useWorkspace()
  return (
    <div className="aha-settings-form">
      <SettingRow label="新建讨论" htmlFor="aha-settings-discussion-key">
        <select id="aha-settings-discussion-key" className="aha-input" value={state.prefs.newDiscussionKey}
          onChange={(event) => dispatch({ type: 'set-prefs', patch: { newDiscussionKey: event.target.value === 'alt-cmd-n' ? 'alt-cmd-n' : 'shift-cmd-n' } })}>
          <option value="shift-cmd-n">⇧ ⌘ N</option>
          <option value="alt-cmd-n">⌥ ⌘ N</option>
        </select>
      </SettingRow>
      <SettingRow label="语音输入" htmlFor="aha-settings-voice-key">
        <select id="aha-settings-voice-key" className="aha-input" value={state.prefs.voiceKey}
          onChange={(event) => dispatch({ type: 'set-prefs', patch: { voiceKey: event.target.value === 'alt-space' ? 'alt-space' : 'space' } })}>
          <option value="space">Space</option>
          <option value="alt-space">⌥ Space</option>
        </select>
      </SettingRow>
    </div>
  )
}

function NoticeGroup() {
  const { state, dispatch } = useWorkspace()
  return (
    <div className="aha-settings-form">
      <SettingRow label="审批与授权请求" htmlFor="aha-settings-approval-notice">
        <input id="aha-settings-approval-notice" type="checkbox" checked={state.prefs.approvalNotifications}
          onChange={(event) => dispatch({ type: 'set-prefs', patch: { approvalNotifications: event.target.checked } })} />
      </SettingRow>
      <SettingRow label="任务进展通知" htmlFor="aha-settings-task-notice">
        <input id="aha-settings-task-notice" type="checkbox" checked={state.prefs.taskNotifications}
          onChange={(event) => dispatch({ type: 'set-prefs', patch: { taskNotifications: event.target.checked } })} />
      </SettingRow>
    </div>
  )
}
