import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { fileFormat } from '../lib/format.js'
import { searchEndpoints } from '../lib/search.js'
import { searchPages } from '../ui/search-pages.js'

const invalid = { code: 'INVALID_REQUEST' }, cancelled = { code: 'CANCELLED' }
const MiB = 1024 * 1024

// Only the fake service knows the bodies. The endpoints must ask for every read using
// the registered workspace, the opaque ID, a cancellation signal and a byte budget.
function fixture(groups) {
  const docs = new Map(), probes = [], reads = []
  const projects = groups.map((entries, i) => {
    const workspaceId = `w${i}`, title = '同名', path = `/projects/${i}`
    const files = entries.map((entry, j) => {
      const { text = '', ...overrides } = typeof entry === 'string' ? { text: entry } : entry
      const id = `${i}-${j}`
      const file = { id, workspaceId, workspaceTitle: title, scope: 'project', name: 'AGENTS.md',
        path: `${path}/${j}/AGENTS.md`, status: 'exists', size: Buffer.byteLength(text), ...overrides }
      docs.set(id, { ...file, version: `version-${id}`, text })
      return file
    })
    return { workspaceId, title, path, scopeKey: i.toString(16).padStart(64, '0'), projectRoot: path, projectIssue: null, files }
  })
  const service = {
    indexProjects: () => projects.map(({ workspaceId, title, path, scopeKey }) => ({ workspaceId, title, path, scopeKey })),
    async describeProject(workspaceId, signal) {
      probes.push({ workspaceId, signal })
      return projects.find(item => item.workspaceId === workspaceId)
    },
    async read(sessionId, id, workspaceId, signal, maxBytes) {
      reads.push({ sessionId, id, workspaceId, signal, maxBytes })
      return docs.get(id)
    },
  }
  const args = { workspaceIds: projects.map(item => item.workspaceId), scopeKeys: projects.map(item => item.scopeKey), query: 'x' }
  const lifetime = new AbortController()
  const api = searchEndpoints(service, lifetime.signal)
  return { ...api, args, lifetime, service, projects, docs, probes, reads }
}

async function collect(ctx, args = ctx.args) {
  const token = await ctx.searchStart(args)
  const receive = searchPages(args)
  const pages = []
  do {
    const before = ctx.reads.length
    pages.push(await ctx.searchNext(token))
    const page = pages.at(-1)
    assert.deepEqual(receive(page)?.stats, page.stats, 'the Client must accept a valid Host page')
    assert.ok(ctx.reads.length - before <= 4)
    assert.ok(pages.length <= 100)
  } while (!pages.at(-1).done)
  await assert.rejects(ctx.searchNext(token), cancelled)
  assert.deepEqual(await ctx.searchCancel(token), { cancelled: false })
  return pages
}

test('严格限定登记项目和字面查询；不接受路径、会话、伪造字段或跨实例令牌', async () => {
  const ctx = fixture([['x']])
  const { args, searchStart, searchNext, searchCancel } = ctx
  for (const patch of [
    { path: '/any' }, { sessionId: 's' }, { caseSensitive: 'yes' }, { workspaceIds: [] },
    { workspaceIds: ['w0', '/any'] }, { workspaceIds: ['../w0'] }, { workspaceIds: Array(2049).fill('w0') },
    ...['', '   ', 'x\nx', '\r', 'a\0', '\uD800', 'x'.repeat(257)].map(query => ({ query })),
  ]) await assert.rejects(searchStart({ ...args, ...patch }), invalid)
  await assert.rejects(searchStart(args, AbortSignal.abort()), cancelled)
  const token = await searchStart(args)
  assert.deepEqual(Object.keys(token), ['token'])
  for (const fn of [searchNext, searchCancel]) {
    await assert.rejects(fn({ token: 'w0' }), invalid)
    await assert.rejects(fn({ ...token, path: '/any' }), invalid)
  }
  const other = searchEndpoints(ctx.service)
  await assert.rejects(other.searchNext(token), cancelled)
  assert.deepEqual(await other.searchCancel(token), { cancelled: false })
  assert.deepEqual(await searchCancel(token), { cancelled: true })
  assert.deepEqual(await searchCancel(token), { cancelled: false })
  assert.equal(ctx.probes.length + ctx.reads.length, 0)
})

