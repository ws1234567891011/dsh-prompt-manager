import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../lib/index.js'
import { createManager, domainSpec, rpcHandler } from '../lib/manager.js'
import { createTool } from '../lib/tool.js'
import { CHANNEL } from '../lib/shared.js'

const one = { id: 'first', name: '管理用名称', enabled: true, text: '  规则 {{cwd}}  ' }
const two = { id: 'second', name: 'Rule 2', enabled: true, text: 'two\nlines' }
const disabled = { id: 'off', name: 'disabled', enabled: false, text: 'never sent' }
const full = { revision: 0, rules: [one, disabled, two] }
const owner = { principal: { kind: 'owner' } }
const sessionId = 'session-a'
const file = { id: 'a'.repeat(64), text: '原文', version: 'v1', status: 'exists', path: 'AGENTS.md' }

function setup() {
  const log = []
  let stored = structuredClone(domainSpec.global.initial)
  const domain = { global: {
    get: () => stored,
    async set(value) {
      await Promise.resolve()
      stored = domainSpec.global.schema.parse(value)
      log.push('set')
    },
  }, async close() { log.push('close') } }
  const files = {
    async list(session) { return { cwd: session, files: [file], projectIssue: null } },
    async read(session, id) { assert.equal(session, sessionId); assert.equal(id, file.id); return file },
    async preview(session, id, version, text) {
      if (version !== file.version) throw Object.assign(new Error('stale'), { code: 'STALE_VERSION' })
      return { before: (await files.read(session, id)).text, after: text }
    },
    async save(...args) { await files.preview(...args); log.push('file'); return { ...file, text: args[3], version: 'v2' } },
  }
  const ctx = {
    sessions: { get: id => id === sessionId ? { id } : undefined },
    workingDirectory: { host: () => undefined },
    tools: { get: () => ({}) }, get: () => ({ resolve: () => ({ mode: 'danger-full-access' }) }),
  }
  const manager = createManager(domain, files)
  const rpc = rpcHandler(manager)
  const call = (name, args, peer = owner) => rpc(name, args, new AbortController().signal, peer)
  const tool = createTool(ctx, manager)
  const run = args => tool.execute(args, { agent: { id: sessionId } })
  return { manager, domain, files, ctx, call, log, run, tool }
}

test('启动和卸载只持有一个普通系统段；无示例、无默认写入、按生命周期释放', async () => {
  const { ctx, domain, log } = setup()
  const registrations = {}, disposers = []
  const capture = key => value => { registrations[key] = value; return () => { delete registrations[key] } }
  ctx.effect = fn => disposers.push(fn())
  ctx.storageDomain = { open: async spec => { assert.equal(spec, domainSpec); return domain } }
  ctx.systemPrompt = { section: capture('section') }
  ctx.connection = { rpc: { handle: (channel, handler) => { assert.equal(channel, CHANNEL); return capture('handler')(handler) } } }
  ctx.tools.register = capture('tool')
  await apply(ctx)
  const { section, handler, tool } = registrations
  assert.equal(tool.name, 'prompt_manager')
  assert.equal(section.complete, undefined)
  assert.equal(section.interpolate, false)
  assert.equal(section.text(), '')
  assert.deepEqual(log, [])
  assert.equal((await handler('saveRules', full, undefined, owner)).ok, true)
  assert.equal(section.text(), '规则 {{cwd}}\n\ntwo\nlines')
  for (const dispose of disposers.reverse()) await dispose()
  assert.deepEqual(registrations, {})
  assert.deepEqual(log, ['set', 'close'])
})

