import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { IconClose, IconExpand, IconSend } from '../icons'
import { findProjectDiscussion, formatTime } from '../lib'
import { useWorkspace } from '../store'
import { PuzzleCompanion } from './PuzzleCompanion'
import './desktop-floating-companion.css'

type Point = { x: number; y: number }
type Bounds = { min: Point; max: Point }
type Drag = { id: number; pointerStart: Point; origin: Point; moved: boolean }

const EDGE_INSET = 8
const INITIAL_LIFT = 80
const DRAG_THRESHOLD = 4
const KEYBOARD_STEP = 16
const DRAFT_LIMIT = 1000
const KEYBOARD_DIRECTION: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

function measure(pane: HTMLElement, panel: HTMLElement): Bounds {
  const width = Math.max(0, pane.clientWidth - panel.offsetWidth)
  const height = Math.max(0, pane.clientHeight - panel.offsetHeight)
  const x = Math.min(EDGE_INSET, width / 2)
  const y = Math.min(EDGE_INSET, height / 2)
  return { min: { x, y }, max: { x: width - x, y: height - y } }
}

function clamp(point: Point, { min, max }: Bounds): Point {
  return {
    x: Math.max(min.x, Math.min(max.x, point.x)),
    y: Math.max(min.y, Math.min(max.y, point.y)),
  }
}

function toRelative(point: Point, { min, max }: Bounds): Point {
  return {
    x: max.x === min.x ? 1 : (point.x - min.x) / (max.x - min.x),
    y: max.y === min.y ? 1 : (point.y - min.y) / (max.y - min.y),
  }
}

function fromRelative(point: Point, { min, max }: Bounds): Point {
  return {
    x: min.x + point.x * (max.x - min.x),
    y: min.y + point.y * (max.y - min.y),
  }
}