test('检索必须逐项绑定勾选时的项目主目录，拒绝丢失、错序、重复或过期的范围标识', async () => {
  const ctx = fixture([['x'], ['x']])
  const { args, searchStart, projects } = ctx
  for (const scopeKeys of [[], ['any/path'], [args.scopeKeys[0]], [1, 2], Array(2049).fill(args.scopeKeys[0])]) {
    await assert.rejects(searchStart({ ...args, scopeKeys }), invalid)
  }
  for (const scopeKeys of [undefined, [...args.scopeKeys].reverse(), Array(2).fill(args.scopeKeys[0])]) {
    await assert.rejects(searchStart({ ...args, scopeKeys }), { code: 'INVALID_FILE' })
  }
  projects[1].scopeKey = 'f'.repeat(64)
  await assert.rejects(searchStart(args), { code: 'INVALID_FILE' })
  projects.pop()
  await assert.rejects(searchStart(args), { code: 'INVALID_FILE' })
  assert.equal(ctx.probes.length + ctx.reads.length, 0)
})

test('登记回执重复时不按顺序猜测目录，也不把勾选项误报为已移动', async () => {
  const ctx = fixture([['x'], ['x']])
  const rows = ctx.service.indexProjects()
  const other = { ...rows[0], path: '/other', scopeKey: 'f'.repeat(64) }
  const unavailable = { code: 'SEARCH_UNAVAILABLE', details: { changedWorkspaceIds: [], unavailableWorkspaceIds: ['w0'] } }
  for (const index of [[...rows, other], [other, ...rows]]) {
    ctx.service.indexProjects = () => index
    await assert.rejects(ctx.searchStart(ctx.args), unavailable)
  }
  assert.equal(ctx.probes.length + ctx.reads.length, 0)
  ctx.service.indexProjects = () => rows
  const token = await ctx.searchStart(ctx.args)
  const read = ctx.service.read
  ctx.service.read = (...args) => {
    ctx.service.indexProjects = () => [other, ...rows]
    return read(...args)
  }
  await assert.rejects(ctx.searchNext(token), unavailable)
  await assert.rejects(ctx.searchNext(token), cancelled)
})

test('转义正则元字符，保留空格，按原始 UTF-16 列号定位，大小写可选且每行只命中一次', async () => {
  const query = ' Ab.*[](?)+^${}|\\ '
  const ctx = fixture([[`秘密\nİ🧭${query}${query}\n\n${query.toLowerCase()}\n${query.trim()}\n不返回全文`]])
  const [page] = await collect(ctx, { ...ctx.args, query })
  assert.deepEqual(page.hits.map(h => [h.line, h.column]), [[2, 4], [4, 1]])
  assert.deepEqual(page.hits[0], {
    id: '0-0', workspaceId: 'w0', workspaceTitle: '同名', name: 'AGENTS.md', path: '/projects/0/0/AGENTS.md',
    version: 'version-0-0', line: 2, column: 4, snippet: `İ🧭${query}${query}`,
  })
  assert.equal(JSON.stringify(page).includes('秘密'), false)
  const [sensitive] = await collect(ctx, { ...ctx.args, query, caseSensitive: true })
  assert.equal(sensitive.hits.length, 1)
  assert.deepEqual(sensitive.hits[0], page.hits[0])
  assert.equal(sensitive.limited, false)
  assert.equal(sensitive.limit, null)
})

test('长行截取命中附近的片段，不截断代理对或回传其余正文', async () => {
  const ctx = fixture([['before'.repeat(1000) + '😃' + 'a'.repeat(47) + 'x' + 'b'.repeat(47) + '😃' + 'after'.repeat(1000)]])
  const [page] = await collect(ctx)
  const hit = page.hits[0]
  assert.equal(hit.column, 6050)
  assert.equal(hit.snippet, '…😃' + 'a'.repeat(47) + 'x' + 'b'.repeat(47) + '😃…')
  assert.ok(hit.snippet.isWellFormed())
})