test('所有项目只面向所有者页面，跨项目接口不接受任意路径或会话参数，Agent 不获得此权限', async () => {
  const { files, manager, call, run } = setup()
  const id = 'c'.repeat(64), workspaceId = 'other', target = { id, workspaceId }
  const edit = { ...target, version: 'v2', text: 'draft' }
  const workspaces = [{ workspaceId, title: '其他项目', path: '/other', files: [target] }]
  const seen = []
  files.listProjects = async () => { seen.push('list'); return workspaces }
  files.read = async (...args) => { seen.push(args); return target }
  files.preview = async (...args) => { seen.push(args); return {} }
  files.save = async (...args) => { seen.push(args); return {} }
  assert.deepEqual((await call('library', { sessionId: null })).value.workspaces, workspaces)
  assert.equal((await call('list', { sessionId })).value.workspaces, undefined)
  assert.equal((await run({ action: 'list' })).files.length, 1)
  assert.deepEqual(seen, ['list'])
  for (const [name, input] of [['library', { sessionId }], ['readProjectFile', target], ['previewProjectFile', edit], ['saveProjectFile', edit]]) {
    assert.equal(manager.query[name], undefined)
    assert.equal((await call(name, input, { principal: { kind: 'guest' } })).error.code, 'ACCESS_DENIED')
    await assert.rejects(run({ action: name }), { code: 'INVALID_REQUEST' })
    assert.equal((await call(name, { ...input, path: '/tmp' })).error.code, 'INVALID_REQUEST')
    if (name !== 'library') {
      assert.equal((await call(name, { ...input, sessionId })).error.code, 'INVALID_REQUEST')
      assert.ok((await call(name, input)).ok)
    }
  }
  for (const args of seen.slice(1)) assert.ok(args.pop() instanceof AbortSignal)
  assert.deepEqual(seen, ['list', [null, id, workspaceId], [null, id, 'v2', 'draft', workspaceId], [null, id, 'v2', 'draft', workspaceId]])
  await assert.rejects(run({ action: 'read_file', ...target }), { code: 'INVALID_REQUEST' })
  assert.equal((await call('previewFile', { sessionId, ...edit })).error.code, 'INVALID_REQUEST')
  files.listProjects = async () => { throw new Error('registry unavailable') }
  const degraded = await call('library', { sessionId })
  assert.equal(degraded.value.registryError, true)
  assert.deepEqual(degraded.value.workspaces, [])
  assert.equal(degraded.value.files[0].id, file.id)
})

test('只有登记项目保存接收权限会话标识，不能传入目录、模式、策略或改写目标', async () => {
  const { files, call } = setup()
  const target = { id: 'a'.repeat(64), workspaceId: 'project' }
  const input = { ...target, text: 'new', version: 'v1', policySessionId: sessionId }
  const seen = []
  files.save = async (...args) => { seen.push(args); return file }
  assert.equal((await call('saveProjectFile', input)).ok, true)
  assert.deepEqual(seen[0].slice(0, 5), [sessionId, target.id, 'v1', 'new', 'project'])
  assert.ok(seen[0][5] instanceof AbortSignal)
  for (const extra of [{ sessionId }, { path: '/' }, { mode: 'danger-full-access' }, { sandboxPolicy: {} },
    { additionalWritableRoots: ['/'] }, { policySessionId: '' }, { policySessionId: 'x'.repeat(513) }]) {
    assert.equal((await call('saveProjectFile', { ...input, ...extra })).error.code, 'INVALID_REQUEST')
  }
  assert.equal((await call('previewProjectFile', input)).error.code, 'INVALID_REQUEST')
  assert.equal((await call('readProjectFile', { ...target, policySessionId: sessionId })).error.code, 'INVALID_REQUEST')
  assert.equal((await call('saveFile', { sessionId, id: file.id, version: 'v1', text: 'x', policySessionId: 'other' })).error.code, 'INVALID_REQUEST')
  assert.equal((await call('saveProjectFile', input, { principal: { kind: 'guest' } })).error.code, 'ACCESS_DENIED')
  assert.equal(seen.length, 1)
})

test('规则存储未发布新版本时不更新生效内容，也不返回虚假的成功回执', async () => {
  const { domain, manager, call } = setup()
  domain.global.set = async () => {}
  assert.equal((await call('saveRules', full)).error?.code, 'STORAGE_FAILED')
  assert.equal(manager.prompt(), '')
  assert.equal(domain.global.get().revision, 0)
})

test('存储写入后首次读回异常：仅在下一次有效读取时同步提示段，不重写', async () => {
  const { call, domain, manager, log } = setup()
  const get = domain.global.get
  let first = true
  domain.global.get = () => {
    const value = get()
    if (value.revision && first) { first = false; throw Error('private storage message') }
    return value
  }
  const result = await call('saveRules', full)
  assert.equal(result.error.code, 'STORAGE_FAILED')
  assert.doesNotMatch(JSON.stringify(result), /private/)
  assert.equal(manager.prompt(), '')
  const listing = (await call('list', { sessionId })).value
  assert.equal(listing.revision, 1)
  assert.deepEqual(listing.rules, full.rules)
  assert.equal(manager.prompt(), '规则 {{cwd}}\n\ntwo\nlines')
  assert.equal((await call('previewRules', { ...full, revision: 1 })).value.before, manager.prompt())
  assert.deepEqual(log, ['set'])
})

