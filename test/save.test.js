import test from 'node:test'
import assert from 'node:assert/strict'
import { createManager } from '../lib/manager.js'
import { ruleProblem } from '../lib/shared.js'
import { changed, destructive, fileDoc, reviewed, rulesDoc } from '../ui/model.js'

const a = { id: 'a', name: 'x'.repeat(80), enabled: true, text: ' A ' }
const original = { revision: 12, rules: [a] }
const spaced = { ...original, rules: [{ ...a, name: `  ${a.name}  ` }] }

test('01/02/05 预览与保存使用同一名称规范；忽略无变化，仍校验版本', async () => {
  let writes = 0
  const manager = createManager({ global: { get: () => original, set: () => ++writes } }, {})
  assert.equal(ruleProblem(spaced.rules), null)
  assert.equal(ruleProblem([{ ...a, name: a.name + 'y' }]), 'RULE_NAME')
  assert.equal(changed({ ...rulesDoc(original), ...spaced }), false)
  const preview = manager.query.previewRules(spaced)
  assert.equal(preview.change, 'unchanged')
  assert.deepEqual(reviewed(rulesDoc(spaced), preview).rules, original.rules)
  assert.deepEqual(await manager.owner.saveRules(spaced), original)
  await assert.rejects(manager.owner.saveRules({ ...spaced, revision: 10 }), { code: 'STALE_RULES' })
  assert.equal(writes, 0)
  assert.equal(manager.query.previewRules({ ...original, rules: [{ ...a, name: 'b' }] }).change, 'update')
})

test('03/04 清空与首次创建不同；撤回所有生效规则时要求确认', () => {
  const blank = { ...fileDoc({ version: null, text: '' }, 's'), editing: true }
  assert.ok(changed(blank) && !destructive(blank))
  assert.ok(destructive({ ...blank, file: { version: 'v1', text: 'old' }, text: ' ' }))
  assert.ok(destructive({ ...rulesDoc(original), rules: [{ ...a, enabled: false }] }))
  assert.equal(destructive(rulesDoc(original)), false)
})
