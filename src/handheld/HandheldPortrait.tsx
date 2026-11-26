import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { PuzzleCompanion } from '../components/PuzzleCompanion'
import { IconChevronLeft, IconChevronRight, IconKeyboard, IconMic, IconPlus } from '../icons'
import { formatWait } from '../lib'
import { useWorkspace } from '../store'
import { TASK_STATUS_LABEL, type Task } from '../types'
import { HandheldBoard, HandheldDiscussion, HandheldProjects, ensureHandheldDiscussion, sendHandheldDiscussionText } from './HandheldProjects'
import { HandheldTask } from './HandheldTask'
import { PortraitApprovalStack, PortraitDialog, PortraitMessage } from './PortraitUI'
import { PortraitAssistantHeader, PortraitConversation, PortraitReply, type StreamingReply } from './PortraitConversation'
import { PortraitKeyboard } from './PortraitKeyboard'
import './handheld-portrait.css'

type View = { kind: 'home' | 'projects' } | { kind: 'board' | 'task'; id: string } | { kind: 'discussion'; id: string; taskId?: string }
type Entry = { key: number; view: View; trigger?: HTMLElement }
type Capture = { view: View; transcript: string; listening: boolean }
type Reply = StreamingReply & { taskId?: string }

const MODEL_QUOTAS = [
  { model: 'Claude', remaining: 12, color: 'var(--aha-data-aqua)' },
  { model: 'GLM', remaining: 48, color: 'var(--aha-blue-300)' },
  { model: 'GPT', remaining: 65, color: 'var(--aha-blue-400)' },
  { model: 'Grok', remaining: 16, color: 'var(--aha-spectrum-white)' },
  { model: 'GML', remaining: 89, color: 'var(--aha-aqua)' },
]

function voiceSample(view: View) {
  if (view.kind === 'task') return '汇报一下这个任务的进展。'
  if (view.kind === 'discussion' || view.kind === 'board') return '我们先确认这个项目的下一步和验收要求。'
  return '现在有哪些事项需要我审批？'
}

function VoiceKey({ pressed, disabled, onStart, onRelease }: {
  pressed: boolean
  disabled: boolean
  onStart: (trigger: HTMLButtonElement) => void
  onRelease: () => void
}) {
  const held = useRef<number | 'keyboard' | null>(null)
  const isVoiceKey = (event: KeyboardEvent<HTMLButtonElement>) => event.key === ' ' || event.key === 'Enter'
  const release = (id: number | 'keyboard') => {
    if (held.current !== id) return
    held.current = null
    onRelease()
  }
  return (
    <button
      type="button"
      className="hhp-voice-key"
      data-hhp-noswipe
      aria-label="按住说话"
      aria-disabled={disabled}
      aria-pressed={pressed}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        if (disabled || !event.isPrimary || event.button !== 0 || held.current !== null) return
        held.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        onStart(event.currentTarget)
      }}
      onPointerUp={(event) => release(event.pointerId)}
      onPointerCancel={(event) => release(event.pointerId)}
      onLostPointerCapture={(event) => release(event.pointerId)}
      onKeyDown={(event) => {
        if (!isVoiceKey(event)) return
        event.preventDefault()
        if (disabled || event.repeat || held.current !== null) return
        held.current = 'keyboard'
        onStart(event.currentTarget)
      }}
      onKeyUp={(event) => {
        if (!isVoiceKey(event)) return
        event.preventDefault()
        release('keyboard')
      }}
      onBlur={() => release('keyboard')}
    >
      <IconMic size={17} />
      <span>按住说话</span>
    </button>
  )
}

function VoicePreview({ capture, recipient, onCancel, onSend }: {
  capture: Capture
  recipient: string
  onCancel: () => void
  onSend: () => void
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!capture.listening) cancelRef.current?.focus()
  }, [capture.listening])
  return (
    <section className="hhp-voice-preview" data-hhp-noswipe aria-label="语音转写">
      <div className="hhp-voice-preview-head">
        <strong role="status">{capture.listening ? '我在听，请说' : '转写待发送'}</strong>
        {capture.listening && <span className="hhp-voice-wave" aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6].map((bar) => (
          <i key={bar} style={{ animationDelay: `${bar * 65}ms` }} />
        ))}</span>}
        <span className="hhp-muted">模拟转写</span>
      </div>
      <p className="hhp-voice-recipient">发送给 {recipient}</p>
      <p className="hhp-voice-text">{capture.transcript || (capture.listening ? '请开始说话…' : '没有可发送的转写。请取消后重新录音。')}</p>
      {!capture.listening && <div className="hhp-dialog-actions">
        <button type="button" ref={cancelRef} className="hhp-button" onClick={onCancel}>取消</button>
        <button type="button" className="hhp-button is-primary" onClick={onSend} disabled={!capture.transcript.trim()}>发送</button>
      </div>}
    </section>
  )
}