test('存储篡改传入对象、返回无效规则或回退版本，不能伪造成功或覆盖已核验提示段', async () => {
  for (const mutate of [next => { next.rules[0].text = 'mutated' }, next => { next.rules[0].name += ' ' },
    next => { next.rules.push(next.rules[0]) }, next => { next.rules[0].enabled = 1 }, next => { next.revision++ }]) {
    const { call, domain, manager } = setup()
    const input = structuredClone(full)
    domain.global.set = async value => { mutate(value); domain.global.get = () => value }
    assert.equal((await call('saveRules', input)).error.code, 'STORAGE_FAILED')
    assert.deepEqual(input, full)
    assert.equal(manager.prompt(), '')
  }
  const { call, domain, manager, log } = setup()
  assert.ok((await call('saveRules', full)).ok)
  const previous = manager.prompt(), stored = domain.global.get()
  stored.rules[0].text = 'changed without a new revision'
  for (const wrong of [stored, full, { ...full, revision: -1 }, { ...full, revision: 2, rules: [null] }]) {
    domain.global.get = () => wrong
    assert.equal((await call('list', { sessionId })).error.code, 'STORAGE_FAILED')
    assert.equal((await call('saveRules', full)).error.code, 'STORAGE_FAILED')
    assert.equal(manager.prompt(), previous)
  }
  assert.deepEqual(log, ['set'])
})

test('修订号到达安全整数上限时仍可查询，不再写出无法验证的下一版本', async () => {
  const { domain, call, log } = setup()
  const revision = Number.MAX_SAFE_INTEGER
  domain.global.get = () => ({ revision, rules: [] })
  assert.equal((await call('list', { sessionId })).value.revision, revision)
  assert.equal((await call('saveRules', { ...full, revision })).error.code, 'STORAGE_FAILED')
  assert.deepEqual(log, [])
})

test('项目索引和按批元数据只面向所有者，不对工具和访客开放', async () => {
  const { files, manager, call, run } = setup()
  files.indexProjects = () => [{ workspaceId: 'w', title: 'W', path: '/w' }]
  files.describeProject = async () => ({ ...files.indexProjects()[0], files: [] })
  for (const [name, input] of [['projectIndex', {}], ['projectBatch', { workspaceIds: ['w'] }]]) {
    assert.equal(manager.query[name], undefined)
    assert.equal((await call(name, input)).value.workspaces.length, 1)
    assert.equal((await call(name, input, { principal: { kind: 'guest' } })).error.code, 'ACCESS_DENIED')
    await assert.rejects(run({ action: name }), { code: 'INVALID_REQUEST' })
  }
})

test('正文检索仅限所有者，Agent、访客与未知工作区不能发起或翻页', async () => {
  const { files, manager, call, run } = setup()
  files.indexProjects = () => [{ workspaceId: 'w', path: '/w', scopeKey: 'a'.repeat(64) }]
  const { workspaces } = (await call('projectIndex', {})).value
  const input = { query: 'q', workspaceIds: ['w'], scopeKeys: [workspaces[0].scopeKey] }
  for (const name of ['searchStart', 'searchNext', 'searchCancel']) {
    assert.equal(manager.query[name], undefined)
    assert.equal((await call(name, input, { principal: { kind: 'guest' } })).error.code, 'ACCESS_DENIED')
    await assert.rejects(run({ action: name }), { code: 'INVALID_REQUEST' })
  }
  assert.equal((await call('searchStart', { ...input, workspaceIds: ['x'] })).error.code, 'INVALID_FILE')
  const token = (await call('searchStart', input)).value
  assert.equal((await call('searchCancel', token)).value.cancelled, true)
  assert.equal((await call('searchNext', token)).error.code, 'CANCELLED')
})

