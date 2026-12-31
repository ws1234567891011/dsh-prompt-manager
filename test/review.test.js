import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ruleProblem, MAX_ACTIVE_BYTES, MAX_RULES, MAX_TOTAL_BYTES } from '../lib/shared.js'
import { fileFormat, MAX_FILE_BYTES } from '../lib/format.js'
import { listTargets, reviewProblem, reviewShortcut, ruleReview, RULE_PAGE_SIZE, saveAction } from '../ui/review.js'
import { payload, rulesDoc } from '../ui/model.js'
import { dictionary } from '../ui/i18n.js'

const rule = (id, patch = {}) => ({ id: String(id), name: `规则 ${id}`, text: 'a', enabled: true, ...patch })
const inspect = rules => reviewProblem({ kind: 'rules', rules, selected: 'unrelated' })

test('移除首条时只顺移不算修改，首个删除可直接定位至最后页末项', () => {
  const before = Array.from({ length: MAX_RULES }, (_, i) => rule(i, { name: '同名' }))
  const after = before.slice(1)
  const { counts, pages, firstRemoval } = ruleReview(before, after)
  assert.equal(RULE_PAGE_SIZE, 4)
  assert.deepEqual(counts, { added: 0, modified: 0, shifted: 127, removed: 1 })
  assert.equal(pages.length, 32)
  assert.equal(firstRemoval, 127)
  const removed = pages[Math.floor(firstRemoval / RULE_PAGE_SIZE)].items[firstRemoval % RULE_PAGE_SIZE]
  assert.equal(removed.type, 'removed')
  assert.equal(removed.from.position, 1)
  assert.equal(removed.id, '0')
  assert.equal(pages[0].items[0].type, 'shifted')
  assert.equal(pages[0].items[0].to.position, 1)
  assert.equal(ruleReview(before, before).firstRemoval, -1)
  assert.deepEqual(ruleReview(before, before).pages, [])
})

test('审阅保留所有实际修改和删除的原顺序，不按名称合并，不把翻页状态写入提交内容', () => {
  const before = Array.from({ length: MAX_RULES }, (_, i) => rule(i, { name: 'A', enabled: false }))
  const after = before.map(row => ({ ...row, id: `new-${row.id}` }))
  const draft = { ...rulesDoc({ revision: 23, rules: before }), rules: after }
  const original = structuredClone(draft)
  const { pages, counts, firstRemoval } = ruleReview(draft.base, draft.rules)
  assert.deepEqual(counts, { added: 128, modified: 0, shifted: 0, removed: 128 })
  assert.equal(firstRemoval, 128)
  assert.equal(pages.length, 64)
  assert.deepEqual(pages.flatMap(p => p.items.map(change => change.id)), [...after, ...before].map(row => row.id))
  for (const [i, page] of pages.entries()) {
    assert.deepEqual([page.from, page.to, page.total], [4 * i + 1, 4 * i + 4, 256])
    assert.equal(page.items.length, RULE_PAGE_SIZE)
  }
  assert.deepEqual(payload(draft), { revision: 23, rules: original.rules })
  assert.deepEqual(draft, original)
})

test('启停、改名和改正文即使伴随顺移也只算一次实质修改，删除项可在同页或跨页', () => {
  const before = Array.from({ length: 6 }, (_, i) => rule(i))
  const after = [rule(1, { enabled: false }), rule(2, { name: '次序' }), rule(3, { text: 'a ' }), before[4], before[5]]
  const { pages, counts, firstRemoval } = ruleReview(before, after)
  assert.deepEqual(counts, { added: 0, modified: 3, shifted: 2, removed: 1 })
  assert.deepEqual(pages[0].items.map(item => item.type), ['modified', 'modified', 'modified', 'shifted'])
  assert.equal(firstRemoval, 5)
  assert.deepEqual([pages[1].from, pages[1].to, pages[1].total], [5, 6, 6])
  assert.equal(ruleReview(before.slice(0, 4), after.slice(0, 3)).firstRemoval, 3)
  for (const lang of Object.values(dictionary)) {
    for (const key of ['reviewFirstRemoval', 'reviewItem', 'reviewAllRules', 'reviewAllSuggested', 'shifted']) assert.ok(lang[key])
    assert.match(lang.removeQ, /\{position\}/)
    assert.match(lang.reviewCounts, /\{shifted\}/)
  }
})

test('仅已检查的当前对比页显示实际的保存操作，编辑、复用和失效时不提示保存', () => {
  for (const [doc, key] of [[{ kind: 'rules' }, 'apply'], [{ file: { version: null } }, 'createFile'], [{ file: { version: 'v' } }, 'save']]) {
    assert.equal(saveAction(doc, doc, 'diff', false), key)
    assert.equal(saveAction(doc, { ...doc }, 'diff', false), null)
    assert.equal(saveAction(doc, doc, 'diff', true), null)
    for (const mode of ['edit', 'preview', 'reuse']) assert.equal(saveAction(doc, doc, mode, false), null)
    for (const t of [dictionary.zh, dictionary.en]) { assert.ok(t[key]); assert.match(t.reviewReady, /\{action\}/) }
  }
  assert.equal(saveAction(null, null, 'diff', false), null)
})

