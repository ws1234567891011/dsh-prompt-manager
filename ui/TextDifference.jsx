import React, { useMemo, useState } from 'react'
import { differenceBlocks, lacksFinalNewline, whitespaceText } from './whitespace.js'
import style from './whitespace.css'

function Text({ text, show, t, changed = true }) {
  const value = useMemo(() => whitespaceText(text, show), [text, show])
  return <>{value}{changed && lacksFinalNewline(text) && <em className="dpm-diff-end"> ↵ {t('newline')}</em>}</>
}

export function TextDifference({ before, after, conflict, t }) {
  const blocks = useMemo(() => differenceBlocks(before, after), [before, after])
  const [show, setShow] = useState(false)
  const [state, setState] = useState({})
  if (blocks && !blocks.length) return <div className="dpm-empty">{t('noChanges')}</div>

  const base = t(conflict ? 'latest' : 'before')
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
      {blocks ? <><span className="dpm-red">− {base}</span><span className="dpm-green">＋ {t('after')}</span></>
        : <p>{t('fullComparison')}</p>}
      <span className="dpm-flex"/>
      {folds.length > 0 && <button type="button" className="dpm-button"
        onClick={() => setState({ blocks, open: new Set(allOpen ? [] : folds) })}>
        {t(allOpen ? 'collapseAll' : 'expandAll')}</button>}
      <button type="button" className="dpm-button" aria-pressed={show} onClick={() => setShow(!show)}>
        {show && '✓ '}{t('diffWhitespace')}</button>
    </div>
    {!blocks ? <>
      <h3>{base}</h3><pre tabIndex={0} aria-label={base}><Text text={before} {...{ show, t }}/></pre>
      <h3>{t('after')}</h3><pre tabIndex={0} aria-label={t('after')}><Text text={after} {...{ show, t }}/></pre>
    </> : <pre tabIndex={0} aria-label={t('diff')} className="dpm-pre dpm-diff">
      {blocks.map((block, i) => {
        const { kind, text, folded } = block
        const expanded = open.has(block)
        return <React.Fragment key={i}>
          {folded && <button type="button" className="dpm-diff-fold" aria-expanded={expanded} onClick={() => toggle(block)}>
            <span aria-hidden="true">{expanded ? '▾ ' : '▸ '}</span>
            {t(expanded ? 'diffCollapse' : 'diffExpand', { count: folded })}</button>}
          {(!folded || expanded) && <span className={kind}>
            <b aria-hidden="true">{kind === 'add' ? '+' : kind === 'del' ? '−' : ' '}</b>
            <span><Text changed={kind !== 'context'} {...{ text, show, t }}/></span></span>}
        </React.Fragment>
      })}
    </pre>}
  </div>
}
