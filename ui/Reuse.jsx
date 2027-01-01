import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MAX_FILE_BYTES } from '../lib/format.js'
import { Button } from './components.jsx'
import { PagedText, WhitespaceToggle } from './PagedText.jsx'
import { DiffMark } from './TextDifference.jsx'
import { lacksFinalNewline, whitespaceText } from './whitespace.js'
import { focusFirst, openDialog } from './review.js'
import { onlyReuseUndo } from './proposals.js'
import { createReuseReader, reuseChange, reuseDifference, reuseGroups, reusePlan,
  reuseStatus, reuseTargetIssue, sameFile, sourceKey, undoReuse } from './reuse.js'
import style from './reuse.css'

function Comparison({ target, source, t }) {
  const diff = useMemo(() => reuseDifference(target, source), [target, source])
  const [index, setIndex] = useState(0)
  const [show, setShow] = useState(false)
  const view = useRef(null), mark = useRef(null)
  useLayoutEffect(() => { setIndex(0) }, [diff])
  useLayoutEffect(() => {
    if (!view.current || !mark.current) return
    // Only scroll this preview; keep the source selector and keyboard focus in place.
    const box = view.current
    box.scrollTop += mark.current.getBoundingClientRect().top - box.getBoundingClientRect().top - 32
  }, [diff, index])
  if (!diff) return <>
    <div className="dpm-line"><p className="dpm-flex">{t('reuseLarge')}</p><WhitespaceToggle {...{ show, setShow, t }}/></div>
    <div className="dpm-reuse-fallback">
      <div className="dpm-reuse-pages"><strong>{t('reuseTarget')}</strong>
        <PagedText label={t('reuseTarget')} text={target} {...{ show, t }}/></div>
      <div className="dpm-reuse-pages"><strong>{t('reuseSource')}</strong>
        <PagedText label={t('reuseSource')} text={source} {...{ show, t }}/></div>
    </div>
  </>
  if (!diff.total) return null
  return <>
    <div className="dpm-line">
      <strong>{t('reuseCompare')}</strong>
      <span>{t('reuseStats', { add: diff.add, del: diff.del })}</span><span className="dpm-flex"/>
      <WhitespaceToggle {...{ show, setShow, t }}/>
      <Button icon="up" label={t('reusePrev')} disabled={diff.total < 2}
        onClick={() => setIndex((index + diff.total - 1) % diff.total)}/>
      <span aria-live="polite">{t('reusePosition', { index: index + 1, total: diff.total })}</span>
      <Button icon="down" label={t('reuseNext')} disabled={diff.total < 2}
        onClick={() => setIndex((index + 1) % diff.total)}/>
    </div>
    <pre className="dpm-diff" ref={view} tabIndex={0} aria-label={t('reuseCompare')}>
      {diff.parts.map(({ kind, text, start, hunk, blankLines }, i) =>
        <span key={i} className={kind} data-current={index === hunk} ref={start && index === hunk ? mark : null}>
          <DiffMark kind={kind} t={t}/>
          <span>{whitespaceText(text, show)}{lacksFinalNewline(text) && kind !== 'context' && <em> ↵ {t('newline')}</em>}</span>
          {!!blankLines && <em>{t('reuseBlankLines', { count: blankLines })}</em>}
        </span>)}
    </pre>
  </>
}

function ReuseBudget({ plan, notice, t }) {
  function outcome(label, bytes, issue) {
    if (bytes == null && !issue) return null
    return <span className={issue ? 'dpm-red' : undefined}>
      {bytes != null && t(label, { bytes })}
      {bytes > MAX_FILE_BYTES ? ` · ${t('insightOver', { count: bytes - MAX_FILE_BYTES })}`
        : issue && t(issue === 'INVALID_TEXT' ? 'reuseInvalidDraft' : issue)}
    </span>
  }
  return <div className="dpm-line" role="status" aria-atomic="true">
    <small>{t(plan.replaceBytes == null ? 'insightUnknown' : 'reuseBudget')}</small>
    {outcome('reuseReplaceBytes', plan.replaceBytes, plan.replaceIssue)}
    {plan.appendIssue === 'reuseAlreadyAppended' ? (!notice || notice === 'reuseUndone') && <small>{t(plan.appendIssue)}</small>
      : outcome('reuseAppendBytes', plan.appendBytes, plan.appendIssue)}
  </div>
}

