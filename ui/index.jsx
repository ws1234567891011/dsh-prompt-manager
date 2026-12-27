import React, { useLayoutEffect, useRef, useState } from 'react'
import { CHANNEL } from '../lib/shared.js'
import { changed, destructive, fileDoc, fileEndpoint, fileTarget, mainSession, payload, reviewed, rulesDoc, targetIssue, updateFileStatus } from './model.js'
import { Button, Difference, FileEditor, Icon, Library, PromptPreview, RuleEditor } from './components.jsx'
import { dictionary } from './i18n.js'
import { commitDraft, singleFlight } from './save.js'
import { createDrafts, guardDrafts, positionKey, restoreIssue, viaEntry } from './drafts.js'
import { Merge } from './Merge.jsx'
import { applyGroups, fetchBatch, projectBatches, sharedBy } from './navigation.js'
import { locateHit } from './find.js'
import { Reuse } from './Reuse.jsx'
import { Insights } from './Insights.jsx'
import { focusFirst, listTargets, openDialog, reviewProblem, reviewShortcut } from './review.js'
import style from './style.css'

const ID = 'ws-dsh-prompt-manager'
const conflictCodes = ['STALE_RULES', 'STALE_VERSION']
const errorCode = error => Object.hasOwn(dictionary.en, error?.code) ? error.code : 'INTERNAL'

function Confirm({ question, close, t }) {
  const ref = useRef(null)
  useLayoutEffect(() => openDialog(ref.current, question.trigger), [question])
  return <dialog ref={ref} className={'dpm-confirm' + (question.preview ? ' dpm-review' : '')} aria-labelledby="dpm-question" onCancel={close}>
    <p id="dpm-question">{question.message}</p>
    {question.preview && <Difference t={t} doc={question.preview}/>}
    <div className="dpm-line"><Button onClick={close}>{t(question.preview ? 'close' : 'cancel')}</Button>
      <Button variant={question.safe ? 'primary' : 'danger'} onClick={() => { close(); question.action() }}>{question.label}</Button>
    </div>
  </dialog>
}