test('检索范围错误通过所有者 RPC 只传递勾选项 ID，不传新路径或异常细节', async () => {
  const { files, call } = setup()
  const input = { query: 'q', workspaceIds: ['a', 'b', 'c'], scopeKeys: ['a', 'b', 'c'].map(id => id.repeat(64)) }
  files.indexProjects = () => [{ workspaceId: 'a', path: '/private', scopeKey: 'd'.repeat(64) },
    { workspaceId: 'b', path: '', scopeKey: null }, { workspaceId: 'c', path: '/c', scopeKey: input.scopeKeys[2] }]
  const { error } = await call('searchStart', input)
  assert.equal(error.code, 'INVALID_FILE')
  assert.deepEqual(error.details, { changedWorkspaceIds: ['a'], unavailableWorkspaceIds: ['b'] })
  assert.ok(!JSON.stringify(error).includes('private'))
  files.indexProjects = () => { throw Error('private') }
  const unavailable = (await call('searchStart', input)).error
  assert.equal(unavailable.code, 'SEARCH_UNAVAILABLE')
  assert.deepEqual(unavailable.details, { changedWorkspaceIds: [] })
  assert.ok(!JSON.stringify(unavailable).includes('private'))
})

test('规则预览无副作用；排序、修改、全部关闭、清空及重启后准确恢复', async () => {
  const { call, domain, files, log, manager } = setup()
  const initial = await call('previewRules', full)
  assert.deepEqual(initial.value, { before: '', after: '规则 {{cwd}}\n\ntwo\nlines', rules: full.rules, change: 'update' })
  assert.equal(manager.prompt(), '')
  assert.deepEqual(log, [])
  const saved = await call('saveRules', full)
  assert.equal(saved.value.revision, 1)
  saved.value.rules[0].text = '修改响应不能改变存储'
  assert.equal(createManager(domain, files).prompt(), initial.value.after)
  await call('saveRules', { revision: 1, rules: [two, { ...one, text: 'new' }] })
  assert.equal(manager.prompt(), 'two\nlines\n\nnew')
  await call('saveRules', { revision: 2, rules: [disabled] })
  assert.equal(manager.prompt(), '')
  assert.deepEqual((await call('saveRules', { revision: 3, rules: [] })).value, { revision: 4, rules: [] })
  assert.equal(createManager(domain, files).prompt(), '')
})

test('两个窗口并发保存只会提交一个版本，失败不会更新生效内容或阻塞队列', async () => {
  const { call, manager, log, domain } = setup()
  const results = await Promise.all([call('saveRules', full), call('saveRules', { revision: 0, rules: [] })])
  assert.equal(results[0].ok, true)
  assert.equal(results[1].error.code, 'STALE_RULES')
  assert.deepEqual(log, ['set'])
  const original = domain.global.set
  domain.global.set = async () => { throw new Error('private data') }
  const error = await call('saveRules', { revision: 1, rules: [] })
  assert.equal(error.error.code, 'STORAGE_FAILED')
  assert.ok(!JSON.stringify(error).includes('private data'))
  assert.equal(manager.prompt(), '规则 {{cwd}}\n\ntwo\nlines')
  domain.global.set = original
  assert.equal((await call('saveRules', { revision: 1, rules: [] })).ok, true)
  assert.equal(manager.prompt(), '')
})

test('拒绝无权调用、伪造字段和无效内容，规则预算按 UTF-8 字节计算', async () => {
  const { call, log } = setup()
  for (const peer of [null, {}, { principal: { kind: 'guest' } }]) {
    for (const name of ['list', 'readFile', 'saveRules', 'saveFile']) assert.equal((await call(name, full, peer)).error.code, 'ACCESS_DENIED')
  }
  assert.equal((await call('__proto__', {})).error.code, 'INVALID_REQUEST')
  for (const [rules, code] of [
    [[one, one], 'DUPLICATE_ID'], [[{ ...one, name: '   ' }], 'RULE_NAME'], [[{ ...one, text: ' ' }], 'RULE_TEXT'],
    [[{ ...one, text: '中'.repeat(22000) }], 'ACTIVE_LIMIT'], [[{ ...disabled, text: '中'.repeat(180000) }], 'TOTAL_LIMIT'],
    [[{ ...one, enabled: 'false' }], 'INVALID_REQUEST'], [[{ ...one, text: 'a\0' }], 'INVALID_TEXT'],
  ]) {
    const input = { revision: 0, rules }
    assert.equal(domainSpec.global.schema.safeParse(input).success, false)
    for (const endpoint of ['saveRules', 'previewRules']) assert.equal((await call(endpoint, input)).error.code, code)
  }
  assert.equal((await call('saveFile', { sessionId, id: file.id, version: null, text: '', path: 'x' })).error.code, 'INVALID_REQUEST')
  assert.deepEqual(log, [])
})