test('Ctrl 和 Command + S 在首次检查和已检查后都只请求审阅，不走写入路径', () => {
  const calls = []
  const event = { key: 's', preventDefault: () => calls.push('prevent'), stopPropagation: () => calls.push('stop') }
  for (const trigger of [{ ctrlKey: true }, { metaKey: true, key: 'S' }]) {
    reviewShortcut({ ...event, ...trigger }, false, () => calls.push('review'))
  }
  assert.deepEqual(calls, ['prevent', 'stop', 'review', 'prevent', 'stop', 'review'])
  reviewShortcut(event, false, assert.fail)
  reviewShortcut({ ...event, key: 'p', ctrlKey: true }, false, assert.fail)
  assert.equal(calls.length, 6)
})

test('忙碌、弹窗、长按、输入法及其他组合键不会触发检查或保存', () => {
  for (const flags of [{ blocked: true }, { repeat: true }, { isComposing: true },
    { nativeEvent: { isComposing: true } }, { shiftKey: true }, { altKey: true }]) {
    let prevented = false, stopped = false
    reviewShortcut({ key: 's', ctrlKey: true, preventDefault() { prevented = true },
      stopPropagation() { stopped = true }, ...flags }, flags.blocked, assert.fail)
    assert.ok(prevented && stopped)
  }
})

test('规则校验定位具体标识和首个问题字段，切换选择不影响校验顺序', () => {
  const cases = [
    [{ name: '   ', text: '' }, 'RULE_NAME', 'name'], [{ text: '\t' }, 'RULE_TEXT', 'text'],
    [{ name: '\ud800' }, 'INVALID_TEXT', 'name'], [{ text: 'a\0' }, 'INVALID_TEXT', 'text'],
    [{ id: '0' }, 'DUPLICATE_ID', 'name'],
  ]
  for (const [patch, code, field] of cases) {
    const rules = [rule(0), rule(1, patch), rule(2, { name: '' })]
    assert.deepEqual(inspect(rules), { code, index: 1, field, id: rules[1].id })
    assert.equal(ruleProblem(rules), code)
  }
  assert.equal(inspect([rule(0, { name: '  正常  ' })]), null)
  assert.deepEqual(inspect(Array.from({ length: MAX_RULES + 1 }, (_, i) => rule(i))),
    { code: 'RULE_LIMIT', index: MAX_RULES, field: 'name', id: String(MAX_RULES) })
})

test('按实际 UTF-8、裁剪和分隔符定位累计超限的那一条，不误报刚好到界', () => {
  const rules = [rule(0, { text: '  ' + 'a'.repeat(MAX_ACTIVE_BYTES - 5) }), rule(1, { text: '中 ' })]
  assert.equal(inspect(rules), null)
  assert.deepEqual(inspect([...rules, rule(2)]), { code: 'ACTIVE_LIMIT', index: 2, field: 'text', id: '2' })
  const disabled = rule(0, { enabled: false, text: '📦'.repeat(MAX_TOTAL_BYTES / 4) })
  assert.equal(inspect([disabled]), null)
  assert.deepEqual(inspect([disabled, rule(1)]), { code: 'TOTAL_LIMIT', index: 1, field: 'text', id: '1' })
  assert.equal(inspect([...rules, rule(2), rule(3, { name: '' })]).code, 'RULE_NAME')
})

test('文件校验按落盘的 BOM 和换行开销拦截，正文无效时定位文本框', () => {
  const file = { format: fileFormat('\ufeffx\r\n') }
  const check = text => reviewProblem({ kind: 'file', file, text })
  const edge = 'a'.repeat(MAX_FILE_BYTES - 5) + '\n'
  assert.equal(check(edge), null)
  assert.deepEqual(check(edge + 'b'), { code: 'TOO_LARGE', field: 'text' })
  assert.deepEqual(check('\udfff'), { code: 'INVALID_TEXT', field: 'text' })
  assert.equal(reviewProblem({ kind: 'file', file: {}, text: 'old host' }), null)
})

test('窄屏列表焦点优先当前行，然后草稿和匹配的筛选区，规则与文件互不串用', () => {
  for (const kind of ['rules', 'file']) {
    const [first, draft, ...fallback] = listTargets(kind)
    assert.match(first, kind === 'rules' ? /dpm-rule-item/ : /dpm-file-row/)
    assert.match(first, /aria-pressed=true/)
    assert.match(draft, /dpm-draft-row/)
    assert.ok(fallback.some(key => key.includes(kind === 'rules' ? '.dpm-rules input' : '.dpm-projects input')))
  }
})

test('所有模态入口共用焦点恢复；两个编辑器的无效字段关联读屏提示，快捷键不绑定提交', async () => {
  const read = file => readFile(new URL('../ui/' + file, import.meta.url), 'utf8')
  const page = await read('index.jsx'), fields = await read('components.jsx')
  for (const source of [page, await read('RuleList.jsx'), await read('Reuse.jsx')]) {
    assert.match(source, /useLayoutEffect\(\(\) => openDialog\(/)
    assert.doesNotMatch(source, /\.showModal\(/)
  }
  assert.match(page, /role="alert" aria-atomic="true" id="dpm-error"/)
  assert.match(fields, /'aria-invalid': true, 'aria-describedby': 'dpm-error'/)
  assert.equal((fields.match(/validation\('text', invalid\)/g) ?? []).length, 2)
  assert.match(fields, /validation\('name', invalid\)/)
  assert.match(page, /reviewShortcut\(event,[^;]{1,240}, check\)/)
})