function Page({ t, useSessions, call, memory }) {
  const sessionId = useSessions(mainSession)
  const [listing, setListing] = useState(null)
  const [doc, setDoc] = useState(null)
  const [mode, setMode] = useState('edit')
  const [inEditor, setInEditor] = useState(false)
  const [busy, setBusy] = useState('loading')
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [latest, setLatest] = useState(null)
  const [question, setQuestion] = useState(null)
  const [checked, setChecked] = useState(null)
  const sequence = useRef(0)
  const registry = useRef(0)
  const editor = useRef(null)
  const returning = useRef(false)
  const returnToText = useRef(false)
  const [validation, setValidation] = useState(null)
  const jump = useRef(null)
  const shelf = memory.shelf
  const dirty = changed(doc)
  const isRule = doc?.kind === 'rules'
  const issue = targetIssue(doc, listing, sessionId)
  const invalid = validation?.doc === doc && validation?.code === error ? validation?.field : null
  const conflict = conflictCodes.includes(error) && dirty
  const enabled = isRule && doc.rules.filter(rule => rule.enabled).length

  const cursor = positionKey(doc)
  useLayoutEffect(() => {
    if (busy || inEditor || !returning.current) return
    returning.current = false
    focusFirst(editor.current?.parentElement?.querySelector('.dpm-library'), listTargets(doc?.kind))
  }, [busy, inEditor, doc?.kind])
  useLayoutEffect(() => {
    const area = editor.current?.querySelector('#dpm-text')
    const pos = shelf.positions.get(cursor)
    if (area && mode === 'edit') {
      if (returnToText.current) focusFirst(editor.current, [area])
      area.setSelectionRange(pos?.start ?? 0, pos?.end ?? 0)
      area.scrollTop = pos?.top ?? 0
    }
    returnToText.current = false
  }, [cursor, mode, inEditor, shelf, doc?.editing])

  useLayoutEffect(() => {
    if (!busy && inEditor && invalid && mode === 'edit') focusFirst(editor.current, [`#dpm-${invalid}`])
  }, [validation, invalid, busy, inEditor, mode])

  useLayoutEffect(() => {
    if (!jump.current || busy) return
    const { target, start, end } = jump.current
    jump.current = null
    const area = editor.current?.querySelector('#dpm-text')
    if (doc !== target || !area || mode !== 'edit') return
    area.focus()
    area.setSelectionRange(start, end)
    const line = area.value.slice(0, start).match(/\n/g)?.length ?? 0
    area.scrollTop = Math.max(0, line * parseFloat(getComputedStyle(area).lineHeight) - area.clientHeight / 3)
    shelf.remember(doc, area)
  }, [busy, doc, mode, shelf])

  // A late response from the previous session must never become the new editing target.
  async function run(task, accept, status = 'loading') {
    const ticket = ++sequence.current
    if (mode === 'reuse') setMode('edit')
    setBusy(status); setNotice(null); setError(null); setValidation(null)
    try {
      const result = await task()
      if (ticket === sequence.current) accept(result)
    } catch (err) {
      if (ticket === sequence.current) setError(errorCode(err))
    } finally {
      if (ticket === sequence.current) setBusy(null)
    }
  }

  function show(next, tab = 'edit', focus = true) {
    if (!shelf.track(next)) { setError('DRAFT_LIMIT'); return false }
    const paused = shelf.paused(next)
    setDoc(next); setMode(paused ? 'diff' : tab); setInEditor(focus); setChecked(null); setValidation(null)
    setLatest(paused?.latest ?? null); setError(null); setNotice(null)
    return true
  }

  async function populate(data, active) {
    const ticket = ++registry.current
    try {
      const { workspaces } = await call('projectIndex', {})
      if (ticket !== registry.current) return
      setListing(current => ({ ...current, indexPending: false, workspaces: workspaces.map(item => ({ ...item, files: [], pending: true })) }))
      for (const ids of projectBatches(workspaces, data.cwd, active)) {
        const rows = await fetchBatch(call, ids)
        if (ticket !== registry.current) return
        setListing(current => applyGroups(current, rows))
      }
    } catch {
      if (ticket === registry.current) setListing(current => ({ ...current, indexPending: false, registryError: true }))
    }
  }
  async function retryProject(id) {
    const ticket = registry.current
    setListing(current => ({ ...current, workspaces: current.workspaces.map(item => item.workspaceId === id ? { ...item, pending: true } : item) }))
    const rows = await fetchBatch(call, [id])
    if (ticket === registry.current) setListing(current => applyGroups(current, rows))
  }
  function load(restore = true) {
    return run(() => call('list', { sessionId }), data => {
      setListing({ ...data, workspaces: [], indexPending: true })
      const draft = restore ? shelf.last() : shelf.entries.get('rules')
      void populate(data, draft?.file?.workspaceId)
      show(draft ?? rulesDoc(data, doc?.selected), 'edit', !!draft)
      if (draft?.kind === 'rules') setError(restoreIssue(draft, data))
      if (draft?.file && (draft.file.workspaceId || !targetIssue(draft, data, sessionId))) verifyFile(draft)
    })
  }

  useLayoutEffect(() => {
    setQuestion(null); setListing(null); setDoc(null); returning.current = false
    setChecked(null); setLatest(null); setError(null); setNotice(null)
    if (sessionId === undefined) setBusy('switchingSession')
    else void load()
    return () => { sequence.current++; registry.current++ }
  }, [sessionId])

  function confirm(message, label, action, safe = false) {
    setQuestion({ message, label, action, safe, trigger: question?.trigger ?? document.activeElement })
  }
  function update(next) {
    if (!shelf.track(next)) { setError('DRAFT_LIMIT'); return false }
    setDoc(next); setChecked(null); setLatest(null); setNotice(null); setValidation(null)
    if (!conflict) setError(null)
    return true
  }
  const ruleDraft = isRule ? doc : shelf.entries.get('rules') ?? (listing && rulesDoc(listing))
  function select(id, tab = 'edit') {
    return editRules({ ...ruleDraft, selected: id ?? null }, tab)
  }
  function editRules(next, tab = 'edit') {
    if (!show(next, tab)) return false
    if (!isRule && changed(next)) {
      run(() => call('list', { sessionId }), data => {
        setListing(current => ({ ...current, ...data })); setError(restoreIssue(next, data))
      })
    } else if (isRule && conflict) setError('STALE_RULES')
    else if (changed(next)) setError(restoreIssue(next, listing))
    return true
  }
  function add() {
    const id = crypto.randomUUID()
    return editRules({ ...ruleDraft, selected: id, rules: [...ruleDraft.rules, { id, name: '', text: '', enabled: false }] })
  }
  function resume(draft) {
    if (draft.kind === 'rules') return select(draft.selected)
    show(draft)
    if (draft.file.workspaceId || !targetIssue(draft, listing, sessionId)) verifyFile(draft)
  }
  function verifyFile(draft) {
    read(draft.file, value => {
      setListing(current => updateFileStatus(current, value))
      setError(restoreIssue(draft, value))
    })
  }
  function selectFile(file, search) {
    if (!search && file.id === doc.file?.id) { setMode('edit'); setInEditor(true); return }
    if (file.status === 'unavailable') { setError(file.reason || 'IO_ERROR'); return }
    read(file, value => {
      if (value.id !== file.id || value.workspaceId !== file.workspaceId || value.path !== file.path) throw { code: 'INVALID_FILE' }
      setListing(current => updateFileStatus(current, value))
      const draft = shelf.get({ file: value })
      const next = draft ? viaEntry(draft, value, sessionId) : fileDoc(value, sessionId)
      show(next)
      const stale = draft && restoreIssue(next, value)
      if (stale) setError(stale)
      if (!search) return
      const pos = locateHit(file, next.text, search.query, search.caseSensitive)
      if (!pos) { if (!stale) setError('hitGone'); return }
      jump.current = { target: next, ...pos }
      if (file.version !== value.version || next.text !== value.text) setNotice('hitMoved')
    })
  }
  function read(file, accept) {
    return run(() => call(fileEndpoint('read', file), fileTarget(file, sessionId)), accept)
  }
  function discard() {
    confirm(t('discardQ'), t('discard'), () => {
      // Explicitly discarding this revision must not depend on being able to read it.
      if (!shelf.forget(doc)) return
      show(shelf.entries.get('rules') ?? rulesDoc(listing), 'edit', false)
      if (isRule || issue || error === 'INVALID_FILE') return load(false)
      read(doc.file, value => {
        setListing(current => updateFileStatus(current, value))
        show(fileDoc(value, sessionId))
      })
    })
  }

  function check() {
    if (!dirty || busy || issue || conflict || latest) return
    const problem = reviewProblem(doc)
    if (problem) {
      const next = isRule ? { ...doc, selected: problem.id } : doc
      show(next)
      setValidation({ ...problem, doc: next }); setError(problem.code); return
    }
    // Never authorize a save from a different draft, including after a stale comparison.
    run(() => call(isRule ? 'previewRules' : fileEndpoint('preview', doc.file), payload(doc, sessionId)), preview => {
      const next = reviewed(doc, preview)
      shelf.track(next); setDoc(next); setChecked(preview.change === 'unchanged' ? null : next)
      setLatest(null); setMode('diff'); setInEditor(true)
      if (preview.change !== 'unchanged') setNotice('reviewReady')
    }, 'working')
  }
  function compareLatest() {
    const accept = value => {
      setLatest(value); setMode('diff'); setChecked(null); setInEditor(true)
    }
    if (isRule) run(() => call('list', { sessionId }), accept)
    else read(doc.file, accept)
  }
  function acceptLatest(merged) {
    shelf.finish(doc)
    setListing(current => isRule ? { ...current, ...latest } : updateFileStatus(current, latest))
    show(merged ?? (isRule ? rulesDoc(latest, doc.selected) : fileDoc(latest, sessionId)))
  }
  function dismiss(suggestion) {
    return call('dismiss', { sessionId, token: suggestion.token })
  }
  function reviewSuggestion() {
    const trigger = document.activeElement
    run(async () => {
      const fresh = await call('list', { sessionId })
      const proposal = await call('suggestion', { sessionId, token: listing.suggestion.token })
      if (proposal.kind === 'rules' && proposal.draft.revision !== fresh.revision) throw { code: 'STALE_PROPOSAL' }
      return { fresh, proposal }
    }, ({ fresh, proposal }) => {
      const next = proposal.kind === 'rules'
        ? { ...rulesDoc(proposal.draft), base: fresh.rules }
        : { ...fileDoc(proposal.file, sessionId), text: proposal.text, editing: true }
      const target = next.file?.path ?? t('rules')
      const previous = shelf.get(next)
      const accept = () => {
        if (previous) shelf.finish(previous)
        setListing(current => ({ ...current, ...fresh })); show({ ...next, proposal: listing.suggestion.token, proposedIn: sessionId }, 'diff')
      }
      setQuestion({ message: t('reviewTarget', { target }), preview: next, safe: true, trigger,
        label: t(previous ? 'replaceDraft' : 'useProposal'),
        action: () => previous ? confirm(t('discardQ'), t('replaceDraft'), accept) : accept() })
    })
  }
  function save(confirmed = false) {
    if (!dirty || latest || conflict || busy || checked !== doc || issue) return
    if (confirmed !== true && destructive(doc)) {
      return confirm(isRule ? t('revokeAll') : t('clearConfirm', { path: doc.file.path }), t(saveLabel), () => save(true))
    }
    // A previous panel may still own the in-flight write. Consume the review
    // only if this request actually starts; never queue a later automatic write.
    void memory.save(() => run(() => {
      setChecked(null)
      return commitDraft(doc, sessionId, call)
    }, ({ value, verified }) => {
      // Only the active page can retire its own reviewed draft, never a new
      // edit or a copy restored after navigating away during the RPC.
      if (!shelf.forget(doc)) { setError('UNKNOWN_SAVE'); return }
      if (doc.proposal) void call('dismiss', { sessionId: doc.proposedIn, token: doc.proposal }).catch(() => {})
      const suggestion = doc.proposal === listing.suggestion?.token ? null : listing.suggestion
      if (isRule) {
        setListing(current => ({ ...current, ...value, suggestion })); show(rulesDoc(value, doc.selected)); setNotice('savedRules')
      } else {
        setListing(current => ({ ...updateFileStatus(current, value), suggestion })); show(fileDoc(value, sessionId)); setNotice('savedFile')
      }
      if (verified) setNotice('verifiedSave')
    }, 'saving'), () => { setNotice(null); setError('SAVE_BUSY') })
  }
  function switchTab(tab) {
    if (tab === 'reuse') setChecked(null)
    if (tab === 'diff' && !latest && !conflict && dirty && !issue) { check(); return }
    setMode(tab)
  }
  const submit = mode === 'diff' && checked === doc && !conflict && !latest ? save : check
  const saveLabel = isRule ? 'apply' : doc?.file.version === null ? 'createFile' : 'save'
  const title = isRule ? t('rules') : doc?.file.name
  const shared = React.useMemo(() => sharedBy(listing, doc?.file), [listing, doc?.file])
  const showProposal = listing?.suggestion && listing.suggestion.token !== doc?.proposal

  return <div className="dpm-root" aria-busy={!!busy} onKeyDown={event => reviewShortcut(event,
    question || latest || conflict || busy || !doc || mode === 'reuse' || !editor.current?.contains(event.target), check)}>
    <style>{style}</style>
    <div className="dpm-page">
      <header className="dpm-line dpm-head" data-window-drag="">
        {inEditor && <Button variant="back" icon="back" disabled={!!busy} onClick={() => {
          if (mode === 'reuse') setMode('edit')
          returning.current = true; setInEditor(false)
        }}>{t('back')}</Button>}
        <h1>{t('title')}</h1><span className="dpm-flex"/>
        {dirty && <span className="dpm-dirty" title={t('draftNote')}>{t('dirty')}</span>}
        <Button icon="refresh" disabled={!!busy} onClick={() => load()}>{t(listing ? 'refresh' : 'retry')}</Button>
      </header>
      {busy && <div role="status" className="dpm-loading"><progress aria-label={t(busy)}/>{t(busy)}</div>}
      {error && <div role="alert" aria-atomic="true" id="dpm-error" className="dpm-message error">{t(error)}
        {conflict && !issue && !latest && <Button onClick={compareLatest} disabled={!!busy}>{t('checkLatest')}</Button>}
      </div>}
      {notice && <div role="status" className="dpm-message ok">{t(notice)}</div>}
      {issue && <div role="alert" className="dpm-message warn">{t(issue)}</div>}
      {showProposal && <div className="dpm-message">{t('proposal')}
        <Button onClick={reviewSuggestion} disabled={!!busy}>{t('viewProposal')}</Button>
        <Button disabled={!!busy} onClick={() => run(() => dismiss(listing.suggestion), () => setListing(current => ({ ...current, suggestion: null })))}>{t('dismiss')}</Button>
      </div>}
      {listing && doc && <fieldset disabled={!!busy} className="dpm-work" data-editor={inEditor}>
        <Library {...{ t, listing, doc, select, selectFile, add, ruleDraft, editRules, resume, retryProject, call }} drafts={shelf.entries}
          onHit={(hit, query, caseSensitive) => selectFile(hit, { query, caseSensitive })}/>
        <article className="dpm-editor" ref={editor} onSelect={e => shelf.remember(doc, e.target)}
          onScrollCapture={e => shelf.remember(doc, e.target)}>
          <div className="dpm-line dpm-meta">
            <h2>{title}</h2><small>{isRule ? t('scope') : doc.file.workspaceTitle || t(doc.file.scope)}</small>
            {isRule && <small className="dpm-stats">{t('active', { count: enabled, total: doc.rules.length })}</small>}
          </div>
          {!isRule && <div className="dpm-path" dir="auto">{doc.file.path}</div>}
          {shared.length > 1 && <details className="dpm-shared"><summary>{t('sharedFile', { count: shared.length })}</summary>
            {shared.map(group => <p key={group.key}>{group.title} · {group.path}</p>)}</details>}
          {doc.file?.scope === 'project' && !doc.file.workspaceId && <p className="dpm-hint">{t('sessionBound')}</p>}
          {doc.proposal && <div className="dpm-message warn">{t('proposalDraft')}</div>}
          {!latest && mode !== 'reuse' && <Insights {...{ t, doc, select }}/>}
          {!latest && <div className="dpm-tabs">
            {(isRule ? ['edit', 'diff', 'preview'] : doc.editing && !conflict && !issue ? ['edit', 'diff', 'reuse'] : ['edit', 'diff']).map(tab =>
              <button type="button" key={tab} aria-pressed={mode === tab} onClick={() => switchTab(tab)}>{t(tab)}</button>)}
          </div>}
          {latest ? <Merge {...{ doc, latest, t, shelf }} onAccept={acceptLatest}/>
            : mode === 'reuse' ? <Reuse {...{ doc, listing, t, sessionId, call, update }} onClose={() => {
              returnToText.current = true; setMode('edit')
            }}/>
            : mode === 'diff' ? <Difference t={t} doc={doc}/>
            : mode === 'preview' ? <PromptPreview t={t} rules={doc.rules}/>
            : isRule ? <RuleEditor {...{ t, doc, update, add, confirm, invalid }}/>
            : <FileEditor {...{ t, doc, update, invalid }}/>}
          {mode !== 'reuse' && <footer>
            {dirty && !isRule && !doc.text.trim() && <p className="dpm-red">{t(doc.file.version === null ? 'emptyFile' : 'clearFile')}</p>}
            {!latest && <p>{t(isRule ? 'rulesNote' : sessionId === null ? 'defaultPolicyNote' : 'fileNote')}</p>}
            <div className="dpm-line dpm-actions">
              {latest ? <>
                <Button onClick={() => confirm(t('discardQ'), t('useLatest'), () => acceptLatest())}>{t('useLatest')}</Button>
                <Button onClick={() => {
                  const cancel = () => { shelf.finish(doc); show(doc); setError(isRule ? 'STALE_RULES' : 'STALE_VERSION') }
                  if (shelf.paused(doc)) confirm(t('mergeCancelQuestion'), t('mergeDrop'), cancel)
                  else cancel()
                }}>{t('cancel')}</Button>
              </> : <>
                {dirty && <Button onClick={discard}>{t('discard')}</Button>}
                <Button variant="primary" title={t('reviewShortcut')} aria-keyshortcuts={submit === check ? 'Control+s Meta+s' : undefined}
                  disabled={!dirty || !!issue || conflict} onClick={submit}>
                  {t(submit === save ? saveLabel : 'check')}
                </Button>
              </>}
            </div>
          </footer>}
        </article>
      </fieldset>}
    </div>
    {question && <Confirm key={question.preview ? 'review' : 'decision'} t={t} question={question} close={() => setQuestion(null)}/>}
  </div>
}

export const inject = ['slots', 'locale', 'connection']
export function apply(ctx) {
  const memory = { shelf: createDrafts(), save: singleFlight() }
  ctx.effect(() => {
    const guard = event => guardDrafts(memory.shelf, event)
    window.addEventListener('beforeunload', guard)
    return () => { window.removeEventListener('beforeunload', guard); memory.shelf.clear() }
  }, 'prompt-manager: guard unsaved drafts')
  ctx.effect(() => ctx.locale.register(ID, dictionary), 'prompt-manager: dictionaries')
  const t = ctx.locale.bind(ID)
  async function call(endpoint, input) {
    const result = await ctx.connection.rpc.call(CHANNEL, endpoint, input)
    if (!result.ok) throw result.error
    return result.value
  }
  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register(
    { name: 'main', key: ID, locale: ID }, props => <Page {...props} t={t} call={call} memory={memory}/>)), 'prompt-manager: panel')
  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
    { name: 'sidebar.panellist', id: ID, order: 32, label: () => t('nav'), locale: ID },
    ({ size }) => <Icon size={size}/>)), 'prompt-manager: sidebar')
}