test('44 文件分页不复制编辑器专用的混合换行映射', async () => {
  const { files, run, call } = setup()
  files.read = async () => ({ ...file, format: { mixed: 'abc'.repeat(10000) } })
  assert.equal((await call('readFile', { sessionId, id: file.id })).value.format.mixed.length, 30000)
  assert.deepEqual(await run({ action: 'read_file', id: file.id }), { ...file, nextOffset: null })
})

test('工具与页面共用只读和提案检查，建议按会话隔离，不能借工具保存或确认', async () => {
  const { call, run, manager, log, ctx, tool } = setup()
  const listing = await run({ action: 'list' })
  assert.equal(listing.files[0].id, file.id)
  assert.equal(listing.files[0].text, undefined)
  const read = await run({ action: 'read_file', id: file.id })
  assert.deepEqual(read, { ...(await call('readFile', { sessionId, id: file.id })).value, nextOffset: null })
  const input = { id: file.id, version: 'v1', text: 'draft' }
  const preview = await call('previewFile', { sessionId, ...input })
  const suggested = await run({ action: 'propose_file', ...input })
  assert.equal(preview.value.after.length, suggested.afterLength)
  assert.equal(suggested.saved, false)
  assert.equal((await call('list', { sessionId: 'b' })).value.suggestion, null)
  const query = { sessionId, token: suggested.token }
  assert.equal((await call('suggestion', query)).value.text, 'draft')
  const stale = { ...input, version: 'v0' }
  assert.equal((await call('previewFile', { sessionId, ...stale })).error.code, 'STALE_VERSION')
  await assert.rejects(run({ action: 'propose_file', ...stale }), { code: 'STALE_VERSION' })
  const replacement = await run({ action: 'propose_rules', ...full })
  assert.equal((await call('suggestion', query)).error.code, 'STALE_PROPOSAL')
  assert.deepEqual((await call('suggestion', { sessionId, token: replacement.token })).value.draft, full)
  for (const args of [{ action: 'saveRules', ...full }, { action: 'saveFile', ...input }, { action: 'dismiss', ...query },
    { action: 'propose_rules', ...full, confirm: true }, { action: 'list', sessionId: 'elsewhere' }]) {
    await assert.rejects(run(args), { code: 'INVALID_REQUEST' })
  }
  assert.equal(manager.prompt(), '')
  assert.deepEqual(log, [])
  assert.equal((await call('saveFile', { sessionId, ...input })).value.text, 'draft')
  await call('saveRules', full)
  assert.equal((await call('suggestion', { sessionId, token: replacement.token })).error.code, 'STALE_RULES')
  assert.equal((await run({ action: 'read_rule', id: 'first' })).text, one.text)
  assert.deepEqual(log, ['file', 'set'])
  await assert.rejects(tool.execute({ action: 'list' }, {}), { code: 'ACCESS_DENIED' })
  ctx.get = () => ({ resolve: () => ({ mode: 'read-only' }) })
  await assert.rejects(run({ action: 'list' }), { code: 'ACCESS_DENIED' })
})

test('09 查阅过程中被撤销或替换的建议不会返回', async () => {
  const { run, call, files } = setup()
  const proposal = await run({ action: 'propose_file', id: file.id, version: file.version, text: 'draft' })
  const query = { sessionId, token: proposal.token }
  files.read = async () => { await run({ action: 'propose_rules', ...full }); return file }
  assert.equal((await call('suggestion', query)).error.code, 'STALE_PROPOSAL')
})

test('10 工具读分页不会产生不完整的代理对', async () => {
  const { run, call } = setup()
  const text = 'a'.repeat(7999) + '😀b'
  await call('saveRules', { revision: 0, rules: [{ ...one, text }] })
  const args = { action: 'read_rule', id: one.id }
  const first = await run(args)
  assert.equal(first.nextOffset, 7999)
  assert.equal(first.text + (await run({ ...args, offset: first.nextOffset })).text, text)
  await assert.rejects(run({ ...args, offset: 8000 }), { code: 'INVALID_REQUEST' })
})

test('慢预览不得覆盖较新的建议，已忽略的建议也不能被迟到请求恢复', async () => {
  const { files, manager, call } = setup()
  const input = { id: file.id, version: file.version, text: 'first' }
  for (const dismiss of [false, true]) {
    const preview = Promise.withResolvers()
    files.preview = () => preview.promise
    const earlier = manager.propose(sessionId, 'file', input)
    const { token } = await manager.propose(sessionId, 'rules', full)
    if (dismiss) await call('dismiss', { sessionId, token })
    preview.resolve({ before: 'old', after: 'first' })
    await assert.rejects(earlier, { code: 'STALE_PROPOSAL' })
    assert.equal((await manager.query.list({ sessionId })).suggestion?.token, dismiss ? undefined : token)
  }
})

