import React from 'react'
import { leaf, move, projectGroups, summary } from './model.js'
import { PageControls, PagedText, WhitespaceToggle } from './PagedText.jsx'
import { focusFirst, RULE_PAGE_SIZE, ruleReview } from './review.js'
import { reviewKey } from './paging.js'
import { displayName } from './whitespace.js'
import { TextDifference } from './TextDifference.jsx'
import { visibleGroups } from './navigation.js'
import { ProjectSearch } from './ProjectSearch.jsx'
import { RuleList } from './RuleList.jsx'
import { editRuleInput, ruleTextView } from './rule-text.js'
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
      <button type="button" className="dpm-row dpm-file-row" title={file.path + (file.reason ? ' · ' + t(file.reason) : '')}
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
          <small className={group.projectIssue || group.retry || status === 'unavailable' ? 'unavailable' : group.count ? 'exists' : ''}>
            {group.pending ? t('loading') : group.retry ? t('projectReadFailed') : group.projectIssue ? t('unavailable')
              : status === 'unavailable' ? t('unavailableCount', { count: group.files.length }) : t('existingCount', { count: group.count })}</small>
          <span className="dpm-project-path" dir="rtl"><bdi dir="ltr">{group.path}</bdi></span>
        </button>
        {group.scopeChanged ? <p>{t('projectMoved')}</p> : group.workspaceId && !group.pending && (group.retry || group.projectIssue || group.files.some(f => f.status === 'unavailable')) &&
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

export function Library({ t, listing, doc, select, selectFile, add, ruleDraft, mergingRules, editRules, locateProblem, drafts, isMerging, resume, retryProject, call, onHit, onScopeChange, currentHit }) {
  return <nav className="dpm-library" aria-label={t('title')}>
    {!!drafts.size && <section className="dpm-group">
      <h3>{t('dirty')}<span>{drafts.size} / {MAX_DRAFTS}</span></h3>
      {Array.from(drafts, ([key, draft]) => <button type="button" key={key} className="dpm-row dpm-draft-row"
        aria-pressed={key === draftKey(doc)} title={draft.file?.path ?? t('rules')} onClick={() => resume(draft)}>
        <Icon name={draft.file ? 'file' : 'prompt'}/><span className="dpm-name" dir="rtl"><bdi dir="ltr">{draft.file?.path ?? t('rules')}</bdi></span>
        {isMerging(draft) && <small>{t('mergeInProgress')}</small>}
      </button>)}
      <p>{t('draftNote')}</p>
    </section>}
    <RuleList {...{ t, select, add, mergingRules, locateProblem }} active={doc.kind === 'rules'} rulesDoc={ruleDraft} onChange={editRules}/>
    <section className="dpm-group"><h3>{t('global')}</h3>
      <FileRows t={t} files={listing.files.filter(file => file.scope === 'global')} selected={doc.file?.id} selectFile={selectFile}/>
    </section>
    <ProjectSearch {...{ t, listing, call, onHit, onScopeChange, currentHit }}/>
    <Projects {...{ t, listing, selectFile, drafts, retryProject }} selected={doc.file?.id}/>
  </nav>
}

function validation(field, invalid) {
  return field === invalid ? { 'aria-invalid': true, 'aria-describedby': 'dpm-error' } : {}
}

export function RuleEditor({ t, doc, update, add, confirm, invalid }) {
  const history = React.useRef(null)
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
    confirm(t('removeQ', { position: index + 1, name: rule.name || t('unnamed') }), t('remove'), () => {
      const rules = doc.rules.filter(r => r !== rule)
      update({ ...doc, rules, selected: (rules[index] ?? rules.at(-1))?.id ?? null })
    })
  }
  return <div className="dpm-form">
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
    <input id="dpm-name" type="text" value={rule.name} autoFocus={!rule.name} {...validation('name', invalid)}
      placeholder={t('nameHint')} onChange={event => change({ name: event.target.value })}/>
    <label htmlFor="dpm-text">{t('ruleBody')}</label>
    <textarea id="dpm-text" value={ruleTextView(rule.text)} spellCheck={false} placeholder={t('ruleHint')} {...validation('text', invalid)}
      onChange={event => {
        const { value, selectionEnd } = event.currentTarget
        const result = editRuleInput(history.current, doc, rule, value, selectionEnd, event.nativeEvent?.inputType)
        if (change({ text: result.text })) history.current = result.history
      }}/>
    <small>{t('chars', { n: rule.text.length })}</small>
  </div>
}

