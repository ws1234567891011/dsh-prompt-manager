import React, { useMemo, useRef, useState } from 'react'
import { Button } from './components.jsx'
import { chooseMerge, mergeDecision, mergeProgress, restoreMerge } from './merge.js'
import { PageControls, PagedText, WhitespaceToggle } from './PagedText.jsx'
import { orderPages, rulePages } from './review.js'
import { reviewKey } from './paging.js'
import { displayName } from './whitespace.js'
import style from './merge.css'

const sides = [['base', 'mergeBase'], ['latest', 'mergeSnapshot'], ['draft', 'mergeDraft']]
const noChoices = {}

// Never join bodies to generated headings: a final CR can consume the
// separator, and a heading typed into the body is not another rule.
function RuleCard({ item, number, label, show, t }) {
  const title = `${number ? number + '. ' : ''}[${t(item.enabled ? 'on' : 'off')}] ${displayName(item.name, show) || t('unnamed')} · ${item.id}`
  return <div className="dpm-merge-rule">
    <strong><bdi>{title}</bdi></strong>
    {item.text ? <PagedText text={item.text} label={`${label} · ${title}`} rule markEnd={show} {...{ show, t }}/>
      : <pre>{t('mergeBlank')}</pre>}
  </div>
}

function RuleGroup({ rules, label, show, t, identify }) {
  const order = typeof rules[0] === 'string'
  const pages = useMemo(() => order ? orderPages(rules) : rulePages(rules), [order, rules])
  const [position, setPosition] = useState(null)
  const current = position?.pages === pages ? position.index : 0
  const page = pages[current]
  if (!page) return <pre>{t('mergeBlank')}</pre>
  return <>
    {pages.length > 1 && <PageControls {...{ pages, current, label, t }} setPage={index => setPosition({ pages, index })}/>}
    {order ? <pre key={current} className="dpm-page-text" tabIndex={0} aria-label={label}>
      {page.items.map((id, i) => `${page.from + i}. ${identify(id)}`).join('\n')}
    </pre> : page.items.map((item, i) => <RuleCard key={item.id} number={page.from + i} {...{ item, label, show, t }}/>)}
  </>
}

function Columns({ values, t, render, choice, choose }) {
  const activation = values.field === 'mergeActivation'
  return <div className="dpm-merge-columns">
    {sides.map(([side, label]) => {
      const value = values[side]
      const title = activation && value
        ? `${t(side === 'latest' ? 'mergeCompared' : label)} · ${t(value.enabled ? 'on' : 'off')}` : t(label)
      return <div key={side}>
        {choose && side !== 'base'
          ? <Button aria-pressed={choice === side} onClick={() => choose(side)}>{choice === side && '✓ '}{title}</Button>
          : <h3>{title}</h3>}
        {render(activation ? value?.text : value, title, activation || values.field === 'ruleBody')}
      </div>
    })}
  </div>
}

