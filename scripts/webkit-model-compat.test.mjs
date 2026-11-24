import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createContext, runInContext } from 'node:vm'

const source = await readFile(new URL('../apps/desktop/src-tauri/src/desktop/webkit-model-compat.js', import.meta.url), 'utf8')

function frame(setup = '') {
  const context = createContext({})
  const run = code => runInContext(code, context)
  run(setup)
  run(source)
  return run
}

test('leaves native APIs intact and fills each missing API independently', () => {
  for (const missing of ['', 'delete Promise.withResolvers', 'delete Array.prototype.toSorted']) {
    const run = frame(`var make = Promise.withResolvers, sort = Array.prototype.toSorted; ${missing}`)
    assert.equal(run('typeof Promise.withResolvers'), 'function')
    assert.equal(run('typeof Array.prototype.toSorted'), 'function')
    assert.equal(run('make === Promise.withResolvers'), !missing.includes('Promise'))
    assert.equal(run('sort === Array.prototype.toSorted'), !missing.includes('Array'))
    run('make = Promise.withResolvers; sort = Array.prototype.toSorted')
    run(source)
    assert.equal(run('make === Promise.withResolvers && sort === Array.prototype.toSorted'), true)
  }
})

test('a legacy frame can resolve and reject capabilities from a Promise subclass', async () => {
  const run = frame('delete Promise.withResolvers')
  const cap = run('class Deferred extends Promise {}; var cap = Deferred.withResolvers(); cap')
  assert.equal(run('cap.promise instanceof Deferred'), true)
  cap.resolve('ready')
  assert.equal(await cap.promise, 'ready')
  const failed = run('Promise.withResolvers()')
  const reason = Error('offline')
  failed.reject(reason)
  await assert.rejects(failed.promise, error => error === reason)
  assert.throws(() => run('Promise.withResolvers.call(function () {})'), { name: 'TypeError' })
})

test('a legacy frame sorts a dense copy without changing the provider rows', () => {
  const run = frame('delete Array.prototype.toSorted')
  run('var rows = [3,,2,1]; var result = rows.toSorted((a, b) => a - b)')
  assert.deepEqual(Array.from(run('result')), [1, 2, 3, undefined])
  assert.equal(run('3 in result && !(1 in rows) && rows[0] === 3'), true)
  assert.deepEqual(Array.from(run('Array.prototype.toSorted.call({0:"z", 1:"a", length:2.7})')), ['a', 'z'])
  assert.throws(() => run('[].toSorted(null)'), { name: 'TypeError' })
  assert.equal(run('Object.prototype.propertyIsEnumerable.call(Array.prototype, "toSorted")'), false)
})
