// Shared by the Host and the compiled Client. Never interpolate rule titles or file contents.
export const CHANNEL = '/ws-dsh-prompt-manager'
export const MAX_RULES = 128
export const MAX_NAME = 80
export const MAX_ACTIVE_BYTES = 65536
export const MAX_TOTAL_BYTES = 524288

export function assemble(rules) {
  return rules.filter(rule => rule.enabled).map(rule => rule.text.trim()).filter(Boolean).join('\n\n')
}

export function sameRules(a, b) {
  return a.length === b.length && a.every((rule, i) => rule.id === b[i].id && rule.enabled === b[i].enabled &&
    rule.name.trim() === b[i].name.trim() && rule.text === b[i].text)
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