test('保存后只移除旧建议，手动忽略仍会取消同会话正在预览的新建议', async () => {
  for (const action of ['retireSuggestion', 'dismiss']) {
    const { files, manager, call, log } = setup()
    const { token } = await manager.propose(sessionId, 'rules', full)
    const preview = Promise.withResolvers()
    files.preview = () => preview.promise
    const later = manager.propose(sessionId, 'file', { id: file.id, version: file.version, text: 'next' })
    if (action === 'retireSuggestion') assert.equal((await call('saveRules', full)).value.revision, 1)
    assert.deepEqual(await call(action, { sessionId, token }), { ok: true, value: null })
    assert.equal((await manager.query.list({ sessionId })).suggestion, null)
    preview.resolve({ before: file.text, after: 'next' })
    if (action === 'dismiss') {
      await assert.rejects(later, { code: 'STALE_PROPOSAL' })
      assert.equal((await manager.query.list({ sessionId })).suggestion, null)
      assert.deepEqual(log, [])
    } else {
      const next = await later
      assert.equal((await manager.query.list({ sessionId })).suggestion.token, next.token)
      assert.equal((await call('suggestion', { sessionId, token: next.token })).value.text, 'next')
      assert.deepEqual(log, ['set'])
    }
  }
})

test('新建议已就绪时，迟到的保存清理不能移除它；清理后不能再读回原建议', async () => {
  const { files, manager, call } = setup()
  const old = await manager.propose(sessionId, 'rules', full)
  assert.equal((await call('saveRules', full)).value.revision, 1)
  const { token } = await manager.propose(sessionId, 'file', { id: file.id, version: file.version, text: 'next' })
  assert.equal((await call('retireSuggestion', { sessionId, token: old.token })).error.code, 'STALE_PROPOSAL')
  assert.equal((await manager.query.list({ sessionId })).suggestion.token, token)
  const saved = await call('saveFile', { sessionId, id: file.id, version: file.version, text: 'next' })
  assert.equal(saved.value.version, 'v2')
  const read = Promise.withResolvers()
  files.read = () => read.promise
  const pending = call('suggestion', { sessionId, token })
  assert.deepEqual(await call('retireSuggestion', { sessionId, token }), { ok: true, value: null })
  read.resolve(saved.value)
  assert.equal((await pending).error.code, 'STALE_PROPOSAL')
  assert.equal((await call('retireSuggestion', { sessionId, token })).error.code, 'STALE_PROPOSAL')
})

test('保存后的建议清理仅限所有者，严格匹配会话和未过期令牌', async t => {
  const clock = t.mock.method(Date, 'now', () => 1000)
  const { manager, call, run, log } = setup()
  const { token } = await manager.propose(sessionId, 'rules', full)
  const other = await manager.propose('session-b', 'rules', full)
  const query = { sessionId, token }
  assert.equal(manager.query.retireSuggestion, undefined)
  await assert.rejects(run({ action: 'retireSuggestion' }), { code: 'INVALID_REQUEST' })
  assert.equal((await call('retireSuggestion', query, { principal: { kind: 'guest' } })).error.code, 'ACCESS_DENIED')
  for (const invalid of [{ sessionId }, { sessionId: null, token }, { sessionId, token: 'bad' }, { ...query, dismiss: true }]) {
    assert.equal((await call('retireSuggestion', invalid)).error.code, 'INVALID_REQUEST')
  }
  assert.equal((await call('retireSuggestion', { sessionId: 'session-b', token })).error.code, 'STALE_PROPOSAL')
  assert.deepEqual(await call('retireSuggestion', query), { ok: true, value: null })
  assert.equal((await manager.query.list({ sessionId: 'session-b' })).suggestion.token, other.token)
  clock.mock.mockImplementation(() => 1000 + 1800000)
  assert.equal((await call('retireSuggestion', { sessionId: 'session-b', token: other.token })).error.code, 'STALE_PROPOSAL')
  assert.deepEqual(log, [])
})