export function FileEditor({ t, doc, update, invalid }) {
  if (!doc.editing) return <div className="dpm-empty"><Icon name="file" size={30}/>
    <h2>{t('missing')}</h2><p>{t('missingNote')}</p>
    <Button variant="primary" icon="add" onClick={() => update({ ...doc, editing: true })}>{t('create')}</Button>
  </div>
  return <div className="dpm-form">
    <label htmlFor="dpm-text">{t('fileBody')}</label>
    <textarea id="dpm-text" spellCheck={false} autoFocus={doc.file.version === null} value={doc.text} {...validation('text', invalid)}
      placeholder={t('fileHint')} onChange={event => update({ ...doc, text: event.target.value })}/>
    <small>{t('chars', { n: doc.text.length })}</small>
  </div>
}

export function PromptPreview({ rules, t }) {
  const { active } = summary(rules)
  return <div className="dpm-form"><p>{t('previewNote')}</p>
    <PagedText label={t('preview')} text={active || t('previewEmpty')} markEnd={false} t={t}/></div>
}

function RuleChange({ item: { from, to }, label, first, conflict, suggestion, t }) {
  const [show, setShow] = React.useState(false)
  const heading = r => `${r.position}. [${t(r.enabled ? 'on' : 'off')}] ${displayName(r.name, show) || t('unnamed')}`
  return <section>
    <h3 tabIndex={-1} data-first-removal={first || undefined}>{label}</h3>
    {from && <div className="dpm-red">− <bdi>{heading(from)}</bdi></div>}
    {to && <div className="dpm-green">＋ <bdi>{heading(to)}</bdi></div>}
    {from?.text !== to?.text ? <TextDifference before={from?.text ?? ''} after={to?.text ?? ''}
      marks={{ show, setShow }} {...{ label, conflict, suggestion, t }}/>
      : <><small>{t('reviewUnchangedText')}</small>
        <div className="dpm-line"><WhitespaceToggle rules {...{ show, setShow, t }}/></div>
        <PagedText label={`${label} · ${t('ruleBody')}`} text={to.text} rule markEnd={show} {...{ show, t }}/></>}
  </section>
}

export function Difference({ doc, latest, suggestion = false, t }) {
  if (doc.kind === 'file' && doc.editing && (latest ?? doc.file).version === null && doc.text === '') {
    return <div className="dpm-empty">{t('emptyFile')}</div>
  }
  const key = reviewKey(doc, latest)
  const labels = { conflict: !!latest, suggestion, t }
  if (doc.kind === 'file') return <TextDifference key={key} before={latest?.text ?? doc.file.text} after={doc.text} {...labels}/>
  return <RuleDifference key={key} before={latest?.rules ?? doc.base} after={doc.rules} {...labels}/>
}

function RuleDifference({ before, after, t, conflict, suggestion }) {
  const { pages, counts, firstRemoval } = React.useMemo(() => ruleReview(before, after), [before, after])
  const [position, setPosition] = React.useState(null)
  const list = React.useRef(null)
  const current = position?.pages === pages ? position.index : 0
  const page = pages[current]
  React.useLayoutEffect(() => {
    // Leave room for the original position and name below the focused heading.
    if (position?.pages === pages && position.locate) focusFirst(list.current, ['[data-first-removal]'], 'start')
  }, [pages, position])
  if (!page) return <div className="dpm-empty">{t('noChanges')}</div>
  return <>
    {(pages.length > 1 || firstRemoval > 0) && <div className="dpm-rule-pages">
      <div className="dpm-line"><strong role="status" aria-atomic="true">{t('reviewRange', { from: page.from, to: page.to, total: page.total })}</strong>
        <small>{t('reviewCounts', counts)}</small>
        {firstRemoval > 0 && <Button onClick={() => setPosition({ pages, index: Math.floor(firstRemoval / RULE_PAGE_SIZE), locate: true })}>
          {t('reviewFirstRemoval')}</Button>}
      </div>
      {pages.length > 1 && <>
        <PageControls {...{ pages, current, t }} setPage={index => setPosition({ pages, index })} label={t('reviewRules')}/>
        <small>{t(suggestion ? 'reviewAllSuggested' : 'reviewAllRules')}</small>
      </>}
    </div>}
    <div key={current} ref={list} className="dpm-rule-diffs">
      {page.items.map((item, i) => <RuleChange key={item.id} first={page.from + i - 1 === firstRemoval}
        label={t('reviewItem', { index: page.from + i, type: t(item.type) })} {...{ item, conflict, suggestion, t }}/>)}
    </div>
  </>
}
