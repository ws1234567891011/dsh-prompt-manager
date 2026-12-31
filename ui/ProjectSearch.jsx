import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SEARCH_LIMITS } from '../lib/shared.js'
import { createFindRunner, findProjects, groupHits, scopeResult, scopeUnavailable, searchScope, searchSummary, validFindQuery } from './find.js'
import style from './find.css'

const batch = 40
const limits = { hits: 'findHits', files: 'findFiles', bytes: 'findBytes' }

function Scope({ t, projects, checked, change, scope, running }) {
  const [filter, setFilter] = useState('')
  const [count, setCount] = useState(batch)
  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase().replaceAll('\\', '/')
    return [...projects.values()].filter(item => !term ||
      `${item.title ?? ''}\n${item.path || checked.get(item.workspaceId) || ''}`.toLowerCase().replaceAll('\\', '/').includes(term))
  }, [projects, checked, filter])
  function toggle({ workspaceId, path }) {
    const next = new Map(checked)
    if (next.has(workspaceId)) next.delete(workspaceId)
    else next.set(workspaceId, path)
    change(next)
  }
  return <details className="dpm-find-scope" ref={scope}>
    <summary>{checked.size ? t('findChosen', { count: checked.size }) : t('findChoose')}</summary>
    {(filter || projects.size > 6) && <div className="dpm-search">
      <input type="search" value={filter} placeholder={t('findFilter')} aria-label={t('findFilter')}
        onChange={event => { setFilter(event.target.value); setCount(batch) }}/>
    </div>}
    <div className="dpm-find-options" role="group" aria-label={t('findChoose')}>
      {visible.slice(0, count).map(item => {
        const selected = checked.has(item.workspaceId)
        const path = item.path || checked.get(item.workspaceId)
        const unavailable = scopeUnavailable(item)
        return <label key={item.workspaceId} title={path}>
          <input type="checkbox" disabled={running || (!selected && (unavailable || checked.size >= SEARCH_LIMITS.projects))}
            checked={selected} onChange={() => toggle(item)}/>
          <span className="dpm-name">{item.title || path || item.workspaceId}</span>
          {unavailable && <small className="unavailable">{t('unavailable')}</small>}
          <span className="dpm-project-path" dir="rtl"><bdi dir="ltr">{path}</bdi></span>
        </label>
      })}
      {!visible.length && <p>{t('findNoOptions')}</p>}
      {visible.length > count && <button type="button" onClick={() => setCount(count + batch)}>
        {t('findMore', { count: visible.length - count })}</button>}
    </div>
    {checked.size >= SEARCH_LIMITS.projects && <p>{t('findMax')}</p>}
    {checked.size > 0 && <button type="button" disabled={running} onClick={() => change(new Map())}>{t('findClear')}</button>}
  </details>
}

function Snippet({ hit: { snippet, range: { start, end } } }) {
  return <>{snippet.slice(0, start)}<mark>{snippet.slice(start, end)}</mark>{snippet.slice(end)}</>
}

function Results({ t, result, projects, query, caseSensitive, onHit, currentHit }) {
  const { stats, running, limit, hits, skipped } = result
  const summary = useMemo(() => searchSummary(result), [result])
  const groups = useMemo(() => groupHits(hits ?? []), [hits])
  const measuring = stats && stats.projects < stats.totalProjects
  return <>
    <div role="status">
      {running && <div className="dpm-loading">{t('findSearching')}
        <progress aria-label={t('findSearching')} value={measuring ? stats.projects : undefined} max={stats?.totalProjects}/>
      </div>}
      {stats && <p>{t(summary.label, { projects: stats.projects, total: stats.totalProjects, files: summary.files, hits: stats.hits })}</p>}
      {stats?.duplicates > 0 && <p>{t('findDuplicates', { count: stats.duplicates })}</p>}
      {limit && <p className="dpm-find-warning">{t(limits[limit])}</p>}
      {result.note && <p>{t(result.note)}</p>}
      {summary.empty && <p>{t(summary.empty)}</p>}
      {summary.partial && !limit && <p className="dpm-find-warning">{t('findPartial')}</p>}
    </div>
    {result.error && <p role="alert" className="dpm-red">{t(result.error)}</p>}
    {skipped?.length > 0 && <details>
      <summary>{t('findSkipped', { count: skipped.length })}</summary>
      <div className="dpm-find-skipped" tabIndex={0}>
        {skipped.map(({ workspaceId, path, reason }, i) => <p key={i}>
          <bdi dir="ltr">{path || projects.get(workspaceId)?.path || workspaceId}</bdi> · {t(reason === 'STALE_VERSION' ? 'findChanged' : reason)}
        </p>)}
      </div>
    </details>}
    {groups.size > 0 && <div className="dpm-find-results">
      {[...groups].map(([id, files]) => {
        const project = projects.get(id)
        return <details key={id} open>
          <summary title={project?.path}>{project?.title || project?.path || id}</summary>
          {files.map(({ path, lines }) => <div className="dpm-find-file" key={path}>
            <bdi dir="ltr">{path}</bdi>
            {[...lines.values()].map(hit => <button type="button" key={hit.line} className="dpm-row"
              aria-current={hit === currentHit ? 'true' : undefined} onClick={() => onHit(hit, query, caseSensitive)}>
              <small>{t('findPosition', { line: hit.line, column: hit.column })}</small>
              <span dir="auto"><Snippet hit={hit}/></span>
            </button>)}
          </div>)}
        </details>
      })}
    </div>}
  </>
}