test('分批按登记选择顺序增量返回，共享上级文件只读一次，单批最多四路并发', async () => {
  const shared = { path: '/repo/AGENTS.md', text: 'x' }
  const ctx = fixture([[shared, 'x', 'x', 'x', 'x'], [shared, 'x'], [''], [], ['x']])
  let active = 0, peak = 0
  const read = ctx.service.read
  ctx.service.read = async (...args) => {
    peak = Math.max(peak, ++active)
    await setImmediate()
    if (args[1] === '0-0') await setImmediate()
    active--
    return read(...args)
  }
  const pages = await collect(ctx, { ...ctx.args, workspaceIds: ['w0', ...ctx.args.workspaceIds],
    scopeKeys: [ctx.args.scopeKeys[0], ...ctx.args.scopeKeys] })
  assert.equal(peak, 4)
  assert.deepEqual(pages.map(p => p.hits.map(h => h.id)), [['0-0', '0-1', '0-2', '0-3'], ['0-4', '1-1'], ['4-0']])
  assert.deepEqual(pages.map(p => p.stats.projects), [4, 4, 5])
  assert.deepEqual(pages.map(p => p.stats.hits), [4, 6, 7])
  assert.deepEqual(pages.at(-1).stats, { projects: 5, totalProjects: 5, files: 8, bytes: 7, hits: 7, skipped: 0, duplicates: 1 })
  assert.deepEqual(ctx.probes.map(p => p.workspaceId), ctx.args.workspaceIds)
  assert.equal(ctx.reads.length, 7)
  for (const item of ctx.reads) {
    assert.equal(item.sessionId, null)
    assert.equal(item.workspaceId, ctx.docs.get(item.id).workspaceId)
    assert.equal(item.maxBytes, 1)
    assert.ok(item.signal instanceof AbortSignal)
  }
})

test('探测中迁移和失联分开返回，仅提供受影响的登记 ID，整页不读正文', async () => {
  const ctx = fixture([['x'], ['x'], ['x']])
  ctx.service.describeProject = id => id === 'w0' ? { ...ctx.projects[0], path: '/moved' }
    : id === 'w1' ? { ...ctx.projects[1], scopeUnavailable: true } : ctx.projects[2]
  const token = await ctx.searchStart(ctx.args)
  await assert.rejects(ctx.searchNext(token), { code: 'INVALID_FILE',
    details: { changedWorkspaceIds: ['w0'], unavailableWorkspaceIds: ['w1'] } })
  await assert.rejects(ctx.searchNext(token), cancelled)
  assert.equal(ctx.reads.length, 0)
})

test('翻页前和最后一批读取后均复核已读目录，失效时不返回旧命中或保留令牌', async () => {
  for (const when of ['before', 'after']) for (const reason of ['removed', 'moved', 'offline']) {
    const ctx = fixture([['x'], Array(5).fill('x')])
    const token = await ctx.searchStart(ctx.args)
    assert.equal((await ctx.searchNext(token)).hits.length, 4)
    function change() {
      if (reason === 'removed') ctx.projects.shift()
      else ctx.projects[0].path = reason === 'offline' ? '' : '/moved'
    }
    if (when === 'before') change()
    else {
      const read = ctx.service.read
      ctx.service.read = async (...args) => {
        const file = await read(...args)
        if (file.id === '1-4') change()
        return file
      }
    }
    await assert.rejects(ctx.searchNext(token), reason === 'offline'
      ? { code: 'SEARCH_UNAVAILABLE', details: { changedWorkspaceIds: [], unavailableWorkspaceIds: ['w0'] } }
      : { code: 'INVALID_FILE', details: { changedWorkspaceIds: ['w0'] } })
    assert.equal(ctx.reads.length, when === 'before' ? 4 : 6)
    await assert.rejects(ctx.searchNext(token), cancelled)
  }
})

test('项目探测失败、文件无权读取或过期时仅报告安全原因，跳过待创建文件', async () => {
  const ctx = fixture([['x'], ['x'], ['x'], [
    { status: 'missing' }, { status: 'unavailable', reason: 'UNSAFE_PATH' }, { scope: 'global', text: 'x' },
    'x', 'x', 'x', 'x', 'x', 'x',
  ]])
  const describe = ctx.service.describeProject
  ctx.service.describeProject = async (...args) => {
    if (args[0] === 'w0') throw Object.assign(new Error('secret'), { code: 'secret' })
    if (args[0] === 'w1') throw Object.assign(new Error('secret'), { code: 'INVALID_FILE' })
    if (args[0] === 'w2') return { ...ctx.projects[2], projectIssue: 'unavailable' }
    return describe(...args)
  }
  const read = ctx.service.read
  ctx.service.read = async (...args) => {
    const result = await read(...args)
    if (result.id === '3-3') throw Object.assign(new Error('secret'), { code: 'ACCESS_DENIED' })
    if (result.id === '3-4') return { ...result, status: 'missing', version: null }
    if (result.id === '3-5') return { ...result, path: '/secret' }
    if (result.id === '3-6') return { ...result, text: 'xsecret' }
    if (result.id === '3-7') throw new Error('secret')
    return result
  }
  const pages = await collect(ctx)
  assert.deepEqual(pages.flatMap(p => p.skipped.map(s => s.reason)), ['IO_ERROR', 'INVALID_FILE', 'IO_ERROR',
    'INVALID_FILE', 'UNSAFE_PATH', 'ACCESS_DENIED', 'STALE_VERSION', 'STALE_VERSION', 'STALE_VERSION', 'IO_ERROR'])
  assert.deepEqual(pages.flatMap(p => p.hits.map(h => h.id)), ['3-8'])
  assert.equal(pages.at(-1).stats.skipped, 10)
  assert.equal(ctx.reads.length, 6)
  assert.equal(JSON.stringify(pages).includes('secret'), false)
})

