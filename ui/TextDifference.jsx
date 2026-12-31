import React, { useMemo, useState } from 'react'
import { PagedText, WhitespaceToggle } from './PagedText.jsx'
import { PAGE_SIZE } from './paging.js'
import { differenceBlocks, lacksFinalNewline, whitespaceText } from './whitespace.js'
import style from './whitespace.css'

function Text({ text, show, t, changed = true }) {
  const value = useMemo(() => whitespaceText(text, show), [text, show])
  return <>{value}{changed && lacksFinalNewline(text) && <em className="dpm-diff-end"> ↵ {t('newline')}</em>}</>
}

export function DiffMark({ kind, t }) {
  if (kind === 'context') return <b aria-hidden="true"> </b>
  return <b role="img" aria-label={t(kind === 'add' ? 'diffAdded' : 'diffRemoved')}>{kind === 'add' ? '+' : '−'}</b>
}

export function TextDifference({ before, after, conflict, suggestion, label, t }) {
  const blocks = useMemo(() => differenceBlocks(before, after, label ? PAGE_SIZE : Infinity), [before, after, label])
  const [show, setShow] = useState(false)
  const [state, setState] = useState({})
  if (blocks && !blocks.length) return <div className="dpm-empty">{t('noChanges')}</div>

  const base = t(conflict ? 'latest' : 'before')
  const result = t(suggestion ? 'agentSuggestion' : 'after')
  const describe = side => label ? `${label} · ${side}` : side
  const folds = blocks?.filter(block => block.folded) ?? []
  const open = state.blocks === blocks ? state.open : new Set()
  const allOpen = open.size === folds.length
  function toggle(block) {
    const next = new Set(open)
    if (!next.delete(block)) next.add(block)
    setState({ blocks, open: next })
  }

  return <div className={blocks ? 'dpm-form' : 'dpm-comparison'}>
    <style>{style}</style>
    <div className="dpm-line dpm-diff-tools">
      {blocks ? <><span className="dpm-red">− {base}</span><span className="dpm-green">＋ {result}</span></>
        : <p>{t('fullComparison')}</p>}
      <span className="dpm-flex"/>
      {folds.length > 0 && <button type="button" className="dpm-button"
        onClick={() => setState({ blocks, open: new Set(allOpen ? [] : folds) })}>
        {t(allOpen ? 'collapseAll' : 'expandAll')}</button>}
      <WhitespaceToggle {...{ show, setShow, t }}/>
    </div>
    {!blocks ? <>
      {(!label || before) && <><h3>{base}</h3><PagedText text={before} label={describe(base)} {...{ show, t }}/></>}
      {(!label || after) && <><h3>{result}</h3><PagedText text={after} label={describe(result)} {...{ show, t }}/></>}
    </> : <pre tabIndex={0} aria-label={describe(t('diff'))} className="dpm-pre dpm-diff">
      {blocks.map((block, i) => {
        const { kind, text, folded } = block
        const expanded = open.has(block)
        return <React.Fragment key={i}>
          {folded && <button type="button" className="dpm-diff-fold" aria-expanded={expanded} onClick={() => toggle(block)}>
            <span aria-hidden="true">{expanded ? '▾ ' : '▸ '}</span>
            {t(expanded ? 'diffCollapse' : 'diffExpand', { count: folded })}</button>}
          {(!folded || expanded) && <span className={kind}>
            <DiffMark kind={kind} t={t}/>
            <span><Text changed={kind !== 'context'} {...{ text, show, t }}/></span></span>}
        </React.Fragment>
      })}
    </pre>}
  </div>
}