export function ProjectSearch({ t, listing, call, onHit, onScopeChange, currentHit }) {
  const runner = useMemo(createFindRunner, [])
  const scope = useRef(null)
  const [checked, setChecked] = useState(() => new Map())
  const [query, setQuery] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [result, setResult] = useState({})
  const projects = useMemo(() => findProjects(listing), [listing])
  const { workspaceIds, status } = useMemo(() => searchScope(listing, projects, checked), [listing, projects, checked])
  const running = !!result.running
  const valid = validFindQuery(query)
  const ready = valid && workspaceIds.length > 0 && !status && !running

  useLayoutEffect(() => runner.cancel, [runner])
  useLayoutEffect(() => {
    // Project metadata can arrive in batches. Invalidate only when a selected
    // identity or its path changes, not when an unrelated file gets refreshed.
    if (!status) return
    runner.cancel()
    if (status === 'findScopeChanged') {
      setChecked(new Map(workspaceIds.map(id => [id, checked.get(id)])))
    }
    setResult(previous => scopeResult(previous, status))
  }, [runner, workspaceIds, checked, status])

  function search(event) {
    event.preventDefault()
    if (!ready) return
    scope.current.open = false
    const scopeKeys = workspaceIds.map(id => projects.get(id).scopeKey)
    void runner.run(call, { workspaceIds, scopeKeys, query, caseSensitive }, next => {
      setResult(next)
      if (next.changedWorkspaceIds || next.unavailableWorkspaceIds) onScopeChange(projects, next)
    })
  }
  function cancel(event) {
    event.preventDefault()
    runner.cancel(); setResult({ note: 'findStopped' })
  }
  return <section className="dpm-group dpm-find" onKeyDown={event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault(); event.stopPropagation()
    }
  }}>
    <style>{style}</style>
    <h3>{t('findTitle')}</h3>
    {!projects.size ? <p role="status">{t(status ?? result.error ?? 'findNoProjects')}</p> : <>
      <Scope {...{ t, projects, checked, scope, running }} change={next => { setChecked(next); setResult({}) }}/>
      <form role="search" aria-label={t('findTitle')} onSubmit={search}>
        <div className="dpm-search">
          <input type="search" placeholder={t('findQuery')} aria-label={t('findQuery')} value={query}
            autoComplete="off" spellCheck={false} readOnly={running} aria-invalid={!!query && !valid}
            aria-describedby={query && !valid ? 'dpm-find-invalid' : query || checked.size ? 'dpm-find-hint' : undefined}
            onChange={event => { setQuery(event.target.value); setResult({}) }}/>
        </div>
        {query && !valid && <p id="dpm-find-invalid" className="dpm-red">{t('findInvalid')}</p>}
        <div className="dpm-project-options">
          <label><input type="checkbox" checked={caseSensitive} disabled={running}
            onChange={event => { setCaseSensitive(event.target.checked); setResult({}) }}/>{t('findCase')}</label>
          <button type={running ? 'button' : 'submit'} onClick={running ? cancel : undefined} disabled={!running && !ready}>
            {t(running ? 'cancel' : 'findStart')}</button>
        </div>
      </form>
      {(query || checked.size > 0) && <p id="dpm-find-hint" className="dpm-find-hint">
        {valid && !checked.size && <strong>{t('findNeedProjects')} </strong>}{t('findHint')}</p>}
      {status === 'findScopeUnavailable' && <p role="alert" className="dpm-red">{t(status)}</p>}
      <Results {...{ t, result, projects, query, caseSensitive, onHit, currentHit }}/>
    </>}
  </section>
}
