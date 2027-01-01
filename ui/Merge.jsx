import React, { useMemo, useRef, useState } from 'react'
import { Button } from './components.jsx'
import { mergeDecision, mergeProgress, restoreMerge } from './merge.js'
import { PagedText, WhitespaceToggle } from './PagedText.jsx'
import { reviewKey } from './paging.js'
import style from './merge.css'

const sides = [['base', 'mergeBase'], ['latest', 'mergeSnapshot'], ['draft', 'mergeDraft']]

function Columns({ values, t, render, choice, choose }) {
  return <div className="dpm-merge-columns">
    {sides.map(([side, label]) => {
      return <div key={side}>
        {choose && side !== 'base'
          ? <Button aria-pressed={choice === side} onClick={() => choose(side)}>{choice === side && '✓ '}{t(label)}</Button>
          : <h3>{t(label)}</h3>}
        {render(values[side], t(label))}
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
  const choices = current?.choices ?? {}, edits = current?.edits ?? {}
  const merged = plan.resolve(choices)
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
  const names = new Map(files ? [] : [...doc.base, ...latest.rules, ...doc.rules].map(r => [r.id, r.name || t('unnamed')]))
  const rule = r => `[${t(r.enabled ? 'on' : 'off')}] ${r.name || t('unnamed')} · ${r.id}\n${r.text}`
  function render(value, label) {
    if (value === undefined) return <pre>{t('mergeAbsent')}</pre>
    if (Array.isArray(value)) value = value.map((item, i) => `${i + 1}. ${typeof item === 'string' ? `${names.get(item)} · ${item}` : rule(item)}`).join('\n\n')
    else if (typeof value === 'object') value = rule(value)
    else if (typeof value === 'boolean') value = t(value ? 'on' : 'off')
    if (!value) return <pre>{t('mergeBlank')}</pre>
    return <PagedText text={value} markEnd={files} {...{ show, label, t }}/>
  }
  function renderConflict(conflict, i) {
    const { field, id, start, end } = conflict
    const choice = choices[i], manual = choice === 'manual' || typeof choice?.text === 'string'
    const heading = start === undefined ? t(field) : t(field, { from: start + 1, to: end, line: start + 1 })
    const choose = value => {
      const next = { plan, choices: { ...choices, [i]: value },
        edits: typeof value === 'object' ? { ...edits, [i]: value } : edits }
      setState(next)
      shelf.pause(doc, latest, { ...next, plan: saved?.plan ?? plan })
    }
    return <fieldset key={i} className="dpm-merge-item" tabIndex={-1} data-unresolved={i === first || undefined} ref={i === first ? unresolved : null}>
      <legend>{i + 1}. {id && `${names.get(id)} · ${id} / `}{heading}</legend>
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
      <div className="dpm-line"><WhitespaceToggle {...{ show, setShow, t }}/></div>
      {!(files && plan.conflicts.length && plan.conflicts[0].start === undefined) && <Columns values={columns} {...{ t, render }}/>}
      {plan.conflicts.map(renderConflict)}
      {merged && <details onToggle={revealPreview}><summary className="dpm-merge-preview">{t('mergeResult')}</summary>
        {render(files ? (merged.editing ? merged.text : undefined) : merged.rules, t('mergeResult'))}</details>}
    </div>
    <footer className="dpm-merge-footer">
      <div role="status" aria-atomic="true">
        {count ? <strong>{t('mergePending', { count })}</strong>
          : <p><strong>{t('mergeReady')}</strong> · {t(decision.hint)}</p>}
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
