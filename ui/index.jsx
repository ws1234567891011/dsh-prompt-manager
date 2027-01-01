import React, { useLayoutEffect, useRef, useState } from 'react'
import { CHANNEL } from '../lib/shared.js'
import { changed, destructive, fileDoc, fileEndpoint, mainSession, payload, rulesDoc, targetIssue, updateFileStatus } from './model.js'
import { Button, Difference, FileEditor, Icon, Library, PromptPreview, RuleEditor } from './components.jsx'
import { dictionary } from './i18n.js'
import { commitDraft, singleFlight } from './save.js'
import { reviewProposal } from './proposals.js'
import { checkedListing } from './snapshots.js'
import { createDrafts, forReuse, guardDrafts, keepReuse, listingTarget, openEntry, positionKey, readComparison, reloadComparison, reuseExitPlan, reuseReadGuard } from './drafts.js'
import { bindFileRead, deferredRead, fileReadPlan, readErrors, readRecovery, retryScope, shownReadErrors, targetsDoc, updateSavedStatus } from './read-retry.js'
import { Merge } from './Merge.jsx'
import { mergeDecision } from './merge.js'
import { applyGroups, beginGroups, fetchBatch, invalidateProjects, projectBatches, projectIndex, sharedBy } from './navigation.js'
import { locateHit } from './find.js'
import { Reuse } from './Reuse.jsx'
import { Insights } from './Insights.jsx'
import { acceptPreview, checkedAction, currentReview, entryConflict, focusFirst, listTargets, openDialog, problemDraft,
  reviewProblem, reviewShortcut, reviewStamp } from './review.js'
import style from './style.css'
import pagingStyle from './paging.css'

const ID = 'ws-dsh-prompt-manager'
const conflictCodes = ['STALE_RULES', 'STALE_VERSION']
const mergeTargets = ['.dpm-merge-item[data-unresolved] textarea', '.dpm-merge-item[data-unresolved]',
  '.dpm-merge-preview', '.dpm-merge .dpm-whitespace']
const errorCode = error => Object.hasOwn(dictionary.en, error?.code) ? error.code : 'INTERNAL'

function Confirm({ question, close, t }) {
  const ref = useRef(null)
  useLayoutEffect(() => openDialog(ref.current, question.trigger), [question])
  return <dialog ref={ref} className={'dpm-confirm' + (question.preview ? ' dpm-review' : '')} aria-labelledby="dpm-question" onCancel={close}>
    <p id="dpm-question">{question.message}</p>
    {question.preview && <Difference t={t} doc={question.preview} suggestion/>}
    <div className="dpm-line"><Button onClick={close}>{t(question.preview ? 'close' : 'cancel')}</Button>
      {question.action && <Button variant={question.safe ? 'primary' : 'danger'} onClick={() => { close(); question.action() }}>{question.label}</Button>}
    </div>
  </dialog>
}

function ReadNotice({ t, recovery, retry, id }) {
  const { scope, project, file, action, reason, label, retry: plan } = recovery
  const origin = project || t(file.scope === 'global' ? 'global' : 'sessionEntry')
  if (scope === 'wait') return <div role="status" className="dpm-loading dpm-wait">
    <progress aria-label={t('waitingProject')}/><span>{t('waitingProject')} <bdi>{origin}</bdi> · <bdi dir="ltr">{file.path}</bdi></span>
  </div>
  return <div className="dpm-message error dpm-retry" role="alert" aria-atomic="true">
    <span id={id}>{t(label)} <bdi>{origin}</bdi> · <bdi dir="ltr">{file.path}</bdi>
      {plan.search && <> · {t('findPosition', { line: file.line, column: file.column })}</>}<br/>{t(errorCode({ code: reason }))}</span>
    <Button aria-describedby={id} onClick={event => retry(recovery, event.currentTarget)}>{t(action)}</Button>
  </div>
}

