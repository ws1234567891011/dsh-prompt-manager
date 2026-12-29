import React, { useMemo, useState } from 'react'
import { Button } from './components.jsx'
import { mergeDecision, restoreMerge } from './merge.js'
import { PagedText, WhitespaceToggle } from './PagedText.jsx'
import { reviewKey } from './paging.js'
import style from './merge.css'

const sides = [['base', 'mergeBase'], ['latest', 'latest'], ['draft', 'mergeDraft']]

function Columns({ values, t, render, choice, choose, restored }) {
  return <div className="dpm-merge-columns">
    {sides.map(([side, key]) => {
      const label = restored && side === 'latest' ? 'mergeSnapshot' : key
      return <div key={side}>
        {choose && side !== 'base'
          ? <Button aria-pressed={choice === side} onClick={() => choose(side)}>{choice === side && '✓ '}{t(label)}</Button>
          : <h3>{t(label)}</h3>}
        {render(values[side], t(label))}
      </div>
    })}
  </div>
}

export function Merge({ doc, latest, t, shelf, onAccept, blockAdopt }) {
  const saved = useMemo(() => shelf.paused(doc, latest)?.state, [shelf, doc, latest])
  const plan = useMemo(() => restoreMerge(doc, latest, saved), [doc, latest, saved])
  const [state, setState] = useState({})
  const [show, setShow] = useState(false)
  const current = state.plan === plan ? state : saved
  const choices = current?.choices ?? {}, edits = current?.edits ?? {}
  const merged = plan.resolve(choices)
  const decision = mergeDecision(merged)
  const pending = plan.conflicts.filter((_, i) => choices[i] === undefined || choices[i] === 'manual').length
  if (plan.error) return <p role="alert" className="dpm-red">{t(plan.error)}</p>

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
  return <section key={reviewKey(doc, latest)} className="dpm-merge">
    <style>{style}</style>
    {saved && <p role="status">{t('mergePaused')}</p>}
    <div className="dpm-line"><WhitespaceToggle {...{ show, setShow, t }}/></div>
    {!(files && plan.conflicts.length && plan.conflicts[0].start === undefined) && <Columns values={columns} restored={!!saved} {...{ t, render }}/>}
    <div className="dpm-line"><strong role="status">{pending ? t('mergePending', { count: pending }) : t('mergeReady')}</strong></div>
    {plan.conflicts.map((conflict, i) => {
      const { field, id, start, end } = conflict
      const choice = choices[i], manual = choice === 'manual' || typeof choice?.text === 'string'
      const heading = start === undefined ? t(field) : t(field, { from: start + 1, to: end, line: start + 1 })
      const choose = value => {
        const next = { plan, choices: { ...choices, [i]: value },
          edits: typeof value === 'object' ? { ...edits, [i]: value } : edits }
        setState(next)
        shelf.pause(doc, latest, { ...next, plan: saved?.plan ?? plan })
      }
      return <fieldset key={i} className="dpm-merge-item">
        <legend>{i + 1}. {id && `${names.get(id)} · ${id} / `}{heading}</legend>
        <Columns values={conflict} restored={!!saved} {...{ t, render, choice, choose }}/>
        {conflict.editable && <Button aria-pressed={manual} onClick={() => choose(edits[i] ?? 'manual')}>
          {manual && '✓ '}{t('mergeManual')}</Button>}
        {manual && <><p>{t('mergeManualNote')}</p><textarea aria-label={`${t('mergeManual')} · ${heading}`} spellCheck={false}
          value={choice.text ?? conflict.draft} onChange={event => choose({ text: event.target.value })}/></>}
      </fieldset>
    })}
    {merged && <details><summary>{t('mergeResult')}</summary>
      {render(files ? (merged.editing ? merged.text : undefined) : merged.rules, t('mergeResult'))}</details>}
    <div className="dpm-line dpm-actions"><p className="dpm-flex">{t(decision?.hint ?? 'mergeHint')}</p>
      <Button variant={decision?.question ? '' : 'primary'} disabled={!decision || (!!decision.question && blockAdopt)}
        onClick={() => merged && onAccept(merged)}>{t(decision?.label ?? 'mergeAccept')}</Button>
    </div>
  </section>
}
