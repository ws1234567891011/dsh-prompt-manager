import { ruleViolation } from '../lib/shared.js'
import { fileInsights } from './insights.js'
import { changed, reviewed, ruleChanges, targetEntry, targetIssue } from './model.js'

// A review belongs to one edit and its authorised entry, not to an entire
// project list. Unrelated probes may replace the list while a dialog is open.
export function reviewStamp({ doc, listing, sessionId, latest }, shelf) {
  if (!doc || !listing || sessionId === undefined || shelf.get(doc) !== doc || targetIssue(doc, listing, sessionId)) return null
  const { entry, group } = doc.file ? targetEntry(doc.file, listing) : {}
  return { doc, sessionId, latest, merge: shelf.paused(doc)?.state, entry,
    context: doc.file ? listing.projectIssue : listing.revision,
    directory: group?.path, scope: group?.scopeKey, generation: group?.scopeGeneration, retry: group?.retryOrder, invalidated: group?.invalidated }
}

export function currentReview(stamp, view, shelf) {
  if (!stamp || !view) return false
  const now = reviewStamp(view, shelf)
  return !!now && Object.keys(now).every(key => stamp[key] === now[key])
}

// Verify the response and ownership before touching the shelf: tracking a
// clean document removes the previous draft, including any paused merge.
export function acceptPreview(stamp, view, shelf, preview) {
  if (!currentReview(stamp, view, shelf) || stamp.latest || stamp.merge) throw { code: 'reviewExpired' }
  const doc = reviewed(stamp.doc, preview)
  if (!shelf.track(doc)) throw { code: 'DRAFT_LIMIT' }
  const canSave = changed(doc) && !(doc.file && view.listing.projectIssue === 'remote')
  return { doc, checked: canSave ? { ...stamp, doc } : null }
}

// An external create/delete is a conflict, not a lost entry. Keep the
// comparison action reachable even though the old save is no longer valid.
export function entryConflict(doc, listing) {
  if (!doc?.file) return false
  const { entry } = targetEntry(doc.file, listing)
  return entry?.status === (doc.file.version === null ? 'exists' : 'missing')
}

export function checkedAction(stamp, view, shelf) {
  if (!stamp || stamp !== view?.checked || view.busy || view.conflict || view.latest ||
      !currentReview(stamp, view, shelf)) return null
  const { doc, listing, mode } = view
  return saveAction(doc, stamp.doc, mode, doc.file && (listing.projectIssue === 'remote' || entryConflict(doc, listing)))
}

// The button and the review hint must agree, even when a project goes offline.
export function saveAction(doc, checked, mode, blocked) {
  if (!doc || checked !== doc || mode !== 'diff' || blocked) return null
  return doc.kind === 'rules' ? 'apply' : doc.file.version === null ? 'createFile' : 'save'
}

export function reviewProblem(doc) {
  if (doc.kind === 'rules') {
    const issue = ruleViolation(doc.rules)
    return issue && { ...issue, id: doc.rules[issue.index].id }
  }
  const { problem } = fileInsights(doc.file.format, doc.text)
  if (!problem || problem === 'insightUnknown') return null
  return { code: problem === 'INVALID_TEXT' ? problem : 'TOO_LARGE', field: 'text' }
}

// A filter or a dialog can outlive a field error. Resolve the original row
// against the current rules, not the subset visible in the library.
export function problemDraft(doc, problem) {
  if (doc?.kind !== 'rules' || !problem) return null
  const current = reviewProblem(doc)
  if (!current || ['code', 'index', 'field', 'id'].some(key => current[key] !== problem[key])) return null
  if (doc.rules.some((rule, index) => index !== current.index && rule.id === current.id)) return null
  return { ...doc, selected: current.id }
}

// Only the visible page mounts line diffs. The summary and the save target
// always cover the entire comparison, including removals after the last edit.
export const RULE_PAGE_SIZE = 4
export const rulePages = rows => pagesOf(rows, RULE_PAGE_SIZE)
// Ordering shows one compact line per ID, not a whole rule. Page by ID
// before formatting names so toggling markers cannot change the boundaries.
export const orderPages = ids => pagesOf(ids, 16)

function pagesOf(rows, size) {
  const pages = []
  for (let i = 0; i < rows.length; i += size) {
    const items = rows.slice(i, i + size)
    pages.push({ items, from: i + 1, to: i + items.length, total: rows.length })
  }
  return pages
}

export function ruleReview(before, after) {
  const changes = ruleChanges(before, after)
  const counts = { added: 0, modified: 0, shifted: 0, removed: 0 }
  for (const change of changes) {
    const { from, to } = change
    if (from && to && from.enabled === to.enabled && from.name === to.name && from.text === to.text) change.type = 'shifted'
    counts[change.type]++
  }
  const firstRemoval = changes.findIndex(change => change.type === 'removed')
  return { pages: rulePages(changes), counts, firstRemoval }
}

// No write callback is provided to this handler, even on the confirmed diff tab.
export function reviewShortcut(event, blocked, review) {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return
  event.preventDefault()
  event.stopPropagation()
  if (blocked || event.repeat || event.altKey || event.shiftKey || event.isComposing || event.nativeEvent?.isComposing) return
  review()
}

export const listTargets = kind => [
  kind === 'rules' ? '.dpm-rule-item .dpm-row[aria-pressed=true]' : '.dpm-file-row[aria-pressed=true]',
  '.dpm-draft-row[aria-pressed=true]',
  ...(kind === 'rules' ? ['.dpm-rules input[type=search]', '.dpm-add']
    : ['.dpm-project-toggle[data-selected=true]', '.dpm-projects input[type=search]']),
]

export function focusFirst(root, targets, block = 'nearest') {
  if (!root?.isConnected) return
  for (const target of targets) {
    const item = typeof target === 'string' ? root.querySelector(target) : target
    if (!item || !root.contains(item) || item.matches(':disabled') || !item.getClientRects().length) continue
    item.focus({ preventScroll: true })
    if (!item.matches(':focus')) continue
    item.scrollIntoView({ block, inline: 'nearest' })
    return
  }
}

export function openDialog(node, trigger) {
  const root = node.closest('.dpm-root'), page = node.ownerDocument
  const previous = trigger ?? page.activeElement
  node.showModal()
  return () => {
    node.close()
    // React may remove the trigger, open a second question or focus a new field on commit.
    queueMicrotask(() => {
      if (!root?.isConnected || page.querySelector('dialog[open]')) return
      if (page.activeElement !== page.body && page.activeElement !== previous) return
      focusFirst(root, [previous, '.dpm-editor [aria-pressed=true]', '.dpm-row[aria-pressed=true]', '.dpm-head button:not(.back)'])
    })
  }
}
