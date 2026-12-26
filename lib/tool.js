import { fail, publicError } from './manager.js'

// Use the registry's wire schema. The shared Host methods validate the full payload at execution time.
const parameters = {
  type: 'object', additionalProperties: false, required: ['action'],
  properties: {
    action: { type: 'string', enum: ['list', 'read_rule', 'read_file', 'propose_rules', 'propose_file'] },
    id: { type: 'string', description: 'Rule or file ID from list.' },
    offset: { type: 'integer', description: 'UTF-16 offset starting at 0. Use nextOffset; do not split surrogate pairs.' },
    revision: { type: 'integer', description: 'Current rule set revision for propose_rules.' },
    rules: { type: 'array', description: 'Full ordered replacement. Keep existing IDs, use a new unique ID for new rules.', items: {
      type: 'object', additionalProperties: false, required: ['id', 'name', 'text', 'enabled'],
      properties: { id: { type: 'string' }, name: { type: 'string' }, text: { type: 'string' }, enabled: { type: 'boolean' } },
    } },
    version: { description: 'Version from read_file, or null for a missing file.', oneOf: [{ type: 'string' }, { type: 'null' }] },
    text: { type: 'string', description: 'Full proposed instruction file.' },
  },
}

function page(value, offset = 0) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > value.text.length) fail('INVALID_REQUEST')
  if (offset < value.text.length && /[\uDC00-\uDFFF]/.test(value.text[offset])) fail('INVALID_REQUEST')
  let end = Math.min(value.text.length, offset + 8000)
  if (end < value.text.length && /[\uD800-\uDBFF]/.test(value.text[end - 1])) end--
  return { ...value, text: value.text.slice(offset, end), nextOffset: end < value.text.length ? end : null }
}

export function createTool(ctx, { query, propose }) {
  async function run(args, exec) {
    const agent = exec.agent
    const session = agent?.id && ctx.sessions.get(agent.id)
    if (!session || exec.host || ctx.workingDirectory.host(session) || !ctx.tools.get('read', agent) ||
        ctx.get('sandboxPolicy')?.resolve({ session }).mode !== 'danger-full-access') fail('ACCESS_DENIED')
    if (exec.signal?.aborted) fail('CANCELLED')
    const sessionId = agent.id
    if (!args || typeof args !== 'object' || Object.keys(args).some(key => !Object.hasOwn(parameters.properties, key))) fail('INVALID_REQUEST')
    const { action, id, offset, revision, rules, version, text } = args
    switch (action) {
      case 'list': {
        const value = await query.list({ sessionId }, exec.signal)
        return { revision: value.revision, rules: value.rules.map(({ id, name, enabled }) => ({ id, name, enabled })),
          files: value.files.map(({ id, path, status }) => ({ id, path, status })), projectIssue: value.projectIssue }
      }
      case 'read_rule': {
        const value = await query.list({ sessionId }, exec.signal)
        const rule = value.rules.find(rule => rule.id === id)
        if (!rule) fail('INVALID_REQUEST')
        return page({ ...rule, revision: value.revision }, offset)
      }
      case 'read_file': {
        // Mixed line endings may have a large map; only the owner editor needs it.
        const { format, ...value } = await query.readFile({ sessionId, id }, exec.signal)
        return page(value, offset)
      }
      case 'propose_rules': return propose(sessionId, 'rules', { revision, rules }, exec.signal)
      case 'propose_file': return propose(sessionId, 'file', { id, version, text }, exec.signal)
      default: fail('INVALID_REQUEST')
    }
  }
  return {
    name: 'prompt_manager',
    description: 'Inspect user-managed rules and instruction files, or propose a draft for review in Prompts. Local Full access with read required. Only the user can save. One suggestion per session; expires in 30 minutes.',
    parameters,
    output: { schema: { type: 'object', additionalProperties: true }, render: (_, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    async execute(args, exec) {
      try { return await run(args, exec) } catch (error) {
        const { code, message } = publicError(error)
        throw Object.assign(new Error(`${code}: ${message}`), { code })
      }
    },
  }
}
