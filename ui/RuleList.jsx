import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MAX_ACTIVE_BYTES, MAX_RULES, MAX_TOTAL_BYTES } from '../lib/shared.js'
import { bulkFeedback, duplicateRule, filterRules, previewBulk, selectedRuleIds } from './bulk.js'
import { openDialog } from './review.js'
import style from './bulk.css'

function BulkProblem({ t, result, visible, locate, inline = false }) {
  const alert = useRef(null)
  const [failed, setFailed] = useState(null)
  const { message, action, hidden } = bulkFeedback(t, result, visible)
  // A copy button may be dozens of rows below the error. Put the message
  // and its next keyboard action in reach, without stealing dialog focus.
  useLayoutEffect(() => {
    if (inline && result.problem !== 'bulkStale') alert.current?.focus()
  }, [inline, result])
  return <div className="dpm-bulk-problem">
    <p ref={alert} tabIndex={inline ? -1 : undefined} role="alert" aria-atomic="true" id="dpm-bulk-error" className="dpm-red">
      {message}{failed === result && ` ${t('bulkLocateFailed')}`}
    </p>
    {action && <button type="button" className="dpm-button" aria-describedby="dpm-bulk-error"
      onClick={() => { if (!locate(result.target, hidden)) setFailed(result) }}>{action}</button>}
  </div>
}

function BulkReview({ t, review, total, cancel, confirm, visible, locate }) {
  const ref = useRef(null)
  useLayoutEffect(() => openDialog(ref.current), [])
  const { before, after, totalBytes, enabled, changes, count, problem } = review
  const title = t(enabled ? 'bulkEnableTitle' : 'bulkDisableTitle')
  return <dialog className="dpm-confirm dpm-bulk-review" ref={ref} aria-label={title} onCancel={cancel}
    aria-describedby={problem ? 'dpm-bulk-error' : undefined}
    onKeyDown={event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault(); event.stopPropagation()
      }
    }}>
    <h2>{title}</h2>
    <p>{t('bulkImpact', { count, changes: changes.length })}</p>
    <dl>
      <dt>{t('bulkActive')}</dt><dd>{before.count} → {after.count} / {total}</dd>
      <dt>{t('bulkBytes')}</dt><dd className={after.bytes > MAX_ACTIVE_BYTES ? 'dpm-red' : ''}>
        {before.bytes} → {after.bytes} / {MAX_ACTIVE_BYTES}</dd>
      <dt>{t('bulkTotal')}</dt><dd className={totalBytes > MAX_TOTAL_BYTES ? 'dpm-red' : ''}>
        {totalBytes} / {MAX_TOTAL_BYTES}</dd>
    </dl>
    {!!changes.length && <ul tabIndex={0} aria-label={title}>
      {changes.map(({ position, name }) => <li key={position}>
        <span>{position}. {name || t('unnamed')}</span>
        <small>{t(enabled ? 'off' : 'on')} → {t(enabled ? 'on' : 'off')}</small>
      </li>)}
    </ul>}
    {problem ? <BulkProblem {...{ t, visible, locate }} result={review}/> : <p>{t('bulkDraftOnly')}</p>}
    <div className="dpm-line">
      <button type="button" className="dpm-button" onClick={cancel}>{t('cancel')}</button>
      <button type="button" className="dpm-button primary" disabled={!!problem} onClick={confirm}>{t('bulkConfirm')}</button>
    </div>
  </dialog>
}

