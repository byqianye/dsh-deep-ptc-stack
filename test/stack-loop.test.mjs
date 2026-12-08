import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeTurn, apply, targetsOf } from '../lib/stack-loop.mjs'

const MUTATIONS = ['write', 'edit']
const CHECKS = ['bash', 'pwsh', 'zsh']

/** One `run_code` dispatch at depth 1. */
const dispatch = (seq, name, { isError = false, args = {}, content, root = 'call-1', parent = 'call-1', sub } = {}) => ({
  type: 'tool/ptc-dispatch',
  seq,
  data: { turn: 1, rootCallId: root, parentCallId: parent, subCallId: sub ?? `${parent}:ptc:${seq}`, name, arguments: args, isError, ...(content === undefined ? {} : { content }) },
})

/** One `run_code` dispatch issued by a program that was itself dispatched (depth 2). */
const nested = (seq, name, { isError = false, args = {}, root = 'call-1', parent = 'call-1:ptc:1', sub } = {}) =>
  dispatch(seq, name, { isError, args, root, parent, sub: sub ?? `${parent}:ptc:${seq}` })

const start = (seq, name, { args = {}, root = 'call-1', parent = 'call-1', sub } = {}) => ({
  type: 'tool/ptc-dispatch-start',
  seq,
  data: { turn: 1, rootCallId: root, parentCallId: parent, subCallId: sub ?? `${parent}:ptc:${seq}`, name, arguments: args },
})

test('depth 1: an edit with no check afterwards is missing evidence', () => {
  const events = [
    start(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    dispatch(2, 'edit', { args: { file_path: 'lib/a.mjs' } }),
  ]
  const result = analyzeTurn(events, 1, MUTATIONS, CHECKS)
  assert.equal(result.evidenceMissing, true)
  assert.deepEqual(result.mutatedFiles, ['lib/a.mjs'])
  assert.equal(result.failStreak, 0)
})

test('depth 1: a check after the edit clears the evidence rule', () => {
  const events = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    dispatch(2, 'bash', { args: { command: 'node --test' } }),
  ]
  const result = analyzeTurn(events, 1, MUTATIONS, CHECKS)
  assert.equal(result.evidenceMissing, false)
  assert.deepEqual(result.mutatedFiles, [])
})

test('nested failures count once, not twice (root-only failStreak)', () => {
  // The model's program fails, and the call that failed inside it also failed.
  // Semantically that is ONE attempt at the same idea, so failStreak must be 1.
  const events = [
    dispatch(1, 'run_code', { isError: true }),
    nested(2, 'bash', { isError: true }),
  ]
  const result = analyzeTurn(events, 1, MUTATIONS, CHECKS)
  assert.equal(result.failStreak, 1, 'a nested failure must not be counted a second time')
})

test('a nested check does not prove an outer edit', () => {
  // Outer edit, then a successful bash dispatched from a nested program. The
  // nested success is depth 2, so it must not be read as evidence for the edit.
  const events = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    nested(2, 'bash', { isError: false }),
  ]
  const result = analyzeTurn(events, 1, MUTATIONS, CHECKS)
  assert.equal(result.evidenceMissing, true, 'the outer edit still has no depth-1 proof')
})

test('subCallId namespaces stay independent across depths', () => {
  const events = [
    start(1, 'edit', { args: { file_path: 'outer.mjs' } }),
    dispatch(2, 'edit', { args: { file_path: 'outer.mjs' }, sub: 'call-1:ptc:1' }),
    nested(3, 'edit', { args: { file_path: 'inner.mjs' }, sub: 'call-1:ptc:1:ptc:1' }),
    nested(4, 'edit', { args: { file_path: 'inner.mjs' }, sub: 'call-1:ptc:1:ptc:1' }),
  ]
  const result = analyzeTurn(events, 1, MUTATIONS, CHECKS)
  // Only the depth-1 edit is on the rooted timeline.
  assert.deepEqual(result.mutatedFiles, ['outer.mjs'])
})

