// Shared by the Host and the compiled Client. Never interpolate rule titles or file contents.
export const CHANNEL = '/ws-dsh-prompt-manager'
export const MAX_RULES = 128
export const MAX_NAME = 80
export const MAX_ACTIVE_BYTES = 65536
export const MAX_TOTAL_BYTES = 524288
export const RULE_ID = /^[A-Za-z0-9_-]{1,80}$/

// Keep the owner search and the browser's page checks on the same limits.
export const SEARCH_LIMITS = Object.freeze({ projects: 2048, files: 128, bytes: 16 * 1024 * 1024,
  hits: 200, batch: 4, query: 256, margin: 48 })
export const SEARCH_SKIP_REASONS = Object.freeze(['INVALID_FILE', 'UNSAFE_PATH', 'NOT_FILE', 'TOO_LARGE',
  'INVALID_TEXT', 'STALE_VERSION', 'ACCESS_DENIED', 'FILE_ACCESS_DENIED', 'IO_ERROR'])

export function findPattern(query, caseSensitive) {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caseSensitive ? 'gu' : 'giu')
}

export function assemble(rules) {
  return rules.filter(rule => rule.enabled).map(rule => rule.text.trim()).filter(Boolean).join('\n\n')
}

export function sameRules(a, b) {
  return a.length === b.length && a.every((rule, i) => rule.id === b[i].id && rule.enabled === b[i].enabled &&
    rule.name.trim() === b[i].name.trim() && rule.text === b[i].text)
}

// Stored values and confirmed comparisons must already be canonical. Unlike
// the dirty check, never silently normalize either side of a receipt.
export function exactRules(a, b) {
  return a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((r, i) =>
    r && b[i] && r.id === b[i].id && r.name === b[i].name && r.enabled === b[i].enabled && r.text === b[i].text))
}

// Validate the wire/storage representation, not a partially typed form. Check
// types before using ruleProblem, which expects an editor's well-typed rows.
export function validRuleSnapshot(value) {
  if (!Number.isSafeInteger(value?.revision) || value.revision < 0 || !Array.isArray(value.rules) ||
      value.rules.length > MAX_RULES) return false
  for (const row of value.rules) {
    if (typeof row?.id !== 'string' || !RULE_ID.test(row.id) || typeof row.enabled !== 'boolean' ||
        typeof row.name !== 'string' || row.name.length > MAX_NAME || row.name !== row.name.trim() ||
        typeof row.text !== 'string' || row.text.length > MAX_TOTAL_BYTES || Object.keys(row).length !== 4) return false
  }
  return !ruleProblem(value.rules)
}

export function ruleProblem(rules) {
  return ruleViolation(rules)?.code ?? null
}

// Keep the client focus target and the host's validation order identical.
export function ruleViolation(rules) {
  if (rules.length > MAX_RULES) return { code: 'RULE_LIMIT', index: MAX_RULES, field: 'name' }
  const seen = new Set()
  let bytes = 0, active = 0, over = null
  const encoder = new TextEncoder()
  for (const [index, rule] of rules.entries()) {
    if (seen.has(rule.id)) return { code: 'DUPLICATE_ID', index, field: 'name' }
    seen.add(rule.id)
    const name = rule.name.trim()
    if (!name || name.length > MAX_NAME || /[\r\n\0]/.test(name)) return { code: 'RULE_NAME', index, field: 'name' }
    const body = rule.text.trim()
    if (!body) return { code: 'RULE_TEXT', index, field: 'text' }
    if (!rule.name.isWellFormed()) return { code: 'INVALID_TEXT', index, field: 'name' }
    if (!rule.text.isWellFormed() || rule.text.includes('\0')) return { code: 'INVALID_TEXT', index, field: 'text' }
    bytes += encoder.encode(rule.text).length
    if (bytes > MAX_TOTAL_BYTES) return { code: 'TOTAL_LIMIT', index, field: 'text' }
    if (rule.enabled) {
      active += (active ? 2 : 0) + encoder.encode(body).length
      if (active > MAX_ACTIVE_BYTES) over ??= { code: 'ACTIVE_LIMIT', index, field: 'text' }
    }
  }
  return over
}
