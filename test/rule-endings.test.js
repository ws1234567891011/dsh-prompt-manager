import test from 'node:test'
import assert from 'node:assert/strict'
import { createManager, rpcHandler } from '../lib/manager.js'
import { createDrafts } from '../ui/drafts.js'
import { payload } from '../ui/model.js'
import { PAGE_SIZE } from '../ui/paging.js'
import { reviewProposal } from '../ui/proposals.js'
import { acceptPreview, checkedAction, reviewStamp, ruleReview } from '../ui/review.js'
import { differenceBlocks } from '../ui/whitespace.js'

test('规则建议按混合换行折叠，核对和全组提交保留首尾空白及关闭的规则', async () => {
  const sessionId = 'local', p = '1\r2\r\n3\n4\n5\n6\r'
  const stored = { revision: 3, rules: [
    { id: 'main', name: '正文', enabled: true, text: p + '旧' },
    { id: 'off', name: '关闭', enabled: false, text: '未启用' },
    { id: 'keep', name: '不变', enabled: true, text: ' \t保留 \r\n' },
  ] }
  const proposed = { revision: stored.revision, rules: [
    { ...stored.rules[0], text: p + '新' }, { ...stored.rules[1], text: '\t未启用 \r' }, stored.rules[2],
  ] }
  const manager = createManager({ global: { get: () => stored } }, { list: async () => ({ files: [] }) })
  const rpc = rpcHandler(manager), shelf = createDrafts()
  async function call(name, input) {
    const result = await rpc(name, input, undefined, { principal: { kind: 'owner' } })
    if (!result.ok) throw result.error
    return result.value
  }

  await manager.propose(sessionId, 'rules', proposed)
  const listing = await call('list', { sessionId })
  const { preview, recheck } = await reviewProposal(shelf, sessionId, listing.suggestion, call)
  const [main, off] = ruleReview(preview.base, preview.rules).pages[0].items
  assert.deepEqual(differenceBlocks(main.from.text, main.to.text, PAGE_SIZE), [
    { kind: 'context', folded: 3, text: '1\r2\r\n3\n' }, { kind: 'context', text: '4\n5\n6\r' },
    { kind: 'del', text: '旧' }, { kind: 'add', text: '新' },
  ])
  assert.equal(off.to.text, '\t未启用 \r')

  const doc = (await recheck())()
  assert.ok(shelf.track(doc))
  const view = { doc, listing, sessionId, mode: 'diff' }, stamp = reviewStamp(view, shelf)
  const reply = await call('previewRules', payload(doc))
  assert.equal(reply.before, p + '旧\n\n保留')
  assert.equal(reply.after, p + '新\n\n保留')
  for (const [index, text] of [[0, '1\n2\n3\n4\n5\n6\n新'], [1, '未启用']]) {
    const altered = structuredClone(reply)
    altered.rules[index].text = text
    assert.throws(() => acceptPreview(stamp, view, shelf, altered), { code: 'PREVIEW_MISMATCH' })
  }
  const ready = acceptPreview(stamp, view, shelf, reply)
  assert.equal(checkedAction(ready.checked, { ...view, ...ready }, shelf), 'apply')
  assert.deepEqual(payload(ready.doc), proposed)
  assert.equal(manager.prompt(), reply.before)
})