function Page({ t, useSessions, call, memory }) {
  const sessionId = useSessions(mainSession)
  const [listing, renderListing] = useState(null)
  // Concurrent RPCs may settle in one React batch. Validate against all the
  // directory changes received so far, not just the most recent paint.
  const directory = useRef(null)
  function setListing(update) {
    const next = typeof update === 'function' ? update(directory.current) : update
    directory.current = next
    renderListing(next)
  }
  const [doc, setDoc] = useState(null)
  const [ruleEpoch, setRuleEpoch] = useState(0)
  const reuseUndo = useRef(false)
  const [mode, setMode] = useState('edit')
  const [inEditor, setInEditor] = useState(false)
  const [busy, setBusy] = useState('loading')
  const [error, setError] = useState(null)
  const [{ active: readError, request: requestError, operation }, setFailures] = useState({})
  function setRequestError(request, owner = doc) {
    setFailures(previous => readErrors(owner, previous, request))
  }
  const [notice, setNotice] = useState(null)
  const [latest, setLatest] = useState(null)
  const [question, setQuestion] = useState(null)
  const [checked, setChecked] = useState(null)
  const sequence = useRef(0)
  const registry = useRef(0)
  const editor = useRef(null)
  const returning = useRef(false)
  const returnToText = useRef(false)
  const reviewFocus = useRef(null)
  const retryFocus = useRef(null)
  const [validation, setValidation] = useState(null)
  const jump = useRef(null)
  const [currentHit, setCurrentHit] = useState(null)
  const shelf = memory.shelf
  const dirty = changed(doc)
  const isRule = doc?.kind === 'rules'
  const issue = targetIssue(doc, listing, sessionId)
  const failedRead = readRecovery(doc, listing, null, requestError)
  const currentRead = issue !== 'sessionChanged' && readRecovery(doc, listing, issue, readError)
  const remoteFile = doc?.file && listing?.projectIssue === 'remote'
  const invalid = validation?.doc === doc && validation?.code === error ? validation?.field : null
  const externalChange = dirty && !issue && !latest && entryConflict(doc, listing)
  const conflict = externalChange || (conflictCodes.includes(error) && dirty)
  const enabled = isRule && doc.rules.filter(rule => rule.enabled).length
  const view = { doc, listing, sessionId, latest, checked, mode, busy, conflict }
  const live = useRef(null)
  // Keep the committed editor, but include any revocation that arrived since
  // the last paint, even if React batches it with a successful comparison.
  const currentView = () => live.current && { ...live.current, listing: directory.current }
  // Callbacks retained by a dialog or RPC must examine the last committed
  // editor, not the render that started the request or a speculative render.
  useLayoutEffect(() => {
    live.current = view
    const expired = checked && !currentReview(checked, view, shelf)
    const close = question?.stamp && !currentReview(question.stamp, view, shelf)
    if (expired || close) {
      setChecked(null); setNotice(null)
      if (close) setQuestion(null)
      if (!issue && !conflict && !busy) setError('reviewExpired')
    }
    return () => { live.current = null }
  })

  const cursor = positionKey(doc)
  useLayoutEffect(() => {
    if (busy || inEditor || !returning.current) return
    returning.current = false
    const targets = listTargets(doc?.kind)
    if (currentHit) targets.unshift('.dpm-find-results [aria-current=true]', '.dpm-find form input[type=search]')
    focusFirst(editor.current?.parentElement?.querySelector('.dpm-library'), targets)
  }, [busy, inEditor, doc?.kind, currentHit])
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
    if (!busy && !retryFocus.current && inEditor && invalid && mode === 'edit') focusFirst(editor.current, [`#dpm-${invalid}`])
  }, [validation, invalid, busy, inEditor, mode])

  useLayoutEffect(() => {
    if (!reviewFocus.current || busy) return
    const target = reviewFocus.current
    reviewFocus.current = null
    if (target !== doc || !inEditor) return
    if (latest) focusFirst(editor.current, mergeTargets)
    else if (mode === 'reuse' && reuseUndo.current) focusFirst(editor.current, ['[data-reuse-undo]'])
    else if (mode === 'edit') focusFirst(editor.current?.closest('.dpm-root'),
      ['#dpm-error button', '#dpm-text', '.dpm-empty button', '.dpm-tabs [aria-pressed=true]'])
    else if (mode === 'diff') focusFirst(editor.current,
      ['.dpm-rule-pages select', '.dpm-rule-diffs h3', '.dpm-diff-tools button', '.dpm-tabs [aria-pressed=true]'])
  }, [doc, busy, inEditor, mode, latest, operation, error])

  useLayoutEffect(() => {
    if (!jump.current || busy) return
    const { target, start, end } = jump.current
    jump.current = null
    const area = editor.current?.querySelector('#dpm-text')
    if (doc !== target || !area || mode !== 'edit') return
    if (start == null) {
      // A previous cursor position is useful, but a previous selection is not
      // evidence of a match when the saved file and the draft disagree.
      area.setSelectionRange(area.selectionStart, area.selectionStart)
      shelf.remember(doc, area)
      return
    }
    area.setSelectionRange(start, end)
    area.focus()
    // Let the browser reveal the selection before refining its position. Logical
    // newline counts cannot predict soft wrapping, especially on a narrow screen.
    const rect = area.createValueRange?.(start, end).getClientRects()[0]
    if (rect) area.scrollTop += rect.top - area.getBoundingClientRect().top - area.clientHeight / 3
    shelf.remember(doc, area)
  }, [busy, doc, mode, shelf])

  // A late response from the previous session must never become the new editing target.
  async function run(task, accept, status = 'loading', onFailure) {
    const ticket = ++sequence.current
    // Keep Reuse mounted until a different document is actually accepted.
    // Its undo can be the only remaining copy of an unsaved draft.
    setChecked(null); setBusy(status); setNotice(null); setRequestError(null)
    if (!onFailure) { setError(null); setValidation(null) }
    try {
      const result = await task()
      if (ticket === sequence.current) accept(result)
    } catch (err) {
      if (ticket === sequence.current) (onFailure ?? setError)(errorCode(err))
    } finally {
      if (ticket === sequence.current) setBusy(null)
    }
  }

  function show(next, tab = 'edit', focus = true, transition) {
    if (!shelf.track(next)) { setError('DRAFT_LIMIT'); return false }
    if (!next.file || next.file.id !== currentHit?.id) setCurrentHit(null)
    const paused = shelf.paused(next)
    if (paused && focus) reviewFocus.current = next
    setDoc(next); setMode(paused ? 'diff' : tab); setInEditor(focus); setChecked(null); setValidation(null)
    setLatest(paused?.latest ?? null); setError(null); setNotice(null)
    setFailures(previous => shownReadErrors(doc, next, previous, transition))
    return true
  }

  async function probeProjects(workspaceIds, ticket, retry = false) {
    const request = { workspaceIds, retry }
    setListing(current => beginGroups(current, request))
    const rows = await fetchBatch(call, workspaceIds)
    if (ticket === registry.current) setListing(current => applyGroups(current, rows, request))
  }
  async function populate(data, active) {
    const ticket = ++registry.current
    try {
      const result = await call('projectIndex', {})
      if (ticket !== registry.current) return
      const workspaces = projectIndex(result?.workspaces, ticket)
      setListing(current => ({ ...current, indexPending: false, workspaces }))
      for (const ids of projectBatches(workspaces, data.cwd, active, data.currentWorkspaceId)) {
        await probeProjects(ids, ticket)
        if (ticket !== registry.current) return
      }
    } catch {
      if (ticket === registry.current) setListing(current => ({ ...current, indexPending: false, registryError: true }))
    }
  }
  function retryProject(id) {
    if (issue && doc?.file?.workspaceId === id) setFailures(previous => ({ ...previous, active: deferredRead(doc, previous.active) }))
    return probeProjects([id], registry.current, true)
  }
  function load(active = shelf.last(), focus = !!active) {
    return run(() => call('list', { sessionId }), result => {
      const data = checkedListing(result, directory.current)
      const next = listingTarget(shelf, data, active)
      setListing({ ...data, workspaces: [], indexPending: true })
      void populate(data, next.file?.workspaceId)
      const keep = keepReuse(mode, doc, next)
      // A list refresh alone cannot settle a conflict or another file's retry.
      if (!(keep && next === doc && reuseUndo.current)) show(next, keep ? 'reuse' : 'edit', focus, { reset: true })
      if (!next.file) setError(shelf.issue(next, data))
      else if (next.file.workspaceId || !targetIssue(next, data, sessionId)) {
        if (changed(next)) verifyFile(next)
        else openFile(next.file, null, focus, 'refresh')
      }
    }, 'loading', code => setRequestError({ code }))
  }

  useLayoutEffect(() => {
    setQuestion(null); setListing(null); setDoc(null); returning.current = false
    setCurrentHit(null); jump.current = null; retryFocus.current = null
    setChecked(null); setLatest(null); setError(null); setFailures({}); setNotice(null)
    if (sessionId === undefined) setBusy('switchingSession')
    else void load()
    return () => { sequence.current++; registry.current++ }
  }, [sessionId])

  function confirm(message, label, action, safe = false, stamp) {
    setQuestion({ message, label, action, safe, stamp, trigger: question?.trigger ?? document.activeElement })
  }
  function update(next) {
    if (!shelf.track(next)) { setError('DRAFT_LIMIT'); return false }
    setDoc(next); setChecked(null); setLatest(null); setNotice(null); setValidation(null)
    setRequestError(null, next)
    if (error === 'reuseVersionChanged') setError('STALE_VERSION')
    else if (!conflict) setError(null)
    return true
  }
  const ruleDraft = isRule ? doc : shelf.entries.get('rules') ?? (listing && rulesDoc(listing))
  const mergingRules = !!(isRule && latest || ruleDraft && shelf.paused(ruleDraft))
  function select(id, tab = 'edit') {
    if (isRule && latest) { reviewFocus.current = doc; setInEditor(true); return true }
    return editRules({ ...ruleDraft, selected: id ?? null }, tab)
  }
  function locateProblem(problem) {
    if (busy || mergingRules || shelf.get(ruleDraft) !== ruleDraft) return false
    const next = problemDraft(ruleDraft, problem)
    return !!next && editRules(next, 'edit', problem)
  }
  function editRules(next, tab = 'edit', problem) {
    if (mergingRules && next.rules !== ruleDraft.rules) { setError('mergeLocked'); return false }
    if (!show(next, tab)) return false
    const report = issue => {
      if (issue) setError(issue)
      else if (problem) { setValidation({ ...problem, doc: next }); setError(problem.code) }
    }
    if (!isRule && changed(next)) {
      run(() => readComparison(next, sessionId, call), data => {
        setListing(current => ({ ...current, ...data })); report(shelf.issue(next, data))
      })
    } else if (isRule && conflict) setError('STALE_RULES')
    else if (changed(next)) report(shelf.issue(next, listing))
    return true
  }
  function add() {
    const id = crypto.randomUUID()
    return editRules({ ...ruleDraft, selected: id, rules: [...ruleDraft.rules, { id, name: '', text: '', enabled: false }] })
  }
  function resume(draft) {
    if (draft.kind === 'rules') return select(draft.selected)
    setCurrentHit(null)
    if (draft !== doc && !show(draft)) return
    if (draft === doc && latest) reviewFocus.current = doc
    setInEditor(true)
    if (targetIssue(draft, directory.current, sessionId) === 'sessionChanged') return
    if (retryScope(draft.file, directory.current) === 'file') return verifyFile(draft)
    // A directory response alone is not a read, even if the sizes match.
    setFailures(previous => ({ ...previous, active: deferredRead(draft, previous.active) }))
  }
  function verifyFile(draft) {
    const validate = bindFileRead(draft.file, directory.current)
    return run(() => readComparison(draft, sessionId, call), value => {
      validate(value, directory.current)
      setListing(current => updateFileStatus(current, value))
      setFailures(previous => readErrors(draft, previous, null, value))
      setError(shelf.issue(draft, value))
    }, 'loading', code => setRequestError({ file: draft.file, verify: true, code }, draft))
  }
  function readFile(plan, focus) {
    if (plan.action === 'open') return openFile(plan.file, plan.search)
    if (focus) setInEditor(true)
    if (plan.action === 'verify') return verifyFile(plan.doc)
    if (plan.action === 'refresh') return openFile(plan.file, null, focus, 'refresh')
    setCurrentHit(null); setChecked(null); setRequestError(null)
    if (!latest && mode !== 'reuse') setMode('edit')
  }
  function selectFile(file, search) {
    const plan = fileReadPlan(doc, file, readError, search)
    if (file.status === 'unavailable' && !targetsDoc(doc, file) && !targetsDoc({ file }, failedRead?.file)) {
      setChecked(null); setNotice(null); setRequestError({ file, code: errorCode({ code: file.reason || 'IO_ERROR' }) }); return
    }
    return readFile(plan, true)
  }
  function focusUndo() {
    retryFocus.current = null
    reviewFocus.current = live.current?.doc
    setInEditor(true)
  }
  function openFile(file, search, focus = true, intent = 'open') {
    const refresh = intent === 'refresh'
    const validate = bindFileRead(file, directory.current)
    const selector = search && targetsDoc(doc, file) ? doc.file : file
    return run(() => openEntry(shelf, selector, sessionId, call), ({ value, next, issue: stale }) => {
      validate(value, directory.current)
      setListing(current => updateFileStatus(current, value))
      const guard = reuseReadGuard(mode, doc, next, reuseUndo.current, intent)
      if (guard) {
        focusUndo()
        setFailures(previous => readErrors(doc, previous, guard === 'reuseOpenUndo' ? { code: guard } : null, value))
        if (guard === 'reuseVersionChanged') setError(guard)
        return
      }
      if (refresh && !stale && keepReuse(mode, doc, next) && !shelf.get(next)) {
        if (error === 'reuseVersionChanged') setError(null)
        setFailures(previous => readErrors(doc, previous, null, value)); return
      }
      if (!show(next, 'edit', focus, { accepted: value })) return
      if (intent === 'leaveReuse') reviewFocus.current = next
      setCurrentHit(search ? file : null)
      if (stale) setError(stale)
      if (!search) return
      if (shelf.paused(next)) { setNotice('mergeHit'); return }
      const moved = file.version !== value.version || next.text !== value.text
      const pos = locateHit(file, next.text, search.query, search.caseSensitive, !moved)
      if (!pos) {
        jump.current = { target: next }
        if (stale) setNotice('hitGone')
        else setError('hitGone')
        return
      }
      jump.current = { target: next, ...pos }
      if (moved) setNotice('hitMoved')
    }, 'loading', code => setRequestError({ file, search, code, refresh: refresh || intent === 'leaveReuse' }, live.current?.doc))
  }
  function retryRead(recovery, trigger) {
    if (busy) return
    const { file, scope, retry } = recovery
    if (trigger === document.activeElement) retryFocus.current = { trigger, file }
    if (scope === 'project') return retryProject(file.workspaceId)
    if (scope === 'refresh') return load(doc, inEditor)
    return readFile(retry, inEditor)
  }
  useLayoutEffect(() => {
    const pending = retryFocus.current
    if (!pending || busy) return
    const { file, trigger } = pending
    const target = [failedRead, currentRead].find(item => item && targetsDoc({ file: item.file }, file))
    if (target?.scope === 'wait') return
    retryFocus.current = null
    if (document.activeElement !== document.body && document.activeElement !== trigger) return
    const root = editor.current?.closest('.dpm-root')
    const actions = target ? [`[aria-describedby="${target === failedRead ? 'dpm-failed' : 'dpm-current'}"]`] : []
    focusFirst(root, [...actions, '#dpm-error button', ...mergeTargets,
      '.dpm-reuse-pick select', '.dpm-reuse button', '#dpm-text', '.dpm-empty button', '.dpm-tabs [aria-pressed=true]',
      ...listTargets(doc?.kind), '.dpm-head button:not(.back)'])
  })
  function discard() {
    confirm(t('discardQ'), t('discard'), () => {
      // Explicitly discarding this revision must not depend on being able to read it.
      if (!shelf.forget(doc)) return
      if (isRule) setRuleEpoch(epoch => epoch + 1)
      show(shelf.entries.get('rules') ?? rulesDoc(listing), 'edit', false, { reset: true })
      if (isRule || issue || error === 'INVALID_FILE') return load(null)
      openFile(doc.file)
    })
  }

  function check() {
    if (!dirty || busy || issue || conflict || latest) return
    const stamp = reviewStamp(view, shelf)
    if (!stamp) { setChecked(null); setError('reviewExpired'); return }
    const problem = reviewProblem(doc)
    if (problem) {
      const next = isRule ? problemDraft(doc, problem) : doc
      if (!next) { setError(problem.code); return }
      if (isRule) {
        if (!show(next)) return
      } else {
        // Local validation has not read the file or verified its version.
        setChecked(null); setNotice(null); setMode('edit'); setInEditor(true)
      }
      setValidation({ ...problem, doc: next }); setError(problem.code); return
    }
    // Never authorize a save from a different draft, including after a stale comparison.
    run(() => call(isRule ? 'previewRules' : fileEndpoint('preview', doc.file), payload(doc, sessionId)), preview => {
      const next = acceptPreview(stamp, currentView(), shelf, preview)
      setFailures(previous => readErrors(next.doc, previous, null, next.doc.file))
      reviewFocus.current = next.doc
      setDoc(next.doc); setChecked(next.checked)
      setLatest(null); setMode('diff'); setInEditor(true)
    }, 'working')
  }
  function compareLatest() {
    const stamp = reviewStamp(view, shelf)
    if (!stamp) { setRequestError({ code: 'reviewExpired' }); return }
    run(() => readComparison(doc, sessionId, call), value => {
      if (!currentReview(stamp, currentView(), shelf)) throw { code: 'reviewExpired' }
      setError(null); setValidation(null)
      setFailures(previous => readErrors(doc, previous, null, isRule ? undefined : value))
      reviewFocus.current = doc
      setLatest(value); setMode('diff'); setChecked(null); setInEditor(true)
      setListing(current => isRule ? { ...current, ...value } : updateFileStatus(current, value))
    }, 'loading', code => setRequestError({ code, label: 'compareFailed' }))
  }
  const blockAdopt = !!issue || error === 'mergeAdvanced'
  function acceptLatest(merged) {
    if (shelf.get(doc) !== doc) return
    const decision = mergeDecision(merged)
    if (decision && !decision.question) {
      // Keep the compared version as the baseline. The next review must still
      // check it against the host, even after a previous read failed.
      shelf.finish(doc)
      if (show(merged)) reviewFocus.current = merged
      if (error === 'mergeAdvanced') setError(isRule ? 'STALE_RULES' : 'STALE_VERSION')
      return
    }
    if (issue || (merged && blockAdopt)) return
    const stamp = reviewStamp(view, shelf)
    if (!stamp) { setError('reviewExpired'); return }
    confirm(t(decision?.question ?? 'mergeReload'), t(decision?.label ?? 'useLatest'), () => {
      if (!currentReview(stamp, currentView(), shelf)) { setError('reviewExpired'); return }
      run(() => reloadComparison(doc, latest, sessionId, call, !!merged), ({ fresh, next }) => {
        if (!currentReview(stamp, currentView(), shelf) || !shelf.forget(doc)) throw { code: 'reviewExpired' }
        setListing(current => isRule ? { ...current, ...fresh } : updateFileStatus(current, fresh))
        if (show(next, 'edit', true, { accepted: next.file })) reviewFocus.current = next
        if (merged) setNotice('mergeAdopted')
      }, 'loading', code => code === 'mergeAdvanced' ? setError(code) : setRequestError({ code, label: 'adoptFailed' }))
    }, false, stamp)
  }
  function dismiss(suggestion) {
    return call('dismiss', { sessionId, token: suggestion.token })
  }
  function proposalFailure(code) {
    if (code === 'proposalReuseUndo') focusUndo()
    setRequestError({ code: conflictCodes.includes(code) ? 'proposalBaseChanged' : code })
  }
  function reviewSuggestion() {
    const trigger = document.activeElement
    run(() => reviewProposal(shelf, sessionId, listing.suggestion, call), ({ preview, previous, recheck }) => {
      const target = preview.file?.path ?? t('rules')
      if (!recheck) return setQuestion({ message: t('proposalUnchanged', { target }), preview, trigger })
      const accept = () => run(() => recheck(reuseUndo.current), take => {
        const next = take(directory.current, reuseUndo.current)
        if (!show(next, 'diff', true, { accepted: next.file })) return
        reviewFocus.current = next
        setListing(current => next.file ? updateFileStatus(current, next.file)
          : { ...current, revision: next.revision, rules: next.base })
      }, 'working', proposalFailure)
      setQuestion({ message: t(previous ? 'reviewReplacement' : 'reviewTarget', { target }), preview, safe: true, trigger,
        label: t(previous ? 'replaceDraft' : 'useProposal'),
        action: previous ? () => setQuestion({ message: t('replaceProposalQ', { target }), label: t('replaceDraft'),
          trigger, action: accept }) : accept })
    }, 'loading', proposalFailure)
  }
  function save(confirmed = false) {
    if (!checkedAction(checked, currentView(), shelf)) {
      if (live.current?.checked === checked) { setChecked(null); setError('reviewExpired') }
      return
    }
    if (confirmed !== true && destructive(doc)) {
      return confirm(isRule ? t('revokeAll') : t('clearConfirm', { path: doc.file.path }), t(saveLabel), () => save(true), false, checked)
    }
    // A previous panel may still own the in-flight write. Consume the review
    // only if this request actually starts; never queue a later automatic write.
    void memory.save(() => run(() => commitDraft(doc, sessionId, call), ({ value, verified }) => {
      // Only the active page can retire its own reviewed draft, never a new
      // edit or a copy restored after navigating away during the RPC.
      if (!shelf.forget(doc)) { setError('UNKNOWN_SAVE'); return }
      if (doc.proposal) void call('retireSuggestion', { sessionId: doc.proposedIn, token: doc.proposal }).catch(() => {})
      const suggestion = doc.proposal === listing.suggestion?.token ? null : listing.suggestion
      if (isRule) {
        setListing(current => ({ ...current, ...value, suggestion })); show(rulesDoc(value, doc.selected)); setNotice('savedRules')
      } else {
        setListing(current => ({ ...updateSavedStatus(current, value, checked), suggestion }))
        show(fileDoc(value, sessionId), 'edit', true, { accepted: value }); setNotice('savedFile')
      }
      if (verified) setNotice('verifiedSave')
    }, 'saving'), () => { setNotice(null); setError('SAVE_BUSY') })
  }
  function switchTab(tab, explicitReturn = false) {
    if (tab !== 'reuse' && mode === 'reuse') {
      const needsRead = error === 'reuseVersionChanged' || !!currentRead || entryConflict(doc, directory.current)
      const exit = reuseExitPlan(tab, reuseUndo.current, needsRead, explicitReturn)
      if (exit === 'protect') {
        if (error !== 'reuseVersionChanged') setRequestError({ code: 'reuseOpenUndo' })
        focusUndo()
        focusFirst(editor.current, ['[data-reuse-undo]'])
        return
      }
      if (exit === 'reload') return openFile(doc.file, null, true, 'leaveReuse')
      if (['proposalReuseUndo', 'reuseOpenUndo'].includes(operation?.code)) setRequestError(null)
    }
    if (tab !== 'diff') setChecked(null)
    if (tab === 'diff' && !latest && !conflict && dirty && !issue) { check(); return }
    if (tab === 'reuse' && mode !== 'reuse') {
      const next = forReuse(doc, sessionId)
      if (next !== doc && !update(next)) return
    }
    setMode(tab)
  }
  const saveLabel = checkedAction(checked, view, shelf)
  const submit = saveLabel ? save : check
  const message = notice ? t(notice) : saveLabel && inEditor && !busy && !error && !operation &&
    t('reviewReady', { action: t(saveLabel) })
  const shared = React.useMemo(() => sharedBy(listing, doc?.file), [listing, doc?.file])
  const showProposal = listing?.suggestion && listing.suggestion.token !== doc?.proposal
  // Back to editor would have to re-read a revoked entry. Undo is local.
  const explain = code => t(issue && ['reuseOpenUndo', 'reuseVersionChanged', 'proposalReuseUndo'].includes(code)
    ? 'reuseEntryUndo' : code)
  const header = doc && <>
    <div className="dpm-line dpm-meta">
      <h2>{isRule ? t('rules') : doc.file.name}</h2><small>{isRule ? t('scope') : doc.file.workspaceTitle || t(doc.file.scope)}</small>
      {isRule && !latest && <small className="dpm-stats">{t('active', { count: enabled, total: doc.rules.length })}</small>}
    </div>
    {!isRule && <div className="dpm-path" dir="auto">{doc.file.path}</div>}
    {shared.length > 1 && <details className="dpm-shared"><summary>{t('sharedFile', { count: shared.length })}</summary>
      {shared.map(group => <p key={group.key}>{group.title} · {group.path}</p>)}</details>}
    {doc.file?.scope === 'project' && !doc.file.workspaceId && <p className="dpm-hint">{t('sessionBound')}</p>}
    {doc.proposal && <div className="dpm-message warn">{t('proposalDraft')}</div>}
  </>
  function cancelMerge() {
    const cancel = () => {
      shelf.finish(doc)
      if (show(doc)) reviewFocus.current = doc
      setError(isRule ? 'STALE_RULES' : 'STALE_VERSION')
    }
    if (shelf.paused(doc)) confirm(t('mergeCancelQuestion'), t('mergeDrop'), cancel)
    else cancel()
  }

  return <div className="dpm-root" aria-busy={!!busy} onKeyDown={event => reviewShortcut(event,
    question || latest || conflict || busy || !doc || mode === 'reuse' || !editor.current?.contains(event.target), check)}>
    <style>{style}</style>
    <style>{pagingStyle}</style>
    <div className="dpm-page">
      <header className="dpm-line dpm-head" data-window-drag="">
        {inEditor && <Button variant="back" icon="back" disabled={!!busy} onClick={() => {
          // Browsing the list is not a document switch. Keep the reuse undo point.
          returning.current = true; setInEditor(false)
        }}>{t('back')}</Button>}
        <h1>{t('title')}</h1><span className="dpm-flex"/>
        {!inEditor && mode === 'reuse' && reuseUndo.current && <Button variant="back" disabled={!!busy}
          onClick={focusUndo}>{t('returnToReuse')}</Button>}
        {dirty && <span className="dpm-dirty" title={t('draftNote')}>{t('dirty')}</span>}
        <Button icon="refresh" disabled={!!busy} onClick={() => doc ? load(doc, inEditor) : load()}>{t(listing ? 'refresh' : 'retry')}</Button>
      </header>
      {busy && <div role="status" className="dpm-loading"><progress aria-label={t(busy)}/>{t(busy)}</div>}
      {!busy && failedRead && <ReadNotice t={t} recovery={failedRead} retry={retryRead} id="dpm-failed"/>}
      {!busy && operation && <div role="alert" className="dpm-message error">
        {operation.label && t(operation.label)} {explain(operation.code)}</div>}
      {(error || externalChange) && <div role="alert" aria-atomic="true" id="dpm-error" className="dpm-message error">{explain(error || 'STALE_VERSION')}
        {conflict && !issue && !latest && <Button onClick={compareLatest} disabled={!!busy}>{t('checkLatest')}</Button>}
      </div>}
      {message && <div role="status" className={notice === 'hitGone' ? 'dpm-message warn' : 'dpm-message ok'}>{message}</div>}
      {!busy && currentRead && <ReadNotice t={t} recovery={currentRead} retry={retryRead} id="dpm-current"/>}
      {issue === 'sessionChanged' && <div role="alert" className="dpm-message warn">{t(issue)}</div>}
      {showProposal && <div className="dpm-message">{t('proposal')}
        <Button onClick={reviewSuggestion} disabled={!!busy}>{t('viewProposal')}</Button>
        <Button disabled={!!busy} onClick={() => run(() => dismiss(listing.suggestion), () => setListing(current => ({ ...current, suggestion: null })), 'loading', proposalFailure)}>{t('dismiss')}</Button>
      </div>}
      {listing && doc && <fieldset disabled={!!busy} className="dpm-work" data-editor={inEditor}>
        <Library {...{ t, listing, doc, select, selectFile, add, ruleDraft, mergingRules, editRules, locateProblem, resume, retryProject, call }} drafts={shelf.entries}
          currentHit={currentHit} isMerging={draft => draft === doc ? !!latest : !!shelf.paused(draft)}
          onScopeChange={(searched, result) => setListing(current => invalidateProjects(current, searched, result))}
          onHit={(hit, query, caseSensitive) => selectFile(hit, { query, caseSensitive })}/>
        <article className="dpm-editor" ref={editor} onSelect={e => shelf.remember(doc, e.target)}
          onScrollCapture={e => shelf.remember(doc, e.target)}>
          {!latest && header}
          {!latest && mode !== 'reuse' && <Insights {...{ t, doc, select }}/>}
          {!latest && <div className="dpm-tabs">
            {(isRule ? ['edit', 'diff', 'preview'] : doc.editing && !conflict && !issue ? ['edit', 'diff', 'reuse'] : ['edit', 'diff']).map(tab =>
              <button type="button" key={tab} aria-pressed={mode === tab} onClick={() => switchTab(tab)}>{t(tab)}</button>)}
          </div>}
          {latest ? <Merge {...{ doc, latest, t, shelf, blockAdopt, header }} onAccept={acceptLatest}>
              <Button disabled={!!issue} onClick={() => acceptLatest()}>{t('useLatest')}</Button>
              <Button onClick={cancelMerge}>{t('mergeCancel')}</Button>
            </Merge>
            : mode === 'reuse' ? <Reuse {...{ doc, listing, t, sessionId, call, update, busy, issue, inEditor, reuseUndo }}
              conflict={conflict || error === 'reuseVersionChanged'} onClose={() => {
               returnToText.current = true; switchTab('edit', true)
            }}/>
            : mode === 'diff' ? <Difference t={t} doc={doc}/>
            : mode === 'preview' ? <PromptPreview key={doc.revision} t={t} rules={doc.rules}/>
            : isRule ? <RuleEditor key={JSON.stringify([sessionId, doc.selected, doc.revision, ruleEpoch])} {...{ t, doc, update, add, confirm, invalid }}/>
            : <FileEditor {...{ t, doc, update, invalid }}/>}
          {!latest && mode !== 'reuse' && <footer>
            {dirty && !isRule && !doc.text.trim() && <p className="dpm-red">{t(doc.file.version === null ? 'emptyFile' : 'clearFile')}</p>}
            <p>{t(isRule ? 'rulesNote' : remoteFile ? 'remoteFile' : sessionId === null ? 'defaultPolicyNote' : 'fileNote')}</p>
            <div className="dpm-line dpm-actions">
              {dirty && <Button onClick={discard}>{t('discard')}</Button>}
              <Button variant="primary" title={t('reviewShortcut')} aria-keyshortcuts={submit === check ? 'Control+s Meta+s' : undefined}
                disabled={!dirty || !!issue || conflict} onClick={submit}>
                {t(saveLabel ?? 'check')}
              </Button>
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