export function HandheldPortrait() {
  const workspace = useWorkspace()
  const { state, dispatch, pendingOf, project, task, agentName } = workspace
  const [stack, setStack] = useState<Entry[]>([{ key: 0, view: { kind: 'home' } }])
  const [expanded, setExpanded] = useState(false)
  const [keyboardOpen, setKeyboardOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [creatingProject, setCreatingProject] = useState(false)
  const [approvalId, setApprovalId] = useState<string | null>(null)
  const [strategy, setStrategy] = useState('')
  const [capture, setCapture] = useState<Capture | null>(null)
  const [reply, setReply] = useState<Reply | null>(null)
  const nextKey = useRef(1)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const approvalSection = useRef<HTMLElement>(null)
  const previousLead = useRef<string | undefined>(undefined)
  const keyboardToggleRef = useRef<HTMLButtonElement>(null)
  const captureTrigger = useRef<HTMLButtonElement | null>(null)
  const gesture = useRef<{ id: number; x: number; y: number; locked: boolean } | null>(null)
  const suppressClick = useRef(false)
  const timers = useRef<number[]>([])
  const active = stack[stack.length - 1]
  const view = active.view
  const onHome = view.kind === 'home'
  const activeTask = view.kind === 'task' ? task(view.id) : undefined
  const inlineCapture = Boolean(capture) && (onHome || Boolean(activeTask))
  const homeCapture = Boolean(capture) && onHome
  const captureState = capture?.listening ? '我在听，请说' : '转写待发送'
  const queue = pendingOf()
  const processed = state.approvals.filter((item) => item.status !== 'pending')
  const latestResolution = state.events.findLast((event) => event.type === 'approval' && event.approvalId)
  const lead = queue[0] ?? processed.find((item) => item.id === latestResolution?.approvalId) ?? processed.at(-1)
  const remaining = state.approvals.filter((item) => item.id !== lead?.id)
  const reviewable = state.tasks.filter((item) => item.status === 'review' && !queue.some((approval) => approval.taskId === item.id))
  const selectedApproval = state.approvals.find((item) => item.id === approvalId && item.status === 'pending')
  const hostMessages = state.messages.filter((message) => message.channelType === 'host' && message.channelId === 'host' && !message.projectId)
  const latestReply = hostMessages.some((message) => message.role === 'you') ? hostMessages.findLast((message) => message.role === 'host') : undefined
  const homeReply = reply && !reply.taskId ? reply : null
  const liveMessageId = homeReply ? hostMessages.findLast((message) => message.role === 'you')?.id : latestReply?.id
  const history = historyOpen ? hostMessages.filter((message) => message.id !== liveMessageId) : []
  const projectNames = [...new Set(queue.map((item) => project(task(item.taskId)?.projectId)?.name).filter(Boolean))]
  const urgentTask = task(queue[0]?.taskId)
  const priority = urgentTask && queue[0]?.blocked
    ? `「${urgentTask.name}」已阻塞${formatWait(queue[0].requestedAt).replace(/^已等待/u, '')}，建议先处理。`
    : urgentTask ? `「${urgentTask.name}」需要你确认。` : ''
  const briefing = queue.length
    ? `${projectNames.join('、')}有 ${queue.length} 项待审批。${priority}`
    : reviewable.length
      ? `审批事项已处理。还有 ${reviewable.length} 项交付待验收，可以直接查看任务。`
      : `目前有 ${state.tasks.filter((item) => item.status === 'doing').length} 项任务在推进。`
  const accepted = state.events.findLast((event) => event.type === 'acceptance' && event.text.startsWith('已通过'))
  const acceptedProject = project(task(accepted?.taskId)?.projectId)
  const acceptedCount = acceptedProject ? state.tasks.filter((item) => item.projectId === acceptedProject.id && item.status === 'done' &&
    state.events.some((event) => event.taskId === item.id && event.type === 'acceptance' && event.text.startsWith('已通过'))).length : 0
  const brief = `${queue.length} 条待审批，${acceptedCount ? `${acceptedProject?.name} ${acceptedCount} 项已验收` : '暂无已验收交付'}`

  function jumpToApproval() {
    const card = approvalSection.current?.querySelector<HTMLElement>('[data-pending-approval]')
    card?.scrollIntoView({ block: 'start' })
    card?.querySelector<HTMLElement>('.hhp-approval-task')?.focus({ preventScroll: true })
  }

  useEffect(() => () => timers.current.forEach(window.clearTimeout), [])
  useEffect(() => {
    const old = previousLead.current
    previousLead.current = lead?.id
    if (onHome && old && old !== lead?.id && state.approvals.some((item) => item.id === old && item.status !== 'pending')) {
      const relevant = approvalSection.current?.querySelector<HTMLElement>('.hhp-approval-task')
      window.requestAnimationFrame(() => relevant?.focus({ preventScroll: true }))
    }
  }, [onHome, lead?.id, state.approvals])
  useEffect(() => {
    if (!capture?.listening) return
    const sample = voiceSample(capture.view)
    let length = 0
    const timer = window.setInterval(() => {
      length += 1
      setCapture((current) => current?.listening ? { ...current, transcript: sample.slice(0, length) } : current)
      if (length >= sample.length) window.clearInterval(timer)
    }, 75)
    return () => window.clearInterval(timer)
  }, [capture?.listening, capture?.view])

  const push = (next: View, opener?: HTMLElement) => {
    if (capture) return
    const trigger = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : undefined)
    const entry = { key: nextKey.current++, view: next, trigger }
    setKeyboardOpen(false)
    setStack((current) => [...current, entry])
    window.requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }))
  }
  const back = () => {
    if (stack.length <= 1) return
    const trigger = active.trigger
    setKeyboardOpen(false)
    setStack((current) => current.slice(0, -1))
    window.requestAnimationFrame(() => {
      if (trigger?.isConnected && !trigger.closest('[hidden]')) trigger.focus({ preventScroll: true })
      else headingRef.current?.focus({ preventScroll: true })
    })
  }
  const openProjects = () => push({ kind: 'projects' })
  const openTask = (id: string) => push({ kind: 'task', id })
  const discussTask = (item: Task) => {
    const context = project(item.projectId)
    if (!context) return
    ensureHandheldDiscussion(workspace, context, item)
    push({ kind: 'discussion', id: context.id, taskId: item.id })
  }
  const jumpToRelated = () => {
    const section = document.querySelector<HTMLElement>('.hhp-scroll:not([hidden]) .hhp-task-related-section')
    section?.scrollIntoView({ block: 'start' })
    section?.focus({ preventScroll: true })
  }
  const showApproval = (id: string) => {
    setStrategy('')
    setApprovalId(id)
  }
  const scrollConversationToTop = () => {
    pagesRef.current?.querySelector<HTMLElement>('main:not([hidden])')?.scrollTo({ top: 0 })
  }
  const startCapture = (trigger: HTMLButtonElement) => {
    if (capture || reply) return
    if (onHome || activeTask) scrollConversationToTop()
    captureTrigger.current = trigger
    setCapture({ view, listening: true, transcript: '' })
  }
  const releaseCapture = () => setCapture((current) => current?.listening
    ? { ...current, transcript: voiceSample(current.view), listening: false }
    : current)
  const closeCapture = (restoreFocus: boolean) => {
    const trigger = captureTrigger.current
    captureTrigger.current = null
    setCapture(null)
    if (restoreFocus && trigger) window.requestAnimationFrame(() => trigger.focus({ preventScroll: true }))
  }
  const cancelCapture = () => closeCapture(true)

  const streamReply = (text: string, answer: string, publish: () => void, taskId?: string) => {
    setReply({ user: text, text: '', fading: false, taskId })
    let length = 0
    const stream = () => {
      length = Math.min(answer.length, length + 3)
      setReply((current) => current && { ...current, text: answer.slice(0, length) })
      if (length < answer.length) {
        timers.current.push(window.setTimeout(stream, 30))
      }
    }
    const finish = () => {
      timers.current = []
      publish()
      setReply(null)
    }
    timers.current.push(window.setTimeout(() => {
      stream()
      timers.current.push(window.setTimeout(() => setReply((current) => current && { ...current, fading: true }), 170))
      timers.current.push(window.setTimeout(finish, Math.max(570, Math.ceil(answer.length / 3) * 30 + 20)))
    }, 640))
  }
  const sendHome = (text: string, fromVoice = false) => {
    if (reply || !text.trim()) return
    const answer = /进展|进度|审批|汇报|状态/u.test(text)
      ? briefing : '收到了。你可以让我汇报项目进展，也可以到全部项目继续讨论。'
    dispatch({ type: 'send-message', channelType: 'host', channelId: 'host', text, preserveDraft: fromVoice })
    if (!fromVoice) scrollConversationToTop()
    const publish = () => dispatch({ type: 'host-reply', text: answer })
    if (fromVoice) streamReply(text, answer, publish)
    else publish()
  }
  const sendTask = (item: Task, value: string, fromVoice = false) => {
    const text = value.trim()
    if (reply || !text) return
    const answer = /进展|进度|审批|汇报|状态/u.test(text)
      ? item.latestUpdate || `当前任务状态为${TASK_STATUS_LABEL[item.status]}。`
      : '收到。我会把这条反馈记录在任务里，并在这里更新进展。'
    dispatch({ type: 'send-message', channelType: 'task', channelId: item.id, text, preserveDraft: fromVoice })
    scrollConversationToTop()
    const publish = () => dispatch({
      type: 'send-message', channelType: 'task', channelId: item.id, text: answer, authorId: item.ownerAgentId, role: 'agent',
    })
    if (fromVoice) streamReply(text, answer, publish, item.id)
    else publish()
  }
  const sendCapture = () => {
    if (!capture?.transcript.trim() || capture.listening) return
    const { view: origin, transcript } = capture
    closeCapture(origin.kind !== 'projects' && origin.kind !== 'board')
    if (origin.kind === 'task') {
      const item = task(origin.id)
      if (item) sendTask(item, transcript, true)
    } else if (origin.kind === 'board' || origin.kind === 'discussion') {
      if (origin.kind === 'board') back()
      sendHandheldDiscussionText(workspace, origin.id, transcript, true, origin.kind === 'discussion' ? origin.taskId : undefined)
    } else {
      if (origin.kind === 'projects') back()
      sendHome(transcript, true)
    }
  }

  const canSwipe = () => !capture && !document.querySelector('dialog[open], [aria-modal="true"]')
  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    suppressClick.current = false
    if (!canSwipe() || !event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest('input, textarea, select, a, [data-hhp-noswipe]')) return
    if (event.pointerType === 'mouse' && (event.target as HTMLElement).closest('p, time, pre')) return
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, locked: false }
  }
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = gesture.current
    if (!start || start.id !== event.pointerId || start.locked) return
    const dx = Math.abs(event.clientX - start.x)
    const dy = Math.abs(event.clientY - start.y)
    if (dy > 12 && dy > dx) gesture.current = null
    if (dx >= 16 && dx >= dy * 1.45) {
      start.locked = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
  }
  const pointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = gesture.current
    gesture.current = null
    if (!start || start.id !== event.pointerId || !canSwipe()) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.45 || window.getSelection()?.toString()) return
    suppressClick.current = true
    window.setTimeout(() => { suppressClick.current = false }, 0)
    if (dx > 0 && onHome) openProjects()
    if (dx < 0 && !onHome) back()
  }

  const voiceKeyProps = {
    disabled: Boolean(capture || reply),
    onStart: startCapture,
    onRelease: releaseCapture,
  }
  const closeKeyboard = () => {
    setKeyboardOpen(false)
    window.requestAnimationFrame(() => keyboardToggleRef.current?.focus({ preventScroll: true }))
  }
  const toggleKeyboard = () => keyboardOpen ? closeKeyboard() : setKeyboardOpen(true)
  const keyboardLabel = keyboardOpen ? '收起键盘' : '打开键盘'
  const keyboardVisible = keyboardOpen && !capture
  const recipient = capture?.view.kind === 'task'
    ? agentName(task(capture.view.id)?.ownerAgentId ?? '') || '任务负责人'
    : capture?.view.kind === 'discussion' || capture?.view.kind === 'board'
      ? capture.view.kind === 'discussion' && capture.view.taskId ? '任务讨论' : `${project(capture.view.id)?.name ?? '当前项目'}讨论`
      : 'Aha 助理'
  const preview = capture && <VoicePreview capture={capture} recipient={recipient} onCancel={cancelCapture} onSend={sendCapture} />
  const title = view.kind === 'home' ? 'AhaStation' : view.kind === 'projects' ? '全部项目'
    : view.kind === 'task' ? task(view.id)?.name ?? '任务详情' : view.kind === 'discussion' ? view.taskId ? '任务讨论' : project(view.id)?.name ?? '项目讨论' : '任务列表'

  return (
    <div
      className={`hhp-theme hh-portrait is-${view.kind}${capture ? ' is-capturing' : ''}`}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerUp}
      onPointerCancel={() => { gesture.current = null }}
      onClickCapture={(event) => {
        if (!suppressClick.current) return
        event.preventDefault()
        event.stopPropagation()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return
        if (capture) cancelCapture()
        else if (keyboardOpen) closeKeyboard()
        else return
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      <header className="hhp-topbar">
        {!onHome && <button type="button" className="hhp-icon-button" aria-label="返回" disabled={Boolean(capture)} onClick={back}><IconChevronLeft size={20} /></button>}
        <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
        {onHome &&
          <button type="button" className="hhp-button is-quiet hhp-project-link" disabled={Boolean(capture)} onClick={openProjects}>全部项目 <IconChevronRight size={16} /></button>
        }
        {view.kind === 'projects' && <button type="button" className="hhp-button is-primary" disabled={Boolean(capture)} onClick={() => setCreatingProject(true)}><IconPlus size={16} /> 新建项目</button>}
        {view.kind === 'discussion' && !view.taskId && <button type="button" className="hhp-button is-quiet" disabled={Boolean(capture)} onClick={() => push({ kind: 'board', id: view.id })}>任务面板 <IconChevronRight size={16} /></button>}
        {view.kind === 'task' && task(view.id) && <button type="button" className="hhp-icon-button hhp-related-button" aria-label="关联信息" title="关联信息" disabled={Boolean(capture)} onClick={jumpToRelated}><span aria-hidden="true">•••</span></button>}
      </header>

      <div className="hhp-pages" ref={pagesRef}>
        {stack.map(({ key, view: page }) => <main className="hhp-scroll" key={key} hidden={key !== active.key} inert={Boolean(capture) && !inlineCapture}>
          {page.kind === 'home' && <>
            <PortraitAssistantHeader title="Aha 助理"
              avatar={<PuzzleCompanion size={48} mood={capture?.listening ? 'listening' : 'present'} />}
              summary={homeCapture
                ? <p className="hhp-assistant-status">{captureState}</p>
                : queue.length ? <button type="button" className="hhp-brief" onClick={jumpToApproval}>{brief}</button>
                  : <p className="hhp-brief">{brief}</p>}
              conversationId="hhp-home-conversation" expanded={historyOpen} disabled={Boolean(capture)}
              onToggle={() => setHistoryOpen((open) => !open)} />
            <section className="hhp-assistant-card" aria-label="Aha 助理最新回复">
              {onHome && preview}
              <PortraitConversation id="hhp-home-conversation" expanded={historyOpen} active={onHome} inert={homeCapture}
                history={history.map((message) => ({ id: message.id, content: <PortraitMessage message={message} /> }))}>
                <PortraitReply reply={homeReply} fallback={latestReply?.text ?? briefing} />
              </PortraitConversation>
            </section>

            {(lead || reviewable.length > 0) && <section className="hhp-home-queue" aria-labelledby="hhp-queue-title" ref={approvalSection} tabIndex={-1} inert={homeCapture}>
              <div className="hhp-section-heading">
                <h2 id="hhp-queue-title">待审批任务</h2>
                <span className="hhp-muted">{queue.length} 项待审批</span>
              </div>
              {lead && <PortraitApprovalStack lead={lead} remaining={remaining} expanded={expanded} onExpand={() => setExpanded(!expanded)} onTask={openTask} onShowApproval={showApproval} />}
              {!queue.length && reviewable.length > 0 && <div className="hhp-home-deliveries">
                <h3>待验收</h3>
                {reviewable.map((item) => <button type="button" className="hhp-button" key={item.id} onClick={() => openTask(item.id)}>{item.name}<IconChevronRight size={16} /></button>)}
              </div>}
            </section>}
          </>}
          {page.kind === 'projects' && <HandheldProjects creating={key === active.key && creatingProject} onCloseCreate={() => setCreatingProject(false)} onDiscussion={(id) => push({ kind: 'discussion', id })} onTask={openTask} />}
          {(page.kind === 'discussion' || page.kind === 'board') && (() => {
            const taskId = page.kind === 'discussion' ? page.taskId : undefined
            const channelId = state.discussions.find((item) => item.projectId === page.id && item.taskId === taskId)?.id
            return page.kind === 'discussion' ? <HandheldDiscussion projectId={page.id} taskId={taskId} onTask={openTask} onShowApproval={showApproval}
              draft={channelId ? state.drafts.discussions[channelId] ?? '' : ''}
              onDraftChange={(text) => { if (channelId) dispatch({ type: 'set-draft', channelType: 'discussion', channelId, text }) }} />
              : <HandheldBoard projectId={page.id} onTask={openTask} />
          })()}
          {page.kind === 'task' && <HandheldTask taskId={page.id} onShowApproval={showApproval} active={key === active.key} onDiscuss={discussTask}
            captureState={capture && key === active.key ? captureState : undefined}
            voicePreview={key === active.key && preview}
            reply={key === active.key && reply?.taskId === page.id ? reply : null} />}
        </main>)}
        {activeTask && <button type="button" ref={keyboardToggleRef} className="hhp-icon-button hhp-task-keyboard-toggle"
          data-hhp-noswipe aria-label={keyboardLabel} title={keyboardLabel} aria-expanded={keyboardVisible}
          aria-controls={keyboardVisible ? 'hhp-task-keyboard' : undefined} disabled={Boolean(capture)} onClick={toggleKeyboard}>
          <IconKeyboard size={19} />
        </button>}
        {!inlineCapture && capture && <div className="hhp-voice-stage">
          <PuzzleCompanion mood={capture.listening ? 'listening' : 'present'} size={84} />
          {preview}
        </div>}
      </div>

      {onHome && <div className="hhp-home-tools">
        <div className="hhp-quota-head">
          <span id="hhp-quota-title">模型剩余额度</span>
          <button type="button" ref={keyboardToggleRef} className="hhp-icon-button" aria-label={keyboardLabel}
            aria-expanded={keyboardVisible} aria-controls={keyboardVisible ? 'hhp-home-keyboard' : undefined}
            disabled={Boolean(capture)} onClick={toggleKeyboard}><IconKeyboard size={19} /></button>
        </div>
        <ul className="hhp-quotas" aria-labelledby="hhp-quota-title">
          {MODEL_QUOTAS.map(({ model, remaining, color }) => <li key={model}>
            <span className="hhp-quota-ring" role="meter" aria-label={`${model} 剩余额度`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={remaining} style={{ '--quota-value': `${remaining}%`, '--quota-color': color } as CSSProperties}><strong>{remaining}%</strong></span>
            <span>{model}</span>
          </li>)}
        </ul>
        {keyboardVisible && <PortraitKeyboard id="hhp-home-keyboard" label="发消息给 Aha 助理"
          draft={state.drafts.host} onDraftChange={(text) => dispatch({ type: 'set-draft', channelType: 'host', channelId: 'host', text })}
          onSend={sendHome} sendDisabled={Boolean(reply)} />}
      </div>}
      {activeTask && keyboardVisible && <div className="hhp-task-keyboard-panel">
        <PortraitKeyboard id="hhp-task-keyboard" label={`发消息给 ${agentName(activeTask.ownerAgentId)}`}
          draft={state.drafts.tasks[activeTask.id] ?? ''}
          onDraftChange={(text) => dispatch({ type: 'set-draft', channelType: 'task', channelId: activeTask.id, text })}
          onSend={(text) => sendTask(activeTask, text)} sendDisabled={Boolean(reply)} />
      </div>}
      <footer className="hhp-device-footer"><VoiceKey pressed={Boolean(capture?.listening)} {...voiceKeyProps} /></footer>

      {selectedApproval && <PortraitDialog title="选择审批策略" onClose={() => setApprovalId(null)}>
        <div className="hhp-approval-summary">
          <strong>{selectedApproval.title}</strong>
          <p className="hhp-muted">{selectedApproval.impact ?? selectedApproval.effect}</p>
        </div>
        <fieldset className="hhp-strategies">
          <legend className="hhp-visually-hidden">审批策略</legend>
          {selectedApproval.options?.map((option) => <label className="hhp-card" key={option.id}>
            <input type="radio" name="hhp-strategy" value={option.id} checked={strategy === option.id} onChange={() => setStrategy(option.id)} />
            <span><strong>{option.label}</strong>{option.description && <small>{option.description}</small>}</span>
          </label>)}
        </fieldset>
        <div className="hhp-dialog-actions">
          <button type="button" className="hhp-button" onClick={() => setApprovalId(null)}>取消</button>
          <button type="button" className="hhp-button is-primary" disabled={!strategy} onClick={() => {
            dispatch({ type: 'resolve-approval', approvalId: selectedApproval.id, decision: 'approved', optionId: strategy })
            setApprovalId(null)
          }}>确认允许</button>
        </div>
      </PortraitDialog>}
    </div>
  )
}
