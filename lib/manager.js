import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { projectEndpoints } from './projects.js'
import { searchEndpoints, SearchScopeError } from './search.js'
import { assemble, exactRules, ruleProblem, sameRules, validRuleSnapshot, MAX_RULES, MAX_TOTAL_BYTES, RULE_ID } from './shared.js'

const rule = z.strictObject({
  id: z.string().regex(RULE_ID),
  name: z.string().trim(), text: z.string().max(MAX_TOTAL_BYTES), enabled: z.boolean(),
})
const revision = z.int().nonnegative()
const sessionId = z.string().min(1).max(512).nullable()
const fileId = z.string().regex(/^[a-f0-9]{64}$/)
const fileVersion = z.string().min(1).max(4096).nullable()
const state = z.strictObject({ revision, rules: z.array(rule).max(MAX_RULES) })
const fileQuery = z.strictObject({ sessionId, id: fileId })
const workspaceQuery = z.strictObject({ workspaceId: z.string().min(1).max(512), id: fileId })
const content = { version: fileVersion, text: z.string().max(1048576) }
const fileEdit = fileQuery.extend(content)
const workspaceEdit = workspaceQuery.extend(content)
// A local session selects the policy only. The registry still selects the file.
const workspaceSave = workspaceEdit.extend({ policySessionId: sessionId.unwrap().optional() })
const scope = z.strictObject({ sessionId })
const suggestion = z.strictObject({ sessionId: sessionId.unwrap(), token: z.uuid() })
const SUGGESTION_TTL_MS = 30 * 60 * 1000

export const domainSpec = {
  name: 'dsh_prompt_manager', version: 1, tables: {},
  global: {
    schema: state.refine(value => !ruleProblem(value.rules)),
    initial: { revision: 0, rules: [] },
  },
}

const errors = {
  INVALID_REQUEST: '请求格式不正确，请刷新页面后再试。',
  ACCESS_DENIED: '当前权限不允许此操作。',
  STALE_RULES: '系统规则已在其他窗口更改。请先对照最新版本。',
  STALE_PROPOSAL: '建议已过期或被替换，请刷新列表。',
  STORAGE_FAILED: '规则存储不可用，未确认保存成功。请重新读取。',
  RULE_LIMIT: '最多可管理 128 条规则。', RULE_NAME: '请填写 1 至 80 个字符的单行名称。',
  RULE_TEXT: '规则正文不能为空。', DUPLICATE_ID: '规则标识重复。',
  TOTAL_LIMIT: '所有规则正文合计不能超过 512 KiB。', ACTIVE_LIMIT: '启用的规则合计不能超过 64 KiB。',
  INVALID_TEXT: '仅支持有效的 UTF-8 文本，不能含空字符。',
  CANCELLED: '操作已取消。', INTERNAL: '操作未完成，请重新读取后再试。',
}
const fileCodes = new Set(['INVALID_FILE', 'UNSAFE_PATH', 'NOT_FILE', 'TOO_LARGE', 'STALE_VERSION', 'IO_ERROR',
  'SESSION_UNAVAILABLE', 'POLICY_UNAVAILABLE', 'OUTSIDE_WORKSPACE', 'READ_ONLY', 'FILE_ACCESS_DENIED', 'UNKNOWN_SAVE'])

export function fail(code) {
  throw Object.assign(new Error(errors[code]), { code })
}

export function publicError(error) {
  if (error?.name === 'AbortError') return { code: 'CANCELLED', message: errors.CANCELLED, details: {} }
  const code = error?.code
  if (error instanceof SearchScopeError) return { code, message: error.message, details: error.details }
  if (Object.hasOwn(errors, code)) return { code, message: errors[code], details: {} }
  if (fileCodes.has(code)) return { code, message: error.message, details: {} }
  return { code: 'INTERNAL', message: errors.INTERNAL, details: {} }
}

function parse(schema, input) {
  const result = schema.safeParse(input)
  if (!result.success) fail('INVALID_REQUEST')
  return result.data
}

