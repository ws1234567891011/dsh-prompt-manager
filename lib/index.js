import { CHANNEL } from './shared.js'
import { createFileService } from './files.js'
import { createManager, domainSpec, rpcHandler } from './manager.js'
import { createTool } from './tool.js'

export const name = 'ws-dsh-prompt-manager'
export const inject = ['storageDomain', 'systemPrompt', 'fs', 'sessions', 'workingDirectory', 'workspaceRegistry', 'connection', 'webServer', 'tools']

export async function apply(ctx) {
  const domain = await ctx.storageDomain.open(domainSpec)
  const lifetime = new AbortController()
  let manager
  ctx.effect(() => async () => {
    lifetime.abort()
    await manager?.drain()
    await domain.close()
  }, 'prompt-manager: drain writes and close storage')
  manager = createManager(domain, createFileService(ctx), lifetime.signal)
  ctx.effect(() => ctx.systemPrompt.section({
    name: 'dsh-prompt-manager:rules', order: 100, interpolate: false, text: manager.prompt,
  }), 'prompt-manager: system rules')
  ctx.effect(() => ctx.connection.rpc.handle(CHANNEL, rpcHandler(manager)), 'prompt-manager: owner actions')
  ctx.effect(() => ctx.tools.register(createTool(ctx, manager)), 'prompt-manager: inspect and propose')
}