export function Merge({ doc, latest, t, shelf, onAccept, blockAdopt, header, children }) {
  const saved = useMemo(() => shelf.paused(doc, latest)?.state, [shelf, doc, latest])
  const plan = useMemo(() => restoreMerge(doc, latest, saved), [doc, latest, saved])
  const [state, setState] = useState({})
  const [show, setShow] = useState(false)
  const unresolved = useRef(null)
  const current = state.plan === plan ? state : saved
  const choices = current?.choices ?? noChoices, edits = current?.edits ?? {}
  const merged = useMemo(() => plan.resolve(choices), [plan, choices])
  const decision = mergeDecision(merged, blockAdopt)
  const { count, first } = mergeProgress(plan.conflicts, choices)
  if (plan.error) return <>{header}<p role="alert" className="dpm-red">{t(plan.error)}</p>
    <div className="dpm-line dpm-actions">{children}</div></>

  function locate() {
    const item = unresolved.current
    if (!item) return
    const field = item.querySelector('textarea')
    const target = field ?? item
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: field ? 'nearest' : 'start', inline: 'nearest' })
  }

  function revealPreview({ currentTarget }) {
    if (currentTarget.open) currentTarget.scrollIntoView({ block: 'start', inline: 'nearest', container: 'nearest' })
  }

  const files = doc.kind === 'file'
  const columns = files ? { base: doc.file.version === null ? undefined : doc.file.text,
    latest: latest.version === null ? undefined : latest.text, draft: doc.text }
    : { base: doc.base, latest: latest.rules, draft: doc.rules }
  // A renamed rule has no single title until all its choices are resolved.
  const names = new Map()
  if (!files) for (const { id, name } of [...doc.base, ...latest.rules, ...doc.rules]) {
    const title = name.trim()
    names.set(id, names.has(id) && names.get(id) !== title ? '' : title)
  }
  const identify = id => names.get(id) ? `${displayName(names.get(id), show)} · ${id}` : id
  function render(value, label, body = false) {
    if (value === undefined) return <pre>{t('mergeAbsent')}</pre>
    if (Array.isArray(value)) return <RuleGroup rules={value} {...{ label, show, identify, t }}/>
    if (typeof value === 'object') return <RuleCard item={value} {...{ label, show, t }}/>
    else if (typeof value === 'boolean') value = t(value ? 'on' : 'off')
    if (!value) return <pre>{t('mergeBlank')}</pre>
    return <PagedText text={value} markEnd={files || body} rule={!files} {...{ show, label, t }}/>
  }
  function renderConflict(conflict, i) {
    const { field, id, start, end } = conflict
    const choice = choices[i], manual = conflict.editable && (choice === 'manual' || typeof choice?.text === 'string')
    const heading = start === undefined ? t(field) : t(field, { from: start + 1, to: end, line: start + 1 })
    const choose = value => {
      const next = { plan, choices: chooseMerge(plan.conflicts, choices, i, value),
        edits: typeof value === 'object' ? { ...edits, [i]: value } : edits }
      setState(next)
      shelf.pause(doc, latest, { ...next, plan: saved?.plan ?? plan })
    }
    return <fieldset key={i} className="dpm-merge-item" tabIndex={-1} data-unresolved={i === first || undefined} ref={i === first ? unresolved : null}>
      <legend>{i + 1}. {id && `${identify(id)} / `}{heading}</legend>
      {field === 'mergeActivation' && <p>{t('mergeActivationHint')}</p>}
      {['mergeActivation', 'ruleBody', 'mergeRemove', 'ruleName', 'mergeOrder'].includes(field) && <div className="dpm-line">
        <WhitespaceToggle rules legend={false} {...{ show, setShow, t }}/>
      </div>}
      {field === 'mergeOrder' && <p>{t('mergeOrderHint')}</p>}
      <Columns values={conflict} {...{ t, render, choice, choose }}/>
      {conflict.editable && <Button aria-pressed={manual} onClick={() => choose(edits[i] ?? 'manual')}>
        {manual && '✓ '}{t('mergeManual')}</Button>}
      {manual && <><p>{t('mergeManualNote')}</p><textarea aria-label={`${t('mergeManual')} · ${heading}`} spellCheck={false}
        value={choice.text ?? conflict.draft} onChange={event => choose({ text: event.target.value })}/></>}
    </fieldset>
  }
  return <section key={reviewKey(doc, latest)} className="dpm-merge">
    <style>{style}</style>
    <div className="dpm-merge-scroll">
      {header}
      {saved && <p role="status">{t('mergePaused')}</p>}
      <div className="dpm-line"><WhitespaceToggle rules={!files} {...{ show, setShow, t }}/></div>
      {!(files && plan.conflicts.length && plan.conflicts[0].start === undefined) && <Columns values={columns} {...{ t, render }}/>}
      {plan.conflicts.map(renderConflict)}
      {merged && <details onToggle={revealPreview}><summary className="dpm-merge-preview">{t('mergeResult')}</summary>
        {!files && <div className="dpm-line"><WhitespaceToggle rules {...{ show, setShow, t }}/></div>}
        {render(files ? (merged.editing ? merged.text : undefined) : merged.rules, t('mergeResult'))}</details>}
    </div>
    <footer className="dpm-merge-footer">
      <div role="status" aria-atomic="true">
        {count ? <strong>{t('mergePending', { count })}</strong>
          : <p><strong>{files ? t('mergeReady') : t('mergeActive', {
            count: merged.rules.filter(rule => rule.enabled).length, total: merged.rules.length,
          })}</strong> · {t(decision.hint)}</p>}
      </div>
      <div className="dpm-line dpm-actions">
        {children}
        {count ? <Button variant="primary" onClick={locate}>{t('mergeLocate', { index: first + 1 })}</Button>
          : <Button variant={decision.question ? '' : 'primary'} disabled={!!decision.question && blockAdopt}
            onClick={() => onAccept(merged)}>{t(decision.label)}</Button>}
      </div>
    </footer>
  </section>
}
