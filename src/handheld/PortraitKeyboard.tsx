import { useEffect, useRef } from 'react'
import { PortraitComposer } from './PortraitUI'

export function PortraitKeyboard({ id, label, draft, onDraftChange, onSend, sendDisabled }: {
  id: string
  label: string
  draft: string
  onDraftChange: (value: string) => void
  onSend: (value: string) => void
  sendDisabled: boolean
}) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    panel.current?.querySelector('textarea')?.focus({ preventScroll: true })
  }, [])

  function typeKey(key: string) {
    const textarea = panel.current?.querySelector('textarea')
    if (!textarea) return
    const { value, selectionStart, selectionEnd, maxLength } = textarea
    const backspace = key === 'backspace'
    const previous = Array.from(value.slice(0, selectionStart)).at(-1)?.length ?? 0
    const start = backspace && selectionStart === selectionEnd ? selectionStart - previous : selectionStart
    const inserted = backspace ? '' : key
    const next = value.slice(0, start) + inserted + value.slice(selectionEnd)
    if (next.length > maxLength) return
    onDraftChange(next)
    window.requestAnimationFrame(() => {
      textarea.focus({ preventScroll: true })
      textarea.setSelectionRange(start + inserted.length, start + inserted.length)
    })
  }

  return (
    <div id={id} ref={panel} className="hhp-keyboard" data-hhp-noswipe>
      <PortraitComposer value={draft} onChange={onDraftChange} onSend={onSend} sendDisabled={sendDisabled} rows={2} label={label} />
      <div className="hhp-virtual-keys" aria-label="演示键盘">
        {['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].map((row) => <div key={row}>
          {[...row].map((letter) => <button type="button" key={letter} onClick={() => typeKey(letter)}>{letter.toUpperCase()}</button>)}
          {row === 'zxcvbnm' && <button type="button" aria-label="退格" onClick={() => typeKey('backspace')}>⌫</button>}
        </div>)}
        <div>
          <button type="button" onClick={() => typeKey(',')}>,</button>
          <button type="button" onClick={() => typeKey(' ')}>空格</button>
          <button type="button" onClick={() => typeKey('.')}>.</button>
        </div>
      </div>
    </div>
  )
}