test('文件标识不完整不发读取；读回名称、目录或版本异常不产生错误命中', async () => {
  const ctx = fixture([[{ id: '', text: 'x' }, { path: null, text: 'x' }, { name: '', text: 'x' },
    'x', { directory: '/projects/0/4', text: 'x' }, 'x', 'x']])
  ctx.docs.get('0-3').name = 'CLAUDE.md'
  ctx.docs.get('0-4').directory = '/other'
  ctx.docs.get('0-5').version = 123
  const [page] = await collect(ctx)
  assert.deepEqual(ctx.reads.map(r => r.id), ['0-3', '0-4', '0-5', '0-6'])
  assert.deepEqual(page.hits.map(h => h.id), ['0-6'])
  assert.deepEqual(page.skipped[0], { workspaceId: 'w0', reason: 'INVALID_FILE' })
  assert.deepEqual(page.skipped.slice(1).map(s => s.reason), ['STALE_VERSION', 'STALE_VERSION', 'STALE_VERSION'])
  assert.equal(page.stats.skipped, 4)
})

test('核对读回的原始字节数：保留 BOM 和混合换行的正常命中，不展示缺字正文', async () => {
  const original = '\uFEFFx中\r\nx\nx\r'
  const entry = { text: 'x中\nx\nx\n', size: Buffer.byteLength(original), format: fileFormat(original) }
  const ctx = fixture([[entry, entry, 'x中', 'x中']])
  ctx.docs.get('0-1').text = 'x\nx\nx\n'
  ctx.docs.get('0-2').text = 'x'
  ctx.docs.get('0-3').text = 'x\uD800'
  const [page] = await collect(ctx)
  assert.deepEqual(page.hits.map(h => [h.id, h.line]), [['0-0', 1], ['0-0', 2], ['0-0', 3]])
  assert.deepEqual(page.skipped.map(s => s.reason), Array(3).fill('STALE_VERSION'))
  assert.equal(page.stats.skipped, 3)
})

test('不同文件上限 128，命中上限 200；跨批次精确截断并释放令牌', async () => {
  const files = fixture([Array(130).fill('a')])
  const last = (await collect(files)).at(-1)
  assert.equal(last.limit, 'files')
  assert.ok(last.limited && last.done)
  assert.equal(last.stats.files, 128)
  assert.equal(files.reads.length, 128)
  const hits = fixture([['x\n'.repeat(199), 'a', 'a', 'a', 'x\nx', 'x\n'.repeat(500), 'x', 'x', 'x']])
  const pages = await collect(hits)
  assert.deepEqual(pages.map(p => p.hits.length), [199, 1])
  assert.equal(pages[1].limit, 'hits')
  assert.equal(pages[1].stats.hits, 200)
  assert.equal(hits.reads.length, 8)
})

test('深层目录的不可读候选也受总量约束；去重后计算，空文件与占位不发正文请求', async () => {
  const unavailable = { status: 'unavailable', reason: 'FILE_ACCESS_DENIED' }
  const duplicate = { ...unavailable, path: '/root/AGENTS.md' }
  const ctx = fixture([[{ status: 'missing' }, '', duplicate, duplicate, ...Array(256).fill(unavailable), 'x']])
  const pages = await collect(ctx)
  const last = pages.at(-1)
  assert.equal(last.limit, 'files')
  assert.deepEqual(last.stats, { projects: 1, totalProjects: 1, files: 128, bytes: 0, hits: 0, skipped: 127, duplicates: 1 })
  assert.ok(pages.every(page => page.skipped.length <= 4))
  assert.ok(pages.flatMap(page => page.skipped).every(item => item.reason === 'FILE_ACCESS_DENIED'))
  assert.equal(ctx.reads.length, 0)
})