test('events are ordered by session sequence, not by arrival order', () => {
  // The dispatch log is drained asynchronously, so the array can arrive out of
  // order. Here the check (seq 5) really happened after the edit (seq 3).
  const events = [
    dispatch(5, 'bash', { args: { command: 'node --test' } }),
    dispatch(3, 'edit', { args: { file_path: 'lib/a.mjs' } }),
  ]
  const result = analyzeTurn(events, 1, MUTATIONS, CHECKS)
  assert.equal(result.evidenceMissing, false, 'seq order says the check came last')
})

test('direct tool/call events still work (non-PTC presets)', () => {
  const events = [
    { type: 'tool/call', seq: 1, data: { turn: 1, callId: 'd1', name: 'edit', arguments: JSON.stringify({ file_path: 'x.mjs' }) } },
    { type: 'tool/result', seq: 2, data: { turn: 1, message: { toolCallId: 'd1', isError: false } } },
  ]
  const result = analyzeTurn(events, 1, MUTATIONS, CHECKS)
  assert.equal(result.evidenceMissing, true)
  assert.deepEqual(result.mutatedFiles, ['x.mjs'])
})

test('a turn other than the target one is ignored', () => {
  const events = [
    { ...dispatch(1, 'edit', { args: { file_path: 'a.mjs' } }), data: { ...dispatch(1, 'edit').data, turn: 2 } },
  ]
  const result = analyzeTurn(events, 1, MUTATIONS, CHECKS)
  assert.equal(result.evidenceMissing, false)
  assert.deepEqual(result.mutatedFiles, [])
})

test('targetsOf accepts both the raw string and the normalized object', () => {
  assert.deepEqual(targetsOf(JSON.stringify({ file_path: 'a.mjs' })), ['a.mjs'])
  assert.deepEqual(targetsOf({ file_path: 'a.mjs' }), ['a.mjs'])
  assert.deepEqual(targetsOf({ path: 'b.mjs', file: 'c.mjs' }), ['b.mjs', 'c.mjs'])
  assert.deepEqual(targetsOf('not json'), [])
  assert.deepEqual(targetsOf(null), [])
})

test('the stop hook sees PTC dispatches in the current turn without a turn field', () => {
  const events = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'step/start', seq: 2, data: { turn: 1, step: 1 } },
    { type: 'tool/ptc-dispatch-start', seq: 3, data: {
      rootCallId: 'call-1', parentCallId: 'call-1', subCallId: 'call-1:ptc:1',
      name: 'edit', arguments: { file_path: 'lib/a.mjs' },
    } },
    { type: 'tool/ptc-dispatch', seq: 4, data: {
      rootCallId: 'call-1', parentCallId: 'call-1', subCallId: 'call-1:ptc:1',
      name: 'edit', arguments: { file_path: 'lib/a.mjs' }, isError: false,
    } },
  ]
  let stop
  const steers = []
  apply({ on: (name, handler) => { if (name === 'agent/turn-stopping') stop = handler }, logger: { warn() {} } }, {})
  stop({ agent: {
    session: { id: 'session-1', header: {}, snapshotEvents: () => events },
    steer: message => steers.push(message),
  }, turn: 1 })
  assert.equal(steers.length, 1, 'an unverified PTC edit must prevent the turn from closing')
  assert.match(steers[0].content[0].text, /no successful check afterwards/)
})

test('untagged dispatches from an earlier turn stay outside the current turn', () => {
  const events = [
    { type: 'turn/start', seq: 1, data: { turn: 1 } },
    { type: 'turn/end', seq: 3, data: { turn: 1 } },
    { type: 'turn/start', seq: 4, data: { turn: 2 } },
    { type: 'tool/ptc-dispatch', seq: 2, data: {
      rootCallId: 'old', parentCallId: 'old', subCallId: 'old:ptc:1',
      name: 'edit', arguments: { file_path: 'old.mjs' }, isError: false,
    } },
  ]
  const result = analyzeTurn(events, 2, MUTATIONS, CHECKS)
  assert.equal(result.evidenceMissing, false)
  assert.deepEqual(result.mutatedFiles, [])
})

