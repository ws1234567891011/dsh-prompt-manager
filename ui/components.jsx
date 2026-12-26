import React from 'react'
import { compare, leaf, move, projectGroups, ruleChanges, summary } from './model.js'
import { visibleGroups } from './navigation.js'
import { ProjectSearch } from './ProjectSearch.jsx'
import { MAX_RULES } from '../lib/shared.js'
import { draftKey, MAX_DRAFTS } from './drafts.js'

const paths = {
  prompt: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-3.25A2 2 0 0 1 3 16V6a2 2 0 0 1 2-2Z M7 8l3 3-3 3m6 0h4',
  add: 'M5 12h14M12 5v14', refresh: 'M20 10a8 8 0 1 0-1.8 7M20 4v6h-6',
  file: 'M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9l-6-6Zm0 0v6h6M9 13h6m-6 4h4',
  up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6', back: 'm14 6-6 6 6 6',
  remove: 'M4 6h16m-11 0V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm13 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2.3 5.3 5.3 5.3',
  right: 'm9 6 6 6-6 6',
}

export function Icon({ name = 'prompt', size = 16 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
}

export function Button({ icon, children, label, variant = '', ...rest }) {
  return <button type="button" className={'dpm-button ' + variant} aria-label={label} title={label} {...rest}>
    {icon && <Icon name={icon}/>}{children}</button>
}

function FileRows({ files, group, t, selected, selectFile }) {
  const nested = group && group.projectRoot !== group.path
  return files.map((file, i) => {
    const relative = nested && file.directory.slice(group.projectRoot.length).replace(/^[\\/]/, '')
    return <React.Fragment key={file.id}>
      {nested && file.directory !== files[i - 1]?.directory &&
        <div className="dpm-folder" title={file.directory}><Icon name="folder" size={14}/>
          <span>{relative || leaf(file.directory)}</span></div>}
      <button type="button" className="dpm-row" title={file.path + (file.reason ? ' · ' + t(file.reason) : '')}
        aria-pressed={selected === file.id} onClick={() => selectFile(file)}>
        <Icon name="file"/><span className="dpm-name">{group ? '' : leaf(file.directory) + '/'}{file.name}</span>
        <small className={file.status}>{t(file.status)}</small>
      </button>
    </React.Fragment>
  })
}

function Projects({ t, listing, selected, selectFile, retryProject, drafts }) {
  const [query, setQuery] = React.useState('')
  const [status, setStatus] = React.useState('all')
  const [sort, setSort] = React.useState('name')
  const [overrides, setOverrides] = React.useState({})
  const groups = React.useMemo(() => projectGroups(listing), [listing])
  const signature = JSON.stringify([...drafts.keys()].sort())
  const visible = React.useMemo(() => visibleGroups(groups, query, status, sort, drafts), [groups, query, status, sort, signature])
  const filtering = !!query.trim() || status !== 'all'
  const loading = listing.indexPending || groups.some(group => group.pending)
  const expanded = group => overrides[group.key] ?? (filtering || group.current || group.files.some(f => f.id === selected))
  const expandable = visible.filter(group => !group.projectIssue && group.files.length)
  const allOpen = expandable.every(expanded)
  function toggleAll() {
    setOverrides(Object.fromEntries(expandable.map(group => [group.key, !allOpen])))
  }
  return <section className="dpm-group dpm-projects">
    <h3>{t('projects')}<span aria-live="polite">{filtering ? `${visible.length} / ${groups.length}` : groups.length}</span></h3>
    <div className="dpm-search"><Icon name="search" size={15}/>
      <input type="search" placeholder={t('searchProjects')} aria-label={t('searchProjects')} value={query}
        onChange={event => { setQuery(event.target.value); setOverrides({}) }}/></div>
    <div className="dpm-project-options">
      <select aria-label={t('filterStatus')} value={status} onChange={e => { setStatus(e.target.value); setOverrides({}) }}>
        {['all', 'exists', 'missing', 'unavailable', 'dirty'].map(key => <option value={key} key={key}>{t(key)}</option>)}
      </select>
      <select aria-label={t('sortBy')} value={sort} onChange={e => setSort(e.target.value)}>
        <option value="name">{t('byName')}</option><option value="count">{t('byCount')}</option>
      </select>
      {expandable.length > 0 && <button type="button" onClick={toggleAll}>{t(allOpen ? 'collapseAll' : 'expandAll')}</button>}
    </div>
    {loading && <p role="status">{t('loadingProjects')}</p>}
    {listing.registryError && <p role="alert" className="dpm-red">{t('registryError')}</p>}
    {listing.projectIssue === 'remote' && <p>{t('project-remote')}</p>}
    {visible.map(group => {
      const open = expanded(group) && !group.projectIssue && group.files.length > 0
      const active = group.files.some(file => file.id === selected)
      return <div key={group.key} className="dpm-project">
        <button type="button" className="dpm-project-toggle" title={`${group.title}\n${group.path}`}
          aria-expanded={open} data-selected={active} disabled={!!group.projectIssue || !group.files.length}
          onClick={() => setOverrides({ ...overrides, [group.key]: !open })}>
          <Icon size={14} name={open ? 'down' : 'right'}/>
          <span className="dpm-project-heading"><span className="dpm-project-name">{group.title || leaf(group.path)}</span>
            {group.current && <small>{t(group.sessionOnly ? 'sessionEntry' : 'current')}</small>}</span>
          <small className={group.projectIssue ? 'unavailable' : group.count ? 'exists' : ''}>
            {group.pending ? t('loading') : group.projectIssue ? t('unavailable') : t('existingCount', { count: group.count })}</small>
          <span className="dpm-project-path" dir="rtl"><bdi dir="ltr">{group.path}</bdi></span>
        </button>
        {group.workspaceId && !group.pending && (group.retry || group.projectIssue || group.files.some(f => f.status === 'unavailable')) &&
          <Button onClick={() => retryProject(group.workspaceId)}>{t('retryProject')}</Button>}
        {open && <div className="dpm-project-files">
          <FileRows {...{ group, selected, selectFile, t }} files={group.files}/>
        </div>}
      </div>
    })}
    {!visible.length && !listing.registryError && !loading && <p>{t(groups.length ? 'noMatches' : 'noProjects')}</p>}
    {groups.length > 0 && <p className="dpm-hint">{t('projectHint')}</p>}
  </section>
}

export function Library({ t, listing, doc, select, selectFile, add, ruleDraft, drafts, resume, retryProject, call, onHit }) {
  const rules = ruleDraft.rules
  const selected = doc.kind === 'rules' ? doc.selected : null
  return <nav className="dpm-library" aria-label={t('title')}>
    {!!drafts.size && <section className="dpm-group">
      <h3>{t('dirty')}<span>{drafts.size} / {MAX_DRAFTS}</span></h3>
      {Array.from(drafts, ([key, draft]) => <button type="button" key={key} className="dpm-row"
        aria-pressed={key === draftKey(doc)} title={draft.file?.path ?? t('rules')} onClick={() => resume(draft)}>
        <Icon name={draft.file ? 'file' : 'prompt'}/><span className="dpm-name" dir="rtl"><bdi dir="ltr">{draft.file?.path ?? t('rules')}</bdi></span>
      </button>)}
      <p>{t('draftNote')}</p>
    </section>}
    <section className="dpm-group">
      <h3>{t('rules')}<span>{rules.length}</span></h3>
      {rules.map((rule, index) => <button type="button" key={rule.id} className="dpm-row"
        aria-pressed={selected === rule.id} onClick={() => select(rule.id)} title={rule.name}>
        <span className="dpm-number">{index + 1}</span><span className="dpm-name">{rule.name || t('unnamed')}</span>
        <small className={rule.enabled ? 'enabled' : ''}>{t(rule.enabled ? 'on' : 'off')}</small>
      </button>)}
      <button type="button" className="dpm-row dpm-add" disabled={rules.length >= MAX_RULES} onClick={add}>
        <Icon name="add"/>{t('newRule')}</button>
      <button type="button" className="dpm-row" onClick={() => select(selected ?? rules[0]?.id, 'preview')}>
        <Icon name="eye"/>{t('preview')}</button>
    </section>
    <section className="dpm-group"><h3>{t('global')}</h3>
      <FileRows t={t} files={listing.files.filter(file => file.scope === 'global')} selected={doc.file?.id} selectFile={selectFile}/>
    </section>
    <ProjectSearch {...{ t, listing, call, onHit }}/>
    <Projects {...{ t, listing, selectFile, drafts, retryProject }} selected={doc.file?.id}/>
  </nav>
}

export function RuleEditor({ t, doc, update, add, confirm }) {
  const index = doc.rules.findIndex(r => r.id === doc.selected)
  const rule = doc.rules[index]
  if (!rule) return <div className="dpm-empty">
    <div className="dpm-mark"><Icon size={28}/></div>
    <h2>{t('empty')}</h2><p>{t(doc.base.length ? 'noRulesLeft' : 'intro')}</p>
    <Button variant="primary" icon="add" onClick={add}>{t('first')}</Button>
    {!doc.base.length && <p>{t('emptyFiles')}</p>}
  </div>
  const change = patch => update({ ...doc, rules: doc.rules.map(r => r === rule ? { ...r, ...patch } : r) })
  const reorder = by => update({ ...doc, rules: move(doc.rules, index, by) })
  function remove() {
    confirm(t('removeQ', { name: rule.name || t('unnamed') }), t('remove'), () => {
      const rules = doc.rules.filter(r => r !== rule)
      update({ ...doc, rules, selected: (rules[index] ?? rules.at(-1))?.id ?? null })
    })
  }
  return <div className="dpm-form" key={rule.id}>
    <div className="dpm-line">
      <label htmlFor="dpm-name">{t('ruleName')}</label>
      <span className="dpm-flex"/>
      <button type="button" role="switch" aria-checked={rule.enabled} className="dpm-toggle"
        onClick={() => change({ enabled: !rule.enabled })}>
        {t(rule.enabled ? 'on' : 'off')}<span/></button>
      <Button label={t('up')} icon="up" disabled={!index} onClick={() => reorder(-1)}/>
      <Button label={t('down')} icon="down" disabled={index === doc.rules.length - 1} onClick={() => reorder(1)}/>
      <Button label={t('remove')} icon="remove" variant="danger-icon" onClick={remove}/>
    </div>
    <input id="dpm-name" type="text" value={rule.name} autoFocus={!rule.name}
      placeholder={t('nameHint')} onChange={event => change({ name: event.target.value })}/>
    <label htmlFor="dpm-text">{t('ruleBody')}</label>
    <textarea id="dpm-text" value={rule.text} spellCheck={false} placeholder={t('ruleHint')}
      onChange={event => change({ text: event.target.value })}/>
    <small>{t('chars', { n: rule.text.length })}</small>
  </div>
}

export function FileEditor({ t, doc, update }) {
  if (!doc.editing) return <div className="dpm-empty"><Icon name="file" size={30}/>
    <h2>{t('missing')}</h2><p>{t('missingNote')}</p>
    <Button variant="primary" icon="add" onClick={() => update({ ...doc, editing: true })}>{t('create')}</Button>
  </div>
  return <div className="dpm-form">
    <label htmlFor="dpm-text">{t('fileBody')}</label>
    <textarea id="dpm-text" spellCheck={false} autoFocus={doc.file.version === null} value={doc.text}
      placeholder={t('fileHint')} onChange={event => update({ ...doc, text: event.target.value })}/>
    <small>{t('chars', { n: doc.text.length })}</small>
  </div>
}

export function PromptPreview({ rules, t }) {
  const { active } = summary(rules)
  return <div className="dpm-form"><p>{t('previewNote')}</p>
    <pre className="dpm-pre">{active || t('previewEmpty')}</pre></div>
}

export function Difference({ doc, latest, t }) {
  if (doc.kind === 'file' && doc.editing && (latest ?? doc.file).version === null && doc.text === '') {
    return <div className="dpm-empty">{t('emptyFile')}</div>
  }
  if (doc.kind === 'file') return <TextDifference before={latest?.text ?? doc.file.text} after={doc.text} conflict={!!latest} t={t}/>
  const changes = ruleChanges(latest?.rules ?? doc.base, doc.rules)
  const heading = r => `${r.position}. [${t(r.enabled ? 'on' : 'off')}] ${r.name || t('unnamed')}`
  if (!changes.length) return <div className="dpm-empty">{t('noChanges')}</div>
  return <div className="dpm-rule-diffs">
    {changes.map(({ id, from, to, type }) => <section key={id}>
      <h3>{t(type)}</h3>
      {from && <div className="dpm-red">− {heading(from)}</div>}
      {to && <div className="dpm-green">＋ {heading(to)}</div>}
      {from?.text !== to?.text ? <TextDifference t={t} before={from?.text ?? ''} after={to?.text ?? ''} conflict={!!latest}/>
        : from?.enabled !== to?.enabled && <pre>{to.text}</pre>}
    </section>)}
  </div>
}

function TextDifference({ before, after, conflict, t }) {
  const parts = React.useMemo(() => compare(before, after), [before, after])
  const base = t(conflict ? 'latest' : 'before')
  if (!parts) return <div className="dpm-comparison"><p>{t('fullComparison')}</p>
    <h3>{base}</h3><pre>{before}</pre><h3>{t('after')}</h3><pre>{after}</pre></div>
  if (!parts.length) return <div className="dpm-empty">{t('noChanges')}</div>
  return <div className="dpm-form">
    <div className="dpm-line"><span className="dpm-red">− {base}</span><span className="dpm-green">＋ {t('after')}</span></div>
    <pre className="dpm-pre dpm-diff">{parts.map(({ kind, text }, i) =>
      <span className={kind} key={i}><b aria-hidden="true">{kind === 'add' ? '+' : kind === 'del' ? '−' : ' '}</b>
        <span>{text.replace(/\n$/, '')}{!text.endsWith('\n') && kind !== 'context' && <em> ↵ {t('newline')}</em>}</span></span>)}</pre>
  </div>
}
