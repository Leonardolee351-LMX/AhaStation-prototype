import { useEffect, useState, type CSSProperties } from 'react'
import { LeftRail } from './components/LeftRail'
import { DesktopFloatingCompanion } from './components/DesktopFloatingCompanion'
import { VoiceBar } from './components/Composer'
import { defaultColWidths } from './components/RailHandles'
import { RightRail } from './components/RightRail'
import { TopBar } from './components/TopBar'
import { WorkspaceDialogs } from './dialogs/WorkspaceDialogs'
import { HandheldScreen } from './handheld/HandheldDock'
import { AHA_HOME_TAB_KEY, WorkspaceProvider, isHandheldView, useWorkspace } from './store'
import { Toast } from './ui'
import { CliWorkspace } from './views/CliWorkspace'
import { DiscussionView } from './views/Discussion'
import { PrDiffView, RepoFileView, TaskFileView } from './views/FilesAndDiff'
import { HostChat } from './views/HostChat'
import { ProjectRoom } from './views/ProjectRoom'
import { SettingsView } from './views/Settings'
import { TaskBoard } from './views/TaskBoard'
import { TaskSession } from './views/TaskSession'
import './desktop.css'
import './desktop-home.css'

export default function App() {
  return (
    <WorkspaceProvider>
      {isHandheldView() ? <HandheldScreen /> : <WorkspaceShell />}
    </WorkspaceProvider>
  )
}

function useWorkspaceWidth() {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return width
}

function WorkspaceShell() {
  const { state, activeTab, scope, dispatch, openHost, startVoice } = useWorkspace()
  const width = useWorkspaceWidth()
  const compact = width <= 750
  const tiny = width <= 450
  const cols = defaultColWidths(width)
  const onHome = activeTab?.key === AHA_HOME_TAB_KEY
  const conversationKind = activeTab?.kind === 'discussion' || activeTab?.kind === 'task' ? activeTab.kind : undefined
  const hasPageComposer = onHome || Boolean(conversationKind)
  const railVoice = state.voice?.target === 'rail'

  useEffect(() => {
    if (conversationKind && railVoice) dispatch({ type: 'set-voice', voice: null })
  }, [conversationKind, dispatch, railVoice])

  useEffect(() => {
    function voiceShortcut(event: KeyboardEvent) {
      if (event.code !== 'KeyV' || event.defaultPrevented || event.repeat || event.isComposing ||
        event.metaKey || event.ctrlKey || event.altKey || state.dialog || state.voice) return
      if (event.target instanceof HTMLElement && event.target.closest('textarea, input, select, [contenteditable]')) return
      event.preventDefault()
      if (conversationKind) {
        if (activeTab?.entityId) {
          startVoice({ channelType: conversationKind, channelId: activeTab.entityId, projectId: scope.projectId }, 'composer')
        }
      } else {
        startVoice({ channelType: 'host', channelId: 'host', projectId: scope.projectId }, onHome ? 'composer' : 'rail')
      }
    }
    window.addEventListener('keydown', voiceShortcut)
    return () => window.removeEventListener('keydown', voiceShortcut)
  }, [activeTab, conversationKind, onHome, scope.projectId, startVoice, state.dialog, state.voice])
  const className = [
    'aha-app aha-external-desktop',
    state.relatedOpen ? 'has-right' : '',
    compact ? 'is-compact' : '',
    tiny ? 'is-tiny' : '',
  ].filter(Boolean).join(' ')
  const style = compact ? undefined : ({
    '--aha-left-col': `${cols.left}px`,
    '--aha-right-col': `${cols.right}px`,
  } as CSSProperties)

  return (
    <div className={className} style={style}>
      <LeftRail />
      <div className="aha-main">
        <TopBar />
        <div className="aha-body">
          <div className="aha-desktop-content">
            <main id="main" className="aha-center" tabIndex={-1}>
              <ActiveView />
            </main>
            <DesktopFloatingCompanion
              tabKey={hasPageComposer ? null : activeTab?.key ?? null}
              projectId={scope.projectId}
              onHome={openHost}
            />
            {!hasPageComposer && railVoice && <aside className="aha-desktop-quick-voice" aria-label="Aha 快捷语音"><VoiceBar /></aside>}
          </div>
          {state.relatedOpen ? <RightRail /> : null}
        </div>
      </div>
      <WorkspaceDialogs />
      <Toast message={state.toast} />
    </div>
  )
}

function ActiveView() {
  const { activeTab } = useWorkspace()
  if (!activeTab) {
    return (
      <section className="aha-page aha-desktop-empty">
        <p className="aha-empty">从左侧打开项目室或其他页面。</p>
      </section>
    )
  }
  switch (activeTab.kind) {
    case 'room':
      return <ProjectRoom />
    case 'host':
      return <HostChat />
    case 'settings':
      return <SettingsView />
    case 'board':
      return activeTab.projectId ? <TaskBoard projectId={activeTab.projectId} /> : null
    case 'cli':
      return activeTab.projectId ? <CliWorkspace projectId={activeTab.projectId} /> : null
    case 'discussion':
      return activeTab.entityId ? <DiscussionView discussionId={activeTab.entityId} /> : null
    case 'task':
      return activeTab.entityId ? <TaskSession taskId={activeTab.entityId} /> : null
    case 'task-file':
      return activeTab.entityId ? <TaskFileView taskId={activeTab.entityId} filePath={activeTab.filePath} /> : null
    case 'pr-diff':
      return activeTab.entityId ? <PrDiffView taskId={activeTab.entityId} filePath={activeTab.filePath} /> : null
    case 'repo-file':
      return activeTab.projectId && activeTab.entityId ? (
        <RepoFileView projectId={activeTab.projectId} repositoryId={activeTab.entityId} filePath={activeTab.filePath} />
      ) : null
    default:
      return null
  }
}