// Serialize the read/compare/write operation, not just the storage backend's write.
function writeQueue() {
  let tail = Promise.resolve()
  const enqueue = task => {
    const next = tail.then(task)
    tail = next.catch(() => {})
    return next
  }
  return { enqueue, drain: () => tail }
}

export function createManager(domain, files, disposeSignal) {
  const { enqueue, drain } = writeQueue()
  const flights = new Map()
  const combined = signal => signal && disposeSignal ? AbortSignal.any([signal, disposeSignal]) : signal ?? disposeSignal
  const pending = new Map()
  let confirmed, active
  current()

  // A write may succeed while its first read-back fails. The next verified
  // read must also bring the injected prompt up to date, not just the panel.
  function current(expected) {
    try {
      const value = domain.global.get()
      if (validRuleSnapshot(value) && (!expected || (value.revision === expected.revision && exactRules(value.rules, expected.rules)))) {
        if (!confirmed || value.revision > confirmed.revision) {
          confirmed = structuredClone({ revision: value.revision, rules: value.rules })
          active = assemble(confirmed.rules)
          return confirmed
        }
        if (value.revision === confirmed.revision && exactRules(value.rules, confirmed.rules)) return confirmed
      }
    } catch { /* Do not expose storage details. */ }
    fail('STORAGE_FAILED')
  }

  function validateRules(input, baseline = current()) {
    const value = parse(state, input)
    if (baseline.revision !== value.revision) fail('STALE_RULES')
    const problem = ruleProblem(value.rules)
    if (problem) fail(problem)
    return value
  }

  function previewRules(input) {
    const baseline = current(), draft = validateRules(input, baseline)
    return { before: active, after: assemble(draft.rules), rules: draft.rules,
      change: sameRules(baseline.rules, draft.rules) ? 'unchanged' : 'update' }
  }

  function saveRules(input, signal) {
    signal = combined(signal)
    return enqueue(async () => {
      if (signal?.aborted) fail('CANCELLED')
      const baseline = current(), value = validateRules(input, baseline)
      if (sameRules(baseline.rules, value.rules)) return structuredClone(baseline)
      if (value.revision === Number.MAX_SAFE_INTEGER) fail('STORAGE_FAILED')
      const saved = { revision: value.revision + 1, rules: value.rules }
      if (signal?.aborted) fail('CANCELLED')
      try { await domain.global.set(structuredClone(saved)) } catch {
        current(saved)
        fail('STORAGE_FAILED')
      }
      return structuredClone(current(saved))
    })
  }

  function readFile(input, signal) {
    const { sessionId, id } = parse(fileQuery, input)
    return files.read(sessionId, id, undefined, signal)
  }

  function editFile(input, save, signal, registered = false) {
    signal = combined(signal)
    const schema = registered ? (save ? workspaceSave : workspaceEdit) : fileEdit
    const { sessionId = null, policySessionId = null, id, version, text, workspaceId } = parse(schema, input)
    if (!save) return files.preview(sessionId, id, version, text, workspaceId, signal)
    return enqueue(() => {
      if (signal?.aborted) fail('CANCELLED')
      return files.save(registered ? policySessionId : sessionId, id, version, text, workspaceId, signal)
    })
  }

  // Suggestions are disposable drafts, not authorization. Never persist these or put them in the prompt.
  function find(sessionId) {
    for (const [id, value] of pending) if (value.expires <= Date.now()) pending.delete(id)
    return pending.get(sessionId)
  }

  async function propose(sessionId, kind, value, signal) {
    const data = kind === 'rules' ? validateRules(value) : parse(fileEdit, { ...value, sessionId })
    // Request order wins over completion order, including after a dismissal.
    const ticket = Symbol()
    flights.set(sessionId, ticket)
    let preview
    try {
      preview = kind === 'rules' ? previewRules(data) : await editFile(data, false, signal)
      if (signal?.aborted || disposeSignal?.aborted) fail('CANCELLED')
      if (flights.get(sessionId) !== ticket) fail('STALE_PROPOSAL')
    } finally {
      if (flights.get(sessionId) === ticket) flights.delete(sessionId)
    }
    const info = { token: randomUUID(), kind, fileId: kind === 'file' ? data.id : null }
    find(sessionId)
    pending.delete(sessionId)
    if (pending.size >= 16) pending.delete(pending.keys().next().value)
    pending.set(sessionId, { info, data, expires: Date.now() + SUGGESTION_TTL_MS })
    return { ...info, beforeLength: preview.before.length, afterLength: preview.after.length, saved: false }
  }

  function checkedSuggestion(input) {
    const { sessionId, token } = parse(suggestion, input)
    const item = find(sessionId)
    if (!item || item.info.token !== token) fail('STALE_PROPOSAL')
    return { sessionId, token, item }
  }

  // The panel has received the full draft. Check its token again without
  // transferring the file twice or extending the original expiry.
  function confirmSuggestion(input) {
    const { token, item } = checkedSuggestion(input)
    if (item.info.kind === 'rules' && current().revision !== item.data.revision) fail('STALE_RULES')
    const remainingMs = item.expires - Date.now()
    if (!Number.isInteger(remainingMs) || remainingMs < 1 || remainingMs > SUGGESTION_TTL_MS) fail('STALE_PROPOSAL')
    return { token, remainingMs }
  }

  async function removeSuggestion(input, cancelPreview) {
    const { sessionId } = checkedSuggestion(input)
    pending.delete(sessionId)
    // Only an explicit dismissal cancels a newer preview still in flight.
    if (cancelPreview) flights.delete(sessionId)
    return null
  }

  async function getSuggestion(input, signal) {
    const { sessionId, token, item } = checkedSuggestion(input)
    if (item.info.kind === 'rules') return { kind: 'rules', draft: validateRules(item.data) }
    const file = await readFile({ sessionId, id: item.data.id }, signal)
    if (signal?.aborted) fail('CANCELLED')
    if (find(sessionId) !== item || item.info.token !== token) fail('STALE_PROPOSAL')
    if (file.version !== item.data.version) fail('STALE_VERSION')
    return { kind: 'file', file, text: item.data.text.replace(/\r\n?/g, '\n') }
  }

  async function list(input, signal) {
    const { sessionId } = parse(scope, input)
    const result = await files.list(sessionId, signal)
    return { ...result, ...structuredClone(current()), suggestion: find(sessionId)?.info ?? null }
  }

  // Only the owner panel receives the registry. The agent's list and proposals stay session-scoped.
  async function library(input, signal) {
    const { sessionId } = parse(scope, input)
    const [local, registry] = await Promise.all([
      list({ sessionId }, signal),
      files.listProjects(sessionId, signal).then(workspaces => ({ workspaces }), () => ({ workspaces: [], registryError: true })),
    ])
    if (signal?.aborted) fail('CANCELLED')
    return { ...local, ...registry }
  }

  return {
    prompt: () => active, propose, drain,
    // The explicit allowlist is the only interface handed to the model tool.
    query: { list, readFile, previewRules, previewFile: (input, signal) => editFile(input, false, signal) },
    owner: {
      library,
      ...projectEndpoints(files),
      ...searchEndpoints(files, disposeSignal),
      readProjectFile(input, signal) {
        const { id, workspaceId } = parse(workspaceQuery, input)
        return files.read(null, id, workspaceId, signal)
      },
      previewProjectFile: (input, signal) => editFile(input, false, signal, true),
      saveProjectFile: (input, signal) => editFile(input, true, signal, true),
      saveRules, saveFile: (input, signal) => editFile(input, true, signal),
      suggestion: getSuggestion,
      confirmSuggestion,
      dismiss: input => removeSuggestion(input, true),
      retireSuggestion: input => removeSuggestion(input, false),
    },
  }
}

export function rpcHandler(manager) {
  const endpoints = { ...manager.query, ...manager.owner }
  return async (endpoint, payload, signal, peer) => {
    try {
      if (peer?.principal?.kind !== 'owner') fail('ACCESS_DENIED')
      if (signal?.aborted) fail('CANCELLED')
      if (!Object.hasOwn(endpoints, endpoint)) fail('INVALID_REQUEST')
      return { ok: true, value: await endpoints[endpoint](payload, signal) }
    } catch (error) {
      return { ok: false, error: publicError(error) }
    }
  }
}
