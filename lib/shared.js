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
  if (rules.length > MAX_RULES) return 'RULE_LIMIT'
  const seen = new Set()
  let bytes = 0
  const encoder = new TextEncoder()
  for (const rule of rules) {
    if (seen.has(rule.id)) return 'DUPLICATE_ID'
    seen.add(rule.id)
    const name = rule.name.trim()
    if (!name || name.length > MAX_NAME || /[\r\n\0]/.test(name)) return 'RULE_NAME'
    if (!rule.text.trim()) return 'RULE_TEXT'
    if (!rule.name.isWellFormed() || !rule.text.isWellFormed() || rule.text.includes('\0')) return 'INVALID_TEXT'
    bytes += encoder.encode(rule.text).length
    if (bytes > MAX_TOTAL_BYTES) return 'TOTAL_LIMIT'
  }
  if (encoder.encode(assemble(rules)).length > MAX_ACTIVE_BYTES) return 'ACTIVE_LIMIT'
  return null
}
