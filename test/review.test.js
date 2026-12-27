import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ruleProblem, MAX_ACTIVE_BYTES, MAX_RULES, MAX_TOTAL_BYTES } from '../lib/shared.js'
import { fileFormat, MAX_FILE_BYTES } from '../lib/format.js'
import { listTargets, reviewProblem, reviewShortcut, saveAction } from '../ui/review.js'
import { dictionary } from '../ui/i18n.js'

const rule = (id, patch = {}) => ({ id: String(id), name: `规则 ${id}`, text: 'a', enabled: true, ...patch })
const inspect = rules => reviewProblem({ kind: 'rules', rules, selected: 'unrelated' })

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
