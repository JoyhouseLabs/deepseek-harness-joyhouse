import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import DesktopLlmRuntime from '../packages/joyhouse-dsh-workbench/lib/llm.js'

const require = createRequire(new URL('../packages/joyhouse-dsh-workbench/package.json', import.meta.url))
const { Context } = await import(require.resolve('@deepseek-ai/cordis'))
const { LlmAdapter } = await import(require.resolve('@deepseek-ai/dsh-llm'))

test('provider availability preserves routes and fences new and prepared dispatch', async () => {
  const ctx = new Context()
  const providerEnabled = {}
  let calls = 0
  const stop = { type: 'finish', reason: { kind: 'stop' } }

  class TestAdapter extends LlmAdapter {
    async listModels(provider) {
      return [{ provider, id: 'fixture', name: 'Fixture' }]
    }
    async * stream() {
      calls += 1
      yield { type: 'block-start', blockType: 'text', index: 0 }
      yield stop
    }
  }

  try {
    await ctx.plugin(scope => { new DesktopLlmRuntime(scope, { providerEnabled: { get: () => providerEnabled } }) })
    ctx.llm.registerAdapter(['selected', 'other'], new TestAdapter())
    const request = { provider: 'selected', model: 'fixture', tools: [], messages: [] }
    const loadedModels = await ctx.llm.listModels('selected')
    assert.equal(loadedModels.length, 1)
    const prepared = await ctx.llm.prepareCall(request)
    const inFlight = ctx.llm.stream(request)[Symbol.asyncIterator]()
    assert.equal((await inFlight.next()).value.type, 'block-start')

    providerEnabled.selected = false
    assert.deepEqual(await ctx.llm.listModels('selected'), [])
    assert.equal((await ctx.llm.listModels('other')).length, 1)
    assert.ok(ctx.llm.listProviders().some(provider => provider.id === 'selected'))
    await assert.rejects(ctx.llm.prepareCall(request), /Select another model/)
    for (const stream of [ctx.llm.stream(request), prepared.stream({ ...request, ...prepared.config })]) {
      const [terminal] = await Array.fromAsync(stream)
      assert.equal(terminal.reason.kind, 'error')
      assert.match(terminal.reason.failure.message, /is disabled/)
    }
    assert.equal(calls, 1)
    assert.deepEqual((await inFlight.next()).value, stop)
    await inFlight.return()

    providerEnabled.selected = true
    assert.deepEqual(await ctx.llm.listModels('selected'), loadedModels)
    assert.equal((await Array.fromAsync(ctx.llm.stream(request))).at(-1).reason.kind, 'stop')
    assert.equal(calls, 2)
  } finally {
    await ctx.fiber.dispose()
  }
})
