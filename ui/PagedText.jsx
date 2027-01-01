import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { pageBlank, pageText, textPages } from './paging.js'
import { ruleMarks } from './whitespace.js'

export function WhitespaceToggle({ show, setShow, t, rules = false, legend = true }) {
  return <>
    <button type="button" className="dpm-button dpm-whitespace" aria-pressed={show} onClick={() => setShow(!show)}>
      {show && '✓ '}{t(rules ? 'ruleWhitespace' : 'diffWhitespace')}</button>
    {rules && show && legend && <small className="dpm-page-hint">{t('ruleMarksKey')}</small>}
  </>
}

export function PageControls({ pages, current, setPage, label, t }) {
  const position = index => t('reusePage', { index: index + 1, total: pages.length })
  function step(by, key, arrow) {
    const next = current + by
    const disabled = next < 0 || next >= pages.length
    // Keep keyboard focus on the same button when the first/last page is reached.
    return <button type="button" className="dpm-button" title={t(key)} aria-label={`${label} · ${t(key)}`}
      aria-disabled={disabled} onClick={() => !disabled && setPage(next)}>{arrow}</button>
  }
  return <div className="dpm-pager" role="group" aria-label={label}>
    <select aria-label={`${label} · ${t('reuseJumpPage')}`} value={current} onChange={e => setPage(Number(e.target.value))}>
      {pages.map((_, i) => <option key={i} value={i}>{position(i)}</option>)}
    </select>
    {step(-1, 'reusePrevPage', '‹')}
    {step(1, 'reuseNextPage', '›')}
    <span aria-live="polite" aria-atomic="true">{label} · {position(current)}</span>
  </div>
}

// Each pane owns only its position. Changing the presentation never repaginates
// the source, and the editor, merge choices and save payload never use this view.
export function PagedText({ text, label, show = false, markEnd = true, rule = false, t }) {
  const pages = useMemo(() => textPages(text), [text])
  const [index, setPage] = useState(0)
  const view = useRef(null)
  useLayoutEffect(() => { setPage(0); view.current.scrollTop = 0 }, [text])
  const current = Math.min(index, pages.length - 1)
  const page = pages[current]
  const display = useMemo(() => show && rule ? ruleMarks(page) : pageText(page, show), [page, show, rule])
  const blank = useMemo(() => pageBlank(page.text), [page])
  const hint = [page.continued && t('pageContinued'), blank && t('pageBlank', blank),
    page.continues && t('pageContinues')].filter(Boolean).join(' · ')
  return <>
    {pages.length > 1 && <PageControls {...{ pages, current, setPage, label, t }}/>}
    {hint && <div className="dpm-page-hint">{hint}</div>}
    <pre key={current} ref={view} className="dpm-page-text" tabIndex={0} aria-label={hint ? `${label} · ${hint}` : label}>{display}{markEnd && page.noNewline &&
      <em className="dpm-diff-end"> ↵ {t('newline')}</em>}</pre>
  </>
}