test('a non-zero shell result does not count as a successful check', () => {
  const events = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    dispatch(2, 'bash', { args: { command: 'node --test' }, content: [{ type: 'text', text: 'tests failed\n[exit code: 1]' }] }),
  ]
  assert.equal(analyzeTurn(events, 1, MUTATIONS, CHECKS).evidenceMissing, true)
})

test('background and promoted shell jobs do not count as successful checks', () => {
  const background = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    dispatch(2, 'bash', { args: { command: 'npm test', run_in_background: true }, content: [{ type: 'text', text: 'started job-1' }] }),
  ]
  const promoted = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    dispatch(2, 'bash', { args: { command: 'npm test' }, content: [{ type: 'text', text: '[still running after 30000ms; moved to background job job-1]' }] }),
  ]
  assert.equal(analyzeTurn(background, 1, MUTATIONS, CHECKS).evidenceMissing, true)
  assert.equal(analyzeTurn(promoted, 1, MUTATIONS, CHECKS).evidenceMissing, true)
})

/** Run the stop hook once over one turn and collect the steers it produced. */
function collect(events, config = {}) {
  let stop
  const steers = []
  apply({ on: (name, handler) => { if (name === 'agent/turn-stopping') stop = handler }, logger: { warn() {} } }, config)
  stop({ agent: {
    session: { id: 'session-collect', header: {}, snapshotEvents: () => events },
    steer: message => steers.push(message),
  }, turn: 1 })
  return steers
}

test('a zero exit code carrying a space is a successful check', () => {
  const events = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    dispatch(2, 'bash', { args: { command: 'node --test' }, content: [{ type: 'text', text: 'all 12 pass\n[exit code: 0]' }] }),
  ]
  const result = analyzeTurn(events, 1, MUTATIONS, CHECKS)
  assert.equal(result.evidenceMissing, false, 'a spaced zero must count as a pass')
  assert.equal(result.failStreak, 0)
})

test('a zero exit code without a space is a successful check too', () => {
  const events = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    dispatch(2, 'bash', { args: { command: 'node --test' }, content: '[exit code:0]' }),
  ]
  assert.equal(analyzeTurn(events, 1, MUTATIONS, CHECKS).evidenceMissing, false)
})

test('a non-zero exit code stays a failed check however it is spaced', () => {
  for (const marker of ['[exit code: 1]', '[exit code:1]', '[exit code: 2]']) {
    const events = [
      dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
      dispatch(2, 'bash', { args: { command: 'node --test' }, content: marker }),
    ]
    assert.equal(analyzeTurn(events, 1, MUTATIONS, CHECKS).evidenceMissing, true, marker)
  }
})

test('structured results are judged by status, and only an explicit zero proves a pass', () => {
  const cases = [
    [{ kind: 'foreground', exitCode: 0 }, false, 'an explicit zero proves the check'],
    [{ exitCode: 0 }, false, 'a bare zero status proves the check'],
    [{ kind: 'foreground', exitCode: 1 }, true, 'a non-zero exit'],
    [{ exitCode: 2 }, true, 'a non-zero exit without kind'],
    [{ kind: 'foreground' }, true, 'a missing status is unknown, not a pass'],
    [{ kind: 'foreground', exitCode: null }, true, 'a null status is unknown, not a pass'],
    [{ kind: 'promoted', timeoutMs: 30000 }, true, 'a promoted job has not finished'],
    [{ kind: 'background', jobId: 'bash-1' }, true, 'a background job has not finished'],
    [{ kind: 'foreground', exitCode: 0, timedOut: true }, true, 'a timeout'],
    [{ kind: 'foreground', exitCode: 0, aborted: true }, true, 'an abort'],
    [{ kind: 'foreground', exitCode: 0, stopped: 'cancelled' }, true, 'a cancellation'],
    [{ kind: 'foreground', exitCode: 0, signal: 'SIGINT' }, true, 'a signal'],
    [{ kind: 'foreground', exitCode: 0, signal: null }, false, 'no signal is a clean finish'],
    [{ kind: 'foreground', exitCode: 0, sandbox: { denied: true } }, true, 'a denied sandbox'],
  ]
  for (const [content, evidenceMissing, label] of cases) {
    const events = [
      dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
      dispatch(2, 'bash', { args: { command: 'npm test' }, content }),
    ]
    assert.equal(analyzeTurn(events, 1, MUTATIONS, CHECKS).evidenceMissing, evidenceMissing, label)
  }
})

