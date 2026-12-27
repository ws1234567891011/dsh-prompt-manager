import { ruleViolation } from '../lib/shared.js'
import { fileInsights } from './insights.js'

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

export function focusFirst(root, targets) {
  if (!root?.isConnected) return
  for (const target of targets) {
    const item = typeof target === 'string' ? root.querySelector(target) : target
    if (!item || !root.contains(item) || item.matches(':disabled') || !item.getClientRects().length) continue
    item.focus({ preventScroll: true })
    item.scrollIntoView({ block: 'nearest', inline: 'nearest' })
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
