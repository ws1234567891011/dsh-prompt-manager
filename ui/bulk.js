import { MAX_NAME, MAX_RULES, ruleProblem } from '../lib/shared.js'
import { summary } from './model.js'

export const bulkLabels = {
  bulkSearch: ['搜索规则名称或正文', 'Search rule names or text'],
  bulkStatus: ['按启用状态筛选', 'Filter by rule status'],
  bulkAll: ['全部', 'All'], bulkOn: ['已启用', 'Enabled'], bulkOff: ['已关闭', 'Disabled'],
  bulkEmpty: ['没有符合条件的规则。', 'No matching rules.'],
  bulkReset: ['清除筛选', 'Clear filters'],
  bulkSelect: ['勾选第 {position} 条：{name}', 'Select rule {position}: {name}'],
  bulkSelectAll: ['全选当前结果（{count}）', 'Select all results ({count})'],
  bulkSelected: ['已选 {count} 条', '{count} selected'],
  bulkScope: ['更改搜索或筛选条件会清空勾选。', 'Changing the search or filter clears the selection.'],
  bulkEnable: ['预览启用', 'Review enabling'], bulkDisable: ['预览关闭', 'Review disabling'],
  bulkEnableTitle: ['批量启用规则', 'Enable selected rules'],
  bulkDisableTitle: ['批量关闭规则', 'Disable selected rules'],
  bulkImpact: ['已选 {count} 条，将更改 {changes} 条，其余保持不变。', 'Of {count} selected, {changes} will change. The rest stay as they are.'],
  bulkActive: ['启用条数', 'Enabled rules'], bulkBytes: ['启用正文（UTF-8 字节）', 'Enabled text (UTF-8 bytes)'],
  bulkTotal: ['全部正文（UTF-8 字节）', 'All text (UTF-8 bytes)'],
  bulkDraftOnly: ['只修改草稿，保存整组规则后才会生效。', 'Only the draft changes. Save the rule set to apply it.'],
  bulkConfirm: ['确认修改草稿', 'Update draft'],
  bulkStale: ['规则或勾选范围已变更，请重新预览。', 'The rules or selection changed. Review again.'],
  bulkUnchanged: ['没有需要更改的规则。', 'No rules would change.'],
  bulkCopy: ['复制第 {position} 条：{name}（副本默认关闭）', 'Duplicate rule {position}: {name} (disabled copy)'],
  bulkCopySuffix: ['（副本）', ' (copy)'],
}

// Keep the original position even when the results are a subset of the draft.
export function filterRules(rules, query = '', status = 'all') {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  return rules.flatMap((rule, index) => {
    if (status !== 'all' && rule.enabled !== (status === 'on')) return []
    if (terms.length) {
      const content = `${rule.name}\n${rule.text}`.toLowerCase()
      if (!terms.every(term => content.includes(term))) return []
    }
    return [{ rule, position: index + 1 }]
  })
}

export function selectedRuleIds(visible, checked) {
  return visible.filter(({ rule }) => checked.has(rule.id)).map(({ rule }) => rule.id)
}

function activeUsage(rules) {
  const { count, bytes } = summary(rules)
  return { count, bytes }
}

export function previewBulk(doc, ids, enabled) {
  const selected = new Set(ids)
  const changes = []
  const encoder = new TextEncoder()
  let totalBytes = 0, found = 0
  const rules = doc.rules.map((rule, index) => {
    totalBytes += encoder.encode(rule.text).length
    if (!selected.has(rule.id)) return rule
    found++
    if (rule.enabled === enabled) return rule
    changes.push({ position: index + 1, id: rule.id, name: rule.name })
    return { ...rule, enabled }
  })
  const problem = ruleProblem(rules) || (typeof enabled !== 'boolean' ? 'INVALID_REQUEST'
    : found !== selected.size || ids.length !== selected.size ? 'bulkStale'
    : !changes.length ? 'bulkUnchanged' : null)

  // Snapshot only at review time. A wrapper can be recreated while another file is open,
  // so check the actual ordered draft, revision and selection, not the wrapper identity.
  const stamp = (draft, selection) => JSON.stringify([draft.revision, draft.rules, selection])
  const reviewed = stamp(doc, ids)
  const current = (draft, selection) => reviewed === stamp(draft, selection)
  return {
    enabled, changes, count: ids.length, before: activeUsage(doc.rules), after: activeUsage(rules),
    totalBytes, problem, current,
    confirm(draft, selection) {
      if (problem || !current(draft, selection)) return null
      return { ...draft, rules }
    },
  }
}

export function duplicateRule(doc, sourceId, suffix, newId = crypto.randomUUID()) {
  if (doc.rules.length >= MAX_RULES) return { problem: 'RULE_LIMIT' }
  const source = doc.rules.find(rule => rule.id === sourceId)
  if (!source) return { problem: 'bulkStale' }
  if (doc.base.some(rule => rule.id === newId)) return { problem: 'DUPLICATE_ID' }
  // MAX_NAME is a UTF-16 limit; don't leave half of an emoji before the suffix.
  const name = source.name.trim().slice(0, MAX_NAME - suffix.length).replace(/[\uD800-\uDBFF]$/, '') + suffix
  const rules = [...doc.rules, { id: newId, name, text: source.text, enabled: false }]
  const problem = ruleProblem(rules)
  return problem ? { problem } : { doc: { ...doc, rules, selected: newId } }
}
