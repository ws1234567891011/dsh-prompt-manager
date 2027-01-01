export function ruleTextView(raw) {
  return raw.replace(/\r\n?/g, '\n')
}

const visible = unit => unit === '\r' ? '\n' : unit

// Offsets are UTF-16 units, like textarea.selectionEnd. Never split a CRLF.
function commonHead(raw, view, rawEnd = raw.length, end = view.length) {
  let i = 0, j = 0
  while (i < rawEnd && j < end && visible(raw[i]) === view[j]) {
    i += raw.startsWith('\r\n', i) ? 2 : 1
    j++
  }
  return [i, j]
}

function sameView(raw, view) {
  if (raw.length < view.length || raw.length > 2 * view.length) return false
  if (!raw.includes('\r')) return raw === view
  const [i, j] = commonHead(raw, view)
  return i === raw.length && j === view.length
}

// Infer one contiguous edit. The optional base belongs to this rule ID, not its list position.
export function editRuleText(raw, value, selectionEnd, base) {
  const next = ruleTextView(value)
  if (typeof base === 'string' && base !== raw && sameView(base, next)) {
    // A no-op must not undo a draft/proposal that only changed line endings.
    return sameView(raw, next) ? raw : base
  }
  if (!raw.includes('\r')) return next

  let rawEnd = raw.length, end = next.length
  function keepTail(rawStart, start) {
    while (rawEnd > rawStart && end > start && visible(raw[rawEnd - 1]) === next[end - 1]) {
      rawEnd -= raw[rawEnd - 1] === '\n' && raw[rawEnd - 2] === '\r' ? 2 : 1
      end--
    }
  }
  // Anchor repeated lines at the post-edit caret when possible. A stale or absent
  // hint cannot force us to discard a matching prefix or the rest of the suffix.
  if (Number.isSafeInteger(selectionEnd) && selectionEnd >= 0) keepTail(0, selectionEnd)
  const [rawStart, start] = commonHead(raw, next, rawEnd, end)
  keepTail(rawStart, start)
  if (rawStart === rawEnd && start === end) return raw

  const inserted = next.slice(start, end), suffix = raw.slice(rawEnd)
  // A bare CR and the following LF are two visible breaks. Promote just the CR
  // to CRLF so the following LF remains a separate break, including on deletion.
  const bridge = raw[rawStart - 1] === '\r' && (inserted || suffix)[0] === '\n' ? '\n' : ''
  return raw.slice(0, rawStart) + bridge + inserted + suffix
}

// One ref per mounted rule textarea, never in drafts or payloads. Reset it on
// discard/session change even if the baseline and text are identical. Only
// publish the returned history when the corresponding edit was accepted.
export function editRuleInput(history, { base, rules, revision, proposal, proposedIn }, { id, text: raw }, value, selectionEnd, inputType) {
  const next = ruleTextView(value)
  // rulesDoc reuses the base array on reopen; an ordinary undo maps a new one.
  const same = history && rules !== base && history.id === id && history.base === base &&
    history.revision === revision && history.proposal === proposal && history.proposedIn === proposedIn &&
    history.frames[history.at] === raw
  let { frames, at, anchor } = same ? history : { frames: [raw], at: 0, anchor: raw }
  if (!sameView(raw, next)) {
    // Native undo may coalesce several events. Never choose a point from the
    // wrong direction, or infer undo just because two visible strings match.
    const undo = inputType === 'historyUndo', redo = inputType === 'historyRedo'
    const hit = undo ? frames.findLastIndex((text, i) => i < at && sameView(text, next))
      : redo ? frames.findIndex((text, i) => i > at && sameView(text, next)) : -1
    if (hit >= 0) at = hit
    else {
      // After a remount or eviction, the same visible value is not proof of
      // restoring storage. Keep the breaks we can still trace to the draft.
      // Only fall back to storage when no break survived in the input.
      const origin = anchor !== undefined && sameView(anchor, next) ? anchor
        : !/[\r\n]/.test(raw) && (!proposal || undo) ? base.find(rule => rule.id === id)?.text : undefined
      const text = editRuleText(raw, next, selectionEnd, origin)
      // An unseen native point does not invalidate the surrounding history.
      // Only an ordinary edit after undo starts a new branch.
      if (!undo) at++
      frames = [...frames.slice(0, at), text, ...((undo || redo) ? frames.slice(at) : [])]
    }
  }
  // Bound UTF-16 units, not bytes. Always keep the current frame as proof of
  // continuity or drop the entire history. Evict farthest points first.
  const text = frames[at], maxUnits = 2_097_152
  if (text.length > maxUnits) return { text, history: undefined }
  if (anchor?.length > 524_288) anchor = undefined
  let lo = 0, hi = frames.length, size = frames.reduce((n, frame) => n + frame.length, 0)
  while (hi - lo > 64 || size > maxUnits) {
    if (at - lo > hi - 1 - at) size -= frames[lo++].length
    else size -= frames[--hi].length
  }
  return { text, history: { id, base, revision, proposal, proposedIn, anchor, frames: frames.slice(lo, hi), at: at - lo } }
}