function ConfirmReplace({ target, source, t, close, accept }) {
  const dialog = useRef(null)
  useLayoutEffect(() => openDialog(dialog.current), [])
  return <dialog className="dpm-confirm" ref={dialog} aria-label={t('reuseReplace')} onCancel={close}>
    <p>{t('reuseQuestion')}</p>
    <p>{t('reuseSource')}<bdi dir="ltr">{source}</bdi></p>
    <p>{t('reuseTarget')}<bdi dir="ltr">{target}</bdi></p>
    <div className="dpm-line">
      <Button onClick={close}>{t('cancel')}</Button>
      <Button variant="danger" onClick={accept}>{t('reuseReplace')}</Button>
    </div>
  </dialog>
}

export function Reuse(props) {
  const { doc, sessionId } = props
  const file = doc.file
  const key = JSON.stringify([sessionId, doc.sessionId, file.workspaceId, file.id, file.path, file.version])
  return <ReuseEditor key={key} {...props}/>
}

function ReuseEditor({ doc, listing, t, sessionId, call, update, onClose, busy, conflict, issue: panelIssue, inEditor, reuseUndo }) {
  const [reader] = useState(createReuseReader)
  const [groupKey, setGroupKey] = useState('')
  const groups = useMemo(() => reuseGroups(listing, sessionId, groupKey), [listing, sessionId, groupKey])
  const status = useMemo(() => reuseStatus(listing, groups), [listing, groups])
  const [id, setId] = useState('')
  const [source, setSource] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [question, setQuestion] = useState(false)
  const [change, setChange] = useState(null)
  const group = groups.find(item => item.key === groupKey)
  const selected = group?.files.find(item => item.id === id)
  const issue = conflict ? 'STALE_VERSION' : reuseTargetIssue(doc, listing, sessionId)
  const invalid = issue || (id && !selected ? 'reuseLost' : selected && sameFile(doc.file, selected) ? 'reuseSame' : null)
  const plan = useMemo(() => source && reusePlan(doc, source), [doc, source])
  const previous = undoReuse(doc, change)
  const ready = !invalid && !pending && source && source.id === selected?.id && !plan.issue
  const canReplace = ready && plan.replace != null

  useLayoutEffect(() => {
    reuseUndo.current = onlyReuseUndo(doc, change)
    return () => { reuseUndo.current = false }
  }, [reuseUndo, doc, change])

  useLayoutEffect(() => {
    // Opening the list cancels pending actions just like a panel request, but
    // neither should erase the last completed change or its undo point.
    setPending(false); setQuestion(false)
    return () => reader.cancel()
  }, [reader, doc, busy, inEditor])
  const selectedKey = sourceKey(selected)
  useLayoutEffect(() => {
    if (!id || (!invalid && selectedKey === sourceKey(source ?? selected))) return
    reader.cancel(); setPending(false); setQuestion(false); setSource(null); setError(null)
  }, [reader, id, invalid, selectedKey, source])

  function reset() {
    reader.cancel(); setId(''); setSource(null); setError(null); setPending(false); setNotice(null); setQuestion(false)
  }
  async function read(nextId, action, confirmed = false) {
    setQuestion(false); setError(null); setNotice(null); setPending(true)
    if (!action) setSource(null)
    const result = await reader.read({ doc, listing, sessionId, groupKey, call }, nextId, action ? source : null)
    if (!result) return
    setPending(false)
    if (result.error) { setSource(null); setError(result.error); return }
    setSource(result.file)
    if (!action) return
    const next = reuseChange(doc, result.file, action, confirmed)
    if (!next || !update(next.after)) return
    setChange(next)
    setNotice(next.notice)
  }
  function undo(event) {
    if (!previous || pending || busy) return
    if (!update(previous)) return
    focusFirst(event.currentTarget.closest('.dpm-reuse'), ['[data-reuse-return]'])
    setChange(null); setNotice('reuseUndone')
  }

  return <section className="dpm-reuse" aria-label={t('reuse')} onKeyDown={event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault(); event.stopPropagation()
    }
  }}>
    <style>{style}</style>
    <div className="dpm-line">
      <strong>{t('reuseTarget')}</strong><bdi dir="ltr" className="dpm-flex">{doc.file.path}</bdi>
      <Button data-reuse-return="" icon="back" onClick={() => { reader.cancel(); onClose() }}>{t('reuseReturn')}</Button>
    </div>
    <div className="dpm-reuse-pick">
      <label>{t('reuseFrom')}
        <select value={group?.key ?? ''} disabled={!groups.length || !!issue}
          onChange={event => { reset(); setGroupKey(event.target.value) }}>
          <option value="">{t('reuseChoose')}</option>
          {groups.map(item => <option value={item.key} key={item.key}>
            {item.key === 'global' ? t('global') : [item.current && t(item.sessionOnly ? 'sessionEntry' : 'current'), item.title, item.path].filter(Boolean).join(' · ')}
          </option>)}
        </select>
      </label>
      <label>{t('reuseSource')}
        <select value={selected?.id ?? ''} disabled={!group || !!issue} onChange={event => {
          const value = event.target.value
          reset(); setId(value)
          if (value) void read(value)
        }}>
          <option value="">{t('reuseChoose')}</option>
          {group?.files.map(item => <option value={item.id} key={item.id}>{item.path}</option>)}
        </select>
      </label>
      <Button label={t('reuseReload')} icon="refresh" disabled={!selected || !!invalid || pending} onClick={() => read(id)}/>
    </div>
    {selected && <bdi dir="ltr">{selected.path}</bdi>}
    {status && <p role="status" className={status === 'registryError' ? 'dpm-red' : 'dpm-hint'}>{t(status)}</p>}
    {pending && <div role="status" className="dpm-loading"><progress aria-label={t('loading')}/>{t('loading')}</div>}
    {!panelIssue && !conflict && (invalid || error) && <div className="dpm-message error" role="alert">{t(invalid || error)}</div>}
    {!invalid && !source && !pending && selected && <div className="dpm-line">
      <Button onClick={() => read(id)}>{t('reuseReload')}</Button>
    </div>}
    {notice && !(issue && notice === 'reuseRestored') && <div className="dpm-message ok" role="status">{t(notice)}</div>}
    {!invalid && source && <>
      {plan.issue && <p role="status">{t(plan.issue)}</p>}
      {(!plan.issue || plan.issue === 'reuseBlank') && <Comparison key={JSON.stringify([selectedKey, source.version])}
        target={doc.text} source={source.text} t={t}/>}
      {!plan.issue && <ReuseBudget {...{ plan, notice, t }}/>}
    </>}
    <p>{t('reuseNote')}</p>
    <div className="dpm-line">
      {previous && <Button data-reuse-undo="" disabled={pending} onClick={undo}>{t('reuseUndo')}</Button>}
      <span className="dpm-flex"/>
      <Button disabled={!canReplace} onClick={() => setQuestion(true)}>{t('reuseReplace')}</Button>
      <Button icon="add" variant="primary" disabled={!ready || plan.append == null}
        onClick={() => read(id, 'append')}>{t('reuseAppend')}</Button>
    </div>
    {question && canReplace && <ConfirmReplace target={doc.file.path} source={source.path} t={t}
      close={() => setQuestion(false)} accept={() => read(id, 'replace', true)}/>}
  </section>
}