export function RuleList({ t, rulesDoc, active, select, add, onChange, mergingRules, locateProblem }) {
  const { rules, selected, revision } = rulesDoc
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [checked, setChecked] = useState(() => new Set())
  const [review, setReview] = useState(null)
  const [problem, setProblem] = useState(null)
  const visible = useMemo(() => filterRules(rules, query, status), [rules, query, status])
  const ids = useMemo(() => selectedRuleIds(visible, checked), [visible, checked])
  const all = useRef(null)
  const full = rules.length >= MAX_RULES
  const filtering = !!query.trim() || status !== 'all'
  const stale = review && !review.current(rulesDoc, ids)

  useLayoutEffect(() => { setProblem(null) }, [rules, revision, mergingRules])
  useLayoutEffect(() => {
    if (all.current) all.current.indeterminate = ids.length > 0 && ids.length < visible.length
    // A rename, removal or toggle in the editor can hide a checked row too.
    if (ids.length < checked.size) setChecked(new Set(ids))
    if (stale) { setReview(null); setProblem({ problem: 'bulkStale' }) }
  }, [ids, visible, checked, stale])
  useLayoutEffect(() => { setChecked(new Set()); setReview(null) }, [revision, mergingRules])

  function filter(nextQuery = '', nextStatus = 'all') {
    setQuery(nextQuery); setStatus(nextStatus); setChecked(new Set()); setProblem(null); setReview(null)
  }
  function checkAll(value) {
    setChecked(new Set(value ? visible.map(({ rule }) => rule.id) : [])); setProblem(null)
  }
  function toggle(id) {
    const next = new Set(checked)
    if (next.has(id)) next.delete(id); else next.add(id)
    setChecked(next); setProblem(null)
  }
  function preview(enabled) {
    setProblem(null); setReview(previewBulk(rulesDoc, ids, enabled))
  }
  function locate(target, hidden) {
    if (review && !review.current(rulesDoc, ids)) return false
    if (!locateProblem(target)) return false
    if (hidden) filter()
    else { setProblem(null); setReview(null) }
    return true
  }
  function confirm() {
    const next = review.confirm(rulesDoc, ids)
    setReview(null)
    if (!next) { setProblem({ problem: 'bulkStale' }); return }
    if (onChange(next)) setChecked(new Set())
  }
  function copy(id) {
    const result = duplicateRule(rulesDoc, id, t('bulkCopySuffix'))
    if (result.problem) { setProblem(result); return }
    if (onChange(result.doc)) setChecked(new Set())
  }
  if (mergingRules) return <section className="dpm-group dpm-rules">
    <h3>{t('rules')}</h3>
    <button type="button" className="dpm-row dpm-add" aria-pressed={active} onClick={() => select(selected)}>{t('mergeResume')}</button>
    <p>{t('mergeLocked')}</p>
  </section>
  return <section className="dpm-group dpm-rules">
    <style>{style}</style>
    <h3>{t('rules')}<span aria-live="polite">{filtering ? `${visible.length} / ${rules.length}` : rules.length}</span></h3>
    {(!!rules.length || filtering) && <>
      <div className="dpm-search">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input type="search" placeholder={t('bulkSearch')} aria-label={t('bulkSearch')} value={query}
          onChange={event => filter(event.target.value, status)}/>
      </div>
      <div className="dpm-rule-status" role="group" aria-label={t('bulkStatus')}>
        {[['all', 'bulkAll'], ['on', 'bulkOn'], ['off', 'bulkOff']].map(([key, label]) =>
          <button key={key} type="button" aria-pressed={key === status}
            onClick={() => { if (status !== key) filter(query, key) }}>{t(label)}</button>)}
      </div>
    </>}
    {(!!visible.length || problem) && <div className="dpm-rule-bulk">
      {!!visible.length && <div className="dpm-line"><label><input type="checkbox" ref={all} checked={ids.length === visible.length}
        onChange={event => checkAll(event.target.checked)}/>
        {t('bulkSelectAll', { count: visible.length })}</label>
        <span role="status">{t('bulkSelected', { count: ids.length })}</span>
      </div>}
      {!!ids.length && <>
        <small>{t('bulkScope')}</small>
        <div className="dpm-line">
          <button type="button" className="dpm-button" onClick={() => preview(true)}>{t('bulkEnable')}</button>
          <button type="button" className="dpm-button" onClick={() => preview(false)}>{t('bulkDisable')}</button>
        </div>
      </>}
      {problem && <BulkProblem {...{ t, visible, locate }} result={problem} inline/>}
    </div>}
    {visible.map(({ rule, position }) => {
      const name = rule.name || t('unnamed')
      const copyLabel = t('bulkCopy', { position, name })
      return <div className="dpm-rule-item" key={rule.id}>
        <label><input type="checkbox" checked={checked.has(rule.id)} aria-label={t('bulkSelect', { position, name })}
          onChange={() => toggle(rule.id)}/></label>
        <button type="button" className="dpm-row" aria-pressed={active && selected === rule.id}
          onClick={() => select(rule.id)} title={name}>
          <span className="dpm-number">{position}</span><span className="dpm-name">{name}</span>
          <small className={rule.enabled ? 'enabled' : ''}>{t(rule.enabled ? 'on' : 'off')}</small>
        </button>
        <button type="button" className="dpm-copy-rule" onClick={() => copy(rule.id)} disabled={full}
          aria-label={copyLabel} title={full ? t('RULE_LIMIT') : copyLabel}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/></svg>
        </button>
      </div>
    })}
    {filtering && !visible.length && <p>{t('bulkEmpty')}</p>}
    {filtering && <button type="button" className="dpm-row" onClick={() => filter()}>{t('bulkReset')}</button>}
    {full && <p>{t('RULE_LIMIT')}</p>}
    <button type="button" className="dpm-row dpm-add" disabled={full} onClick={() => { if (add()) setChecked(new Set()) }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M5 12h14M12 5v14"/></svg>{t('newRule')}</button>
    <button type="button" className="dpm-row" onClick={() => select(selected ?? rules[0]?.id, 'preview')}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>{t('preview')}</button>
    {review && !stale && <BulkReview {...{ t, review, visible, locate, confirm }} total={rules.length} cancel={() => setReview(null)}/>}
  </section>
}