export function DesktopFloatingCompanion({ tabKey, projectId, onHome }: {
  tabKey: string | null
  projectId?: string
  onHome: () => void
}) {
  const { state, agent, project, pendingOf, sendText, sendProjectDiscussionText } = useWorkspace()
  const hintId = useId()
  const historyId = useId()
  const panelRef = useRef<HTMLElement>(null)
  const handleRef = useRef<HTMLButtonElement>(null)
  const historyButton = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const locations = useRef(new Map<string, Point>())
  const position = useRef<Point>({ x: 0, y: 0 })
  const bounds = useRef<Bounds | null>(null)
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const [expandedTabs, setExpandedTabs] = useState<Set<string>>(() => new Set())
  const [drafts, setDrafts] = useState<Map<string | undefined, string>>(() => new Map())

  const expanded = tabKey !== null && expandedTabs.has(tabKey)
  const draft = drafts.get(projectId) ?? ''
  const discussion = projectId ? findProjectDiscussion(state.discussions, projectId) : undefined
  const scopeName = project(projectId)?.name ?? '全部项目'
  const messages = expanded ? state.messages.filter((message) => projectId
    ? message.channelType === 'discussion' && message.channelId === discussion?.id
    : message.channelType === 'host' && message.channelId === 'host' && !message.projectId) : []
  const lastMessageId = messages.at(-1)?.id

  useLayoutEffect(() => {
    const panel = panelRef.current
    const handle = handleRef.current
    const pane = panel?.parentElement
    if (!tabKey || !panel || !handle || !pane) return

    const layout = () => {
      const next = measure(pane, panel)
      bounds.current = next
      const saved = locations.current.get(tabKey)
      const start = saved ? fromRelative(saved, next) : { x: next.max.x, y: next.max.y - INITIAL_LIFT }
      const point = clamp(start, next)
      position.current = point
      panel.style.translate = `${point.x}px ${point.y}px`
    }
    layout()
    const observer = new ResizeObserver(layout)
    observer.observe(pane)
    observer.observe(panel)

    return () => {
      observer.disconnect()
      if (drag.current && handle.hasPointerCapture(drag.current.id)) handle.releasePointerCapture(drag.current.id)
      delete panel.dataset.dragging
      drag.current = null
      bounds.current = null
      suppressClick.current = false
    }
  }, [tabKey])

  useLayoutEffect(() => {
    atEnd.current = true
  }, [expanded, tabKey])

  useLayoutEffect(() => {
    const viewport = log.current
    if (expanded && atEnd.current && viewport) viewport.scrollTop = viewport.scrollHeight
  }, [expanded, lastMessageId, tabKey])

  function move(proposed: Point) {
    const box = bounds.current
    const panel = panelRef.current
    if (!tabKey || !box || !panel) return
    const point = clamp(proposed, box)
    position.current = point
    locations.current.set(tabKey, toRelative(point, box))
    panel.style.translate = `${point.x}px ${point.y}px`
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || !bounds.current) return
    suppressClick.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      id: event.pointerId,
      pointerStart: { x: event.clientX, y: event.clientY },
      origin: position.current,
      moved: false,
    }
  }

  function dragTo(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.pointerStart.x
    const dy = event.clientY - current.pointerStart.y
    if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    current.moved = true
    if (panelRef.current) panelRef.current.dataset.dragging = ''
    move({ x: current.origin.x + dx, y: current.origin.y + dy })
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    drag.current = null
    suppressClick.current = current.moved
    if (panelRef.current) delete panelRef.current.dataset.dragging
  }

  function moveWithKeyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const direction = KEYBOARD_DIRECTION[event.key]
    if (!direction || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    move({
      x: position.current.x + direction.x * KEYBOARD_STEP,
      y: position.current.y + direction.y * KEYBOARD_STEP,
    })
  }

  function setExpanded(next: boolean) {
    if (!tabKey) return
    setExpandedTabs((tabs) => {
      const updated = new Set(tabs)
      if (next) updated.add(tabKey)
      else updated.delete(tabKey)
      return updated
    })
  }

  function setDraft(text: string) {
    setDrafts((current) => {
      const updated = new Map(current)
      if (text) updated.set(projectId, text)
      else updated.delete(projectId)
      return updated
    })
  }

  function submit() {
    const text = draft.trim()
    if (!text) return
    if (projectId) sendProjectDiscussionText(projectId, text, { preserveDraft: true })
    else sendText('host', 'host', text, undefined, { preserveDraft: true })
    atEnd.current = true
    setDraft('')
    setExpanded(true)
    input.current?.focus({ preventScroll: true })
  }

  if (!tabKey) return null

  const tasks = projectId ? state.tasks.filter((task) => task.projectId === projectId) : state.tasks
  const pendingCount = pendingOf(projectId).length
  const completedCount = tasks.filter((task) => task.status === 'done').length
  const summary = `${pendingCount ? `${pendingCount} 项待审批` : '暂无待审批'}，${tasks.length ? `${tasks.length} 项任务中已完成 ${completedCount} 项` : '尚未创建任务'}。`
  const placeholder = projectId ? '在项目讨论中发消息…' : '给 Aha 发消息…'
  const historyLabel = expanded ? '收起对话记录' : '展开对话记录'

  return (
    <aside
      ref={panelRef}
      className="aha-desktop-floating-companion"
      aria-label={`${scopeName} Aha 助理`}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !expanded || event.nativeEvent.isComposing) return
        event.preventDefault()
        setExpanded(false)
        historyButton.current?.focus({ preventScroll: true })
      }}
    >
      <header className="aha-floating-head">
        <div className="aha-floating-identity">
          <div className="aha-floating-avatar" aria-hidden="true">
            <PuzzleCompanion mood={state.voice?.phase === 'listening' && state.voice.origin.projectId === projectId ? 'listening' : 'present'} size={40} />
          </div>
          <div className="aha-floating-title">
            <strong>Aha 助理</strong>
            <span title={scopeName}>{scopeName}</span>
          </div>
          <button
            ref={handleRef}
            type="button"
            className="aha-floating-handle"
            aria-label="返回 Aha 首页"
            aria-describedby={hintId}
            title="拖动 Aha · 点击回到首页"
            onPointerDown={startDrag}
            onPointerMove={dragTo}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onLostPointerCapture={finishDrag}
            onKeyDown={moveWithKeyboard}
            onClick={(event) => {
              const wasDrag = suppressClick.current
              suppressClick.current = false
              if (!wasDrag || event.detail === 0) onHome()
            }}
          />
          <span className="aha-visually-hidden" id={hintId}>可拖动 Aha，也可用方向键移动。</span>
        </div>
        <button ref={historyButton} type="button" className="aha-btn aha-btn--ghost aha-btn--sm aha-floating-history-button"
          aria-label={historyLabel} title={historyLabel} aria-expanded={expanded} aria-controls={historyId}
          onClick={() => setExpanded(!expanded)}>
          {expanded ? <IconClose size={16} /> : <IconExpand size={16} />}
          <span>{expanded ? '收起记录' : '对话记录'}</span>
        </button>
      </header>
      <p className="aha-floating-summary">{summary}</p>
      <div key={tabKey} ref={log} id={historyId} className="aha-floating-log" role="log"
        aria-label={`${scopeName}对话记录`} hidden={!expanded} tabIndex={expanded ? 0 : undefined}
        onScroll={(event) => {
          const viewport = event.currentTarget
          atEnd.current = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 8
        }}>
        {expanded && (messages.length ? messages.map((message) => (
          <article key={message.id} className={message.role === 'you' ? 'is-you' : undefined}>
            <div className="aha-floating-message-meta">
              <strong>{message.role === 'you' ? '你' : agent(message.authorId)?.name ?? '系统'}</strong>
              <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
            </div>
            <p>{message.text}</p>
          </article>
        )) : <p className="aha-floating-empty">{projectId ? '这个项目还没有讨论消息。' : '还没有工作区对话。'}</p>)}
      </div>
      <form className="aha-floating-composer" onSubmit={(event) => { event.preventDefault(); submit() }}>
        <textarea ref={input} rows={1} value={draft} maxLength={DRAFT_LIMIT} placeholder={placeholder} aria-label={placeholder}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
            event.preventDefault()
            submit()
          }}
        />
        <button type="submit" className="aha-btn aha-btn--primary aha-btn--sm aha-btn--icon aha-floating-send"
          aria-label="发送消息" title="发送消息" disabled={!draft.trim()}>
          <IconSend size={16} />
        </button>
      </form>
    </aside>
  )
}