test('最终确认只回传令牌和剩余毫秒，不重读文件、不移除建议或取消后续预览', async t => {
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  const { files, manager, call, log } = setup()
  const input = { id: file.id, version: file.version, text: 'draft' }
  const { token } = await manager.propose(sessionId, 'file', input)
  const query = { sessionId, token }
  const preview = Promise.withResolvers()
  files.preview = () => preview.promise
  const later = manager.propose(sessionId, 'file', { ...input, text: 'next' })
  files.read = () => assert.fail('unexpected read')
  for (const remainingMs of [1800000, 1]) {
    now = 1000 + 1800000 - remainingMs
    assert.deepEqual(await call('confirmSuggestion', query), { ok: true, value: { token, remainingMs } })
    assert.equal((await manager.query.list({ sessionId })).suggestion.token, token)
  }
  preview.resolve({ before: file.text, after: 'next' })
  const next = await later
  assert.equal((await call('confirmSuggestion', query)).error.code, 'STALE_PROPOSAL')
  assert.equal((await manager.query.list({ sessionId })).suggestion.token, next.token)
  assert.deepEqual(log, [])
})

test('最终确认不接受已忽略、保存后移除或原修订已变的规则建议', async () => {
  const { manager, call } = setup()
  for (const action of ['dismiss', 'retireSuggestion', 'saveRules']) {
    const { token } = await manager.propose(sessionId, 'rules', full)
    const query = { sessionId, token }
    assert.equal((await call('confirmSuggestion', query)).value.token, token)
    assert.ok((await call(action, action === 'saveRules' ? full : query)).ok)
    assert.equal((await call('confirmSuggestion', query)).error.code, action === 'saveRules' ? 'STALE_RULES' : 'STALE_PROPOSAL')
  }
})

test('最终确认严格校验所有者、会话和令牌，不允许自报剩余时长', async () => {
  const { manager, call, run, log } = setup()
  const { token } = await manager.propose(sessionId, 'rules', full)
  const query = { sessionId, token }
  assert.equal(manager.query.confirmSuggestion, undefined)
  await assert.rejects(run({ action: 'confirmSuggestion' }), { code: 'INVALID_REQUEST' })
  assert.equal((await call('confirmSuggestion', query, { principal: { kind: 'guest' } })).error.code, 'ACCESS_DENIED')
  for (const invalid of [{ token }, { sessionId }, { sessionId: null, token }, { sessionId, token: 'bad' }, { ...query, remainingMs: 1 }]) {
    assert.equal((await call('confirmSuggestion', invalid)).error.code, 'INVALID_REQUEST')
  }
  assert.equal((await call('confirmSuggestion', { sessionId: 'session-b', token })).error.code, 'STALE_PROPOSAL')
  assert.deepEqual((await call('suggestion', query)).value.draft, full)
  assert.deepEqual(log, [])
})

test('规则核验期间到期、剩余时间不足一毫秒或超过原有效期，最终确认均失败', async t => {
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  const { manager, call, domain } = setup()
  const { token } = await manager.propose(sessionId, 'rules', full)
  const query = { sessionId, token }
  const expires = now + 1800000
  for (now of [999, expires - 0.5]) {
    assert.equal((await call('confirmSuggestion', query)).error.code, 'STALE_PROPOSAL')
  }
  now = expires - 1
  const get = domain.global.get
  domain.global.get = () => { now = expires; return get() }
  assert.equal((await call('confirmSuggestion', query)).error.code, 'STALE_PROPOSAL')
  assert.equal((await call('confirmSuggestion', query)).error.code, 'STALE_PROPOSAL')
})

test('停用插件取消排队请求，等待已进入文件层的写操作结束', async () => {
  const { files, domain, log } = setup()
  const ac = new AbortController(), started = Promise.withResolvers(), finish = Promise.withResolvers()
  const manager = createManager(domain, files, ac.signal)
  files.save = async (...args) => { started.resolve(args.at(-1)); await finish.promise }
  const first = manager.owner.saveFile({ sessionId, id: file.id, text: 'x', version: file.version }, new AbortController().signal)
  const signal = await started.promise
  const second = manager.owner.saveRules(full)
  ac.abort()
  let done = false
  const drain = manager.drain().then(() => { done = true })
  await Promise.resolve()
  assert.equal(done, false); assert.equal(signal.aborted, true)
  finish.resolve()
  await Promise.all([first, assert.rejects(second, { code: 'CANCELLED' }), drain])
  assert.equal(done, true); assert.deepEqual(log, [])
})