test('a structured result arriving as a JSON text block is read the same way', () => {
  const events = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    dispatch(2, 'bash', { args: { command: 'npm test' }, content: [{ type: 'text', text: JSON.stringify({ kind: 'foreground', exitCode: 1 }) }] }),
  ]
  assert.equal(analyzeTurn(events, 1, MUTATIONS, CHECKS).evidenceMissing, true)
})

test('unrelated JSON printed by a command is not mistaken for a result object', () => {
  const events = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } }),
    dispatch(2, 'bash', { args: { command: 'cat package.json' }, content: [{ type: 'text', text: '{"name":"x","scripts":{"test":"node --test"}}\n[exit code: 0]' }] }),
  ]
  assert.equal(analyzeTurn(events, 1, MUTATIONS, CHECKS).evidenceMissing, false)
})

test('a background dispatch stays unfinished when only the start event carries the flag', () => {
  const events = [
    dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' }, sub: 'call-1:ptc:1' }),
    start(2, 'bash', { args: { command: 'npm test', run_in_background: true }, sub: 'call-1:ptc:2' }),
    // The settle event repeats neither the flag nor the arguments.
    dispatch(3, 'bash', { content: 'started job-7', args: {}, sub: 'call-1:ptc:2' }),
  ]
  assert.equal(analyzeTurn(events, 1, MUTATIONS, CHECKS).evidenceMissing, true, 'the background flag must survive to the settle event')
})

test('two unrelated failures report a streak, not one shared fix', () => {
  const events = [
    dispatch(1, 'bash', { args: { command: 'npm run build' }, isError: true }),
    dispatch(2, 'bash', { args: { command: 'cargo test' }, isError: true }),
  ]
  assert.equal(analyzeTurn(events, 1, MUTATIONS, CHECKS).repeatedIdea, false)
  const steers = collect(events)
  assert.equal(steers.length, 1)
  assert.match(steers[0].content[0].text, /failed in a row/u)
  assert.doesNotMatch(steers[0].content[0].text, /the same fix/u, 'unrelated failures must not be blamed on one fix')
})

test('a repeated identical failure does name the shared fix', () => {
  const events = [
    dispatch(1, 'bash', { args: { command: 'npm test' }, isError: true }),
    dispatch(2, 'bash', { args: { command: 'npm test' }, isError: true }),
  ]
  assert.equal(analyzeTurn(events, 1, MUTATIONS, CHECKS).repeatedIdea, true)
  const steers = collect(events)
  assert.equal(steers.length, 1)
  assert.match(steers[0].content[0].text, /the same fix/u)
})

test('a documentation-only edit is still exempt from the evidence rule', () => {
  const events = [dispatch(1, 'edit', { args: { file_path: 'docs/guide.md' } })]
  assert.equal(collect(events).length, 0)
})

test('the nudge budget stops at two per turn', () => {
  const events = [dispatch(1, 'edit', { args: { file_path: 'lib/a.mjs' } })]
  const steers = []
  let stop
  apply({ on: (name, handler) => { if (name === 'agent/turn-stopping') stop = handler }, logger: { warn() {} } }, {})
  const agent = {
    session: { id: 'session-budget', header: {}, snapshotEvents: () => events },
    steer: () => steers.push(1),
  }
  stop({ agent, turn: 1 })
  events.push(dispatch(2, 'edit', { args: { file_path: 'lib/b.mjs' } }))
  stop({ agent, turn: 1 })
  events.push(dispatch(3, 'edit', { args: { file_path: 'lib/c.mjs' } }))
  stop({ agent, turn: 1 })
  assert.equal(steers.length, 2, 'the budget is two nudges per turn')
})
