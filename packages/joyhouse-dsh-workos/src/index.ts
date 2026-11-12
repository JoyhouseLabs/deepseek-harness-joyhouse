import type { Context } from '@deepseek-ai/cordis'
import { clientRequestSchema } from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { DraftStore } from './store.ts'
import { EnterpriseConnection } from './cloud.ts'
import { WorkService } from './service.ts'
import { WorkError } from './contracts.ts'

export const name = 'joyhouse-workos'
export const inject = ['connection', 'webServer']

/** Same authenticated owner RPC as official Harness plugins; never an unauthenticated HTTP file server. */
export function apply(ctx: Context): void {
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(ctx.webServer.host) || ctx.connection.allowsRemoteAuthorities)
    throw new Error('WORKOS_LOOPBACK_REQUIRED')
  const store = new DraftStore(dshHomePath('joyhouse', 'workos', 'drafts.sqlite'))
  ctx.effect(() => () => store.close(), 'workos: local drafts')
  const service = new WorkService(store, new EnterpriseConnection(process.env.JOYHOUSE_WORKOS_URL, process.env.JOYHOUSE_WORKOS_TOKEN))
  const handle = async (method: string, input: unknown) => {
    try {
      const value = await service.call(method, input)
      return { ok: true, value }
    }
    catch (error) {
      return { ok: false, error: { code: 'internal', message: error instanceof WorkError ? error.message : 'WORKOS_UNAVAILABLE', details: {} } }
    }
  }
  // Exact Fetch routes retain Harness owner authentication without registering a second HTTP channel.
  ctx.connection.fetch.register({
    path: '/api/joyhouse-workos/call', methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return new Response('JSON required', { status: 415 })
      const message = clientRequestSchema.safeParse(await request.json().catch(() => null))
      if (!message.success || message.data.method !== 'joyhouse-workos/call') return new Response('Invalid RPC envelope', { status: 400 })
      const payload = message.data.payload as { method?: unknown; params?: unknown } | null
      if (!payload || typeof payload.method !== 'string') return new Response('Invalid method', { status: 400 })
      return Response.json({ type: 'server-response', rpcId: message.data.rpcId, result: await handle(payload.method, payload.params) })
    },
  })
}
