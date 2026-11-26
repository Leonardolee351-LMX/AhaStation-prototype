import { useEffect, useRef } from 'react'
import { IconClose, IconPanel, IconSettings } from '../icons'
import { SurfaceLogo, surfaceKindForTab } from './SurfaceLogo'
import { AHA_HOME_TAB_KEY, useWorkspace } from '../store'
import { Button } from '../ui'

export function TopBar() {
  const { state, dispatch, activeTab, closeTab, openSettings } = useWorkspace()
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = scroller.current
    if (!root || !state.activeTabKey) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const behavior = reducedMotion ? 'instant' : 'smooth'
    if (state.activeTabKey === AHA_HOME_TAB_KEY) {
      root.scrollTo({ left: 0, behavior })
      return
    }
    const node = root.querySelector<HTMLElement>(`[data-tab="${state.activeTabKey}"]`)
    node?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior })
  }, [state.activeTabKey, state.tabs])

  return (
    <header className="aha-top">
      <div className="aha-brand">
        <span className="aha-brand-name">AhaStation</span>
      </div>
      <div className="aha-tabstrip" ref={scroller} role="tablist" aria-label="工作区页签">
        {state.tabs.map((tab) => {
          const selected = tab.key === state.activeTabKey
          const home = tab.key === AHA_HOME_TAB_KEY
          const kind = surfaceKindForTab(tab.kind)
          return (
            <div key={tab.key} className={`aha-tabchip${selected ? ' is-selected' : ''}${home ? ' is-aha-home' : ''}`} data-tab={tab.key}>
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                className="aha-tabchip-btn"
                onClick={() => dispatch({ type: 'select-tab', key: tab.key })}
              >
                {kind ? (
                  <SurfaceLogo
                    kind={kind}
                    size={16}
                    letter={tab.kind === 'task' || tab.kind === 'task-file' ? tab.title : undefined}
                  />
                ) : null}
                {tab.title}
              </button>
              {!home && <button
                type="button"
                className="aha-tabchip-close"
                aria-label={`关闭${tab.title}`}
                onClick={() => closeTab(tab.key)}
              >
                <IconClose size={12} />
              </button>}
            </div>
          )
        })}
      </div>
      <div className="aha-top-actions">
        <Button
          size="sm"
          icon
          variant={state.relatedOpen ? 'secondary' : 'ghost'}
          onClick={() => dispatch({ type: 'set-related', open: !state.relatedOpen })}
          aria-label={state.relatedOpen ? '收起关联信息' : '展开关联信息'}
          aria-expanded={state.relatedOpen}
          aria-controls={state.relatedOpen ? 'desktop-related' : undefined}
          title="关联信息"
        >
          <IconPanel size={16} />
        </Button>
        <Button
          size="sm"
          icon
          variant={activeTab?.kind === 'settings' ? 'secondary' : 'ghost'}
          aria-label="设置"
          title="设置"
          onClick={() => openSettings()}
        >
          <IconSettings size={16} />
        </Button>
      </div>
    </header>
  )
}