test('按文件原始字节预留 16 MiB，含 BOM/CRLF、失败和同批并发；剩余不足不发读请求', async () => {
  const original = '\uFEFF' + '中'.repeat((MiB - 7) / 3) + 'aa\r\n'
  const full = { text: original.slice(1).replace('\r\n', '\n'), size: Buffer.byteLength(original), format: fileFormat(original) }
  for (const size of [MiB, MiB / 2]) {
    const ctx = fixture([[...Array(15).fill(full), 'a'.repeat(size), full, 'x']])
    const read = ctx.service.read
    ctx.service.read = async (...args) => {
      const item = await read(...args)
      if (item.id === '0-2') throw Object.assign(new Error(), { code: 'INVALID_TEXT' })
      return item
    }
    const pages = await collect(ctx), page = pages.at(-1)
    assert.equal(pages.length, size === MiB ? 4 : 5)
    assert.equal(page.stats.files, 16)
    assert.ok(page.done && page.limited)
    assert.equal(page.limit, 'bytes')
    assert.equal(page.stats.bytes, 15 * MiB + size)
    assert.equal(page.stats.skipped, 1)
    assert.equal(ctx.reads.length, 16)
    assert.equal(ctx.reads.reduce((n, r) => n + r.maxBytes, 0), page.stats.bytes)
    if (size < MiB) {
      assert.deepEqual(page.stats, pages.at(-2).stats)
      assert.deepEqual(page.hits, [])
      assert.deepEqual(page.skipped, [])
    }
  }
})

test('同一批次超出余量时只计入已处理的文件，保留本批命中和跳过项', async () => {
  const full = 'a'.repeat(MiB)
  const ctx = fixture([[...Array(15).fill(full), 'b'.repeat(MiB / 2), 'x',
    { status: 'unavailable', reason: 'ACCESS_DENIED' }, { size: MiB + 1 }, full]])
  const page = (await collect(ctx)).at(-1)
  assert.equal(page.limit, 'bytes')
  assert.deepEqual(page.stats, { projects: 1, totalProjects: 1, files: 19, bytes: 15.5 * MiB + 1, hits: 1, skipped: 2, duplicates: 0 })
  assert.deepEqual(page.hits.map(h => h.id), ['0-16'])
  assert.deepEqual(page.skipped.map(s => s.reason), ['ACCESS_DENIED', 'TOO_LARGE'])
  assert.equal(ctx.reads.length, 17)
})

test('单令牌禁止并发翻页，主动取消、RPC 中断及卸载均中止进行中的操作，不返回迟到结果', async () => {
  for (const mode of ['cancel', 'rpc', 'dispose']) {
    const ctx = fixture([['x']])
    const rpc = new AbortController()
    const started = Promise.withResolvers()
    const method = mode === 'rpc' ? 'describeProject' : 'read'
    const original = ctx.service[method]
    ctx.service[method] = async (...args) => {
      const signal = args[method === 'read' ? 3 : 1]
      started.resolve(signal)
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
      return original(...args)
    }
    const token = await ctx.searchStart(ctx.args)
    const promise = ctx.searchNext(token, rpc.signal)
    const signal = await started.promise
    await assert.rejects(ctx.searchNext(token), invalid)
    if (mode === 'cancel') assert.deepEqual(await ctx.searchCancel(token), { cancelled: true })
    if (mode === 'rpc') rpc.abort()
    if (mode === 'dispose') ctx.lifetime.abort()
    assert.equal(signal.aborted, true)
    await assert.rejects(promise, cancelled)
    await assert.rejects(ctx.searchNext(token), cancelled)
    if (mode === 'dispose') await assert.rejects(ctx.searchStart(ctx.args), cancelled)
  }
})

test('限制四个活跃令牌，闲置两分钟自动释放，成功翻页只延长自身期限', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ctx = fixture([Array(5).fill('x')])
  const tokens = await Promise.all(Array.from({ length: 4 }, () => ctx.searchStart(ctx.args)))
  assert.equal(new Set(tokens.map(t => t.token)).size, 4)
  await assert.rejects(ctx.searchStart(ctx.args), invalid)
  t.mock.timers.tick(90_000)
  assert.equal((await ctx.searchNext(tokens[0])).done, false)
  t.mock.timers.tick(30_001)
  for (const token of tokens.slice(1)) await assert.rejects(ctx.searchNext(token), cancelled)
  const newest = await ctx.searchStart(ctx.args)
  assert.equal((await ctx.searchNext(tokens[0])).done, true)
  t.mock.timers.tick(120_001)
  await assert.rejects(ctx.searchNext(newest), cancelled)
})
