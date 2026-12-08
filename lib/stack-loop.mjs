/**
 * st-loop — the harness half of the DeepSeek Stack preset.
 *
 * The source pack (https://github.com/aicodeking/deepseek-stack) states two
 * rules as commands a model is supposed to follow on its own:
 *
 *   1. `st-verify-loop`: after every change, run a real command that proves it,
 *      and put the evidence in the same message as the claim.
 *   2. `st-unstick`: if the same fix fails twice, stop and test the premise
 *      instead of trying a third variant.
 *
 * Prose in a persona does not survive a long session, so this plugin enforces
 * both at the turn boundary. It listens on `agent/turn-stopping` — the serial
 * hook that runs before an otherwise finished turn closes — reads the turn's
 * own durable log, and when a rule is violated it `steer()`s one short message
 * back into the session. The steering wakes the loop for one more step, which
 * is exactly the "you are not done yet" the pack describes.
 *
 * Deliberate limits:
 *  - At most `maxSteersPerTurn` steers (default 1): an unverified end of turn
 *    is worth one nudge, never a loop of its own.
 *  - The evidence rule only counts MUTATION tools (write/edit/...). A shell
 *    command can both mutate and verify, so shell results are evidence only —
 *    no false positive from `sed -i && npm test` in one call.
 *  - An edit whose every target is prose (`.md`, `.txt`, …) is exempt: there is
 *    no command that proves a documentation change, and demanding one would
 *    cost a step per document.
 *  - Everything is derived from the session log, so a resumed session behaves
 *    like the original one.
 *  - A failure inside this plugin is logged once and never fails the turn.
 */

/** Cordis plugin name used by loader diagnostics. */
export const name = 'st-stack-loop'

/** Steer messages carry this source kind, so their provenance is explicit. */
const SOURCE_KIND = 'st-stack-loop'

const DEFAULTS = {
  evidence: true,
  unstick: true,
  failStreak: 2,
  maxSteersPerTurn: 2,
  includeSubagents: true,
  mutationTools: ['write', 'edit'],
  checkTools: ['bash', 'pwsh', 'zsh'],
  documentationSuffixes: ['.md', '.mdx', '.txt', '.rst', '.adoc'],
}

/** Read a session's durable events, tolerating both snapshot shapes. */
function snapshotSessionEvents(session) {
  const events = typeof session.snapshotEvents === 'function'
    ? session.snapshotEvents()
    : session.events
  if (!Array.isArray(events)) throw new TypeError('st-stack-loop: session history must be an array')
  return events
}

/** Strict boolean config value, defaulting when the key is absent. */
function booleanOption(config, key) {
  const value = config[key]
  if (value === undefined) return DEFAULTS[key]
  if (typeof value !== 'boolean') throw new TypeError(`${name}: ${key} must be a boolean`)
  return value
}

/** Positive integer config value, defaulting when the key is absent. */
function positiveInteger(config, key) {
  const value = config[key]
  if (value === undefined) return DEFAULTS[key]
  if (!Number.isInteger(value) || value < 1) throw new TypeError(`${name}: ${key} must be a positive integer`)
  return value
}

/** String list config value, defaulting when the key is absent. */
function stringList(config, key) {
  const value = config[key]
  if (value === undefined) return DEFAULTS[key]
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new TypeError(`${name}: ${key} must be an array of tool names`)
  }
  return value
}

/** Parse raw JSON arguments and accept the normalized PTC object shape. */
function argumentsOf(rawArguments) {
  if (typeof rawArguments === 'string') {
    try {
      rawArguments = JSON.parse(rawArguments)
    } catch {
      return {}
    }
  }
  return rawArguments !== null && typeof rawArguments === 'object' && !Array.isArray(rawArguments) ? rawArguments : {}
}

function textOf(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map(block => typeof block?.text === 'string' ? block.text : '').join('\n')
  return typeof content?.text === 'string' ? content.text : ''
}

/** Markers, other than a plain exit code, that mean the command did not finish cleanly. */
const FAILURE_MARKERS = /\[(?:still running after [^\]]+|timed out after [^\]]+|stopped: [^\]]*|killed by signal: [^\]]+|sandbox: [^\]]+)\]/iu

/**
 * Exit markers are read with a capture group, never with a lookahead.
 *
 * The previous form was `exit code:\s*(?!0\])[^\]]+`. `\s*` can backtrack to
 * zero spaces, so for `[exit code: 0]` the lookahead failed with the space
 * consumed and then succeeded with it given back -- a successful command was
 * reported as failed. Reading the number removes the ambiguity, and both
 * `[exit code: 0]` and `[exit code:0]` now count as success.
 */
const EXIT_MARKER = /\[exit code:\s*(-?\d+)\]/giu

function exitMarkersFailed(text) {
  for (const match of text.matchAll(EXIT_MARKER)) {
    if (Number.parseInt(match[1], 10) !== 0) return true
  }
  return false
}

/**
 * The structured result behind a check, when the host hands one over.
 *
 * A dispatch may carry the tool's rendered text blocks, the tool's own JSON
 * result, or a JSON string. Only an object that actually describes an outcome
 * is accepted, so arbitrary JSON printed by a command cannot masquerade as a
 * result object.
 */
function structuredOutcome(content) {
  let value = content
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed.startsWith('{')) return undefined
    try {
      value = JSON.parse(trimmed)
    } catch {
      return undefined
    }
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  // Only real outcome shapes qualify. Arbitrary JSON printed by a command must
  // not be mistaken for the tool's own result object.
  const describesOutcome = value.kind === 'foreground' || value.kind === 'background' || value.kind === 'promoted'
    || typeof value.exitCode === 'number' || value.timedOut === true || value.aborted === true
  return describesOutcome ? value : undefined
}

/**
 * True when a structured result is NOT proof the check passed.
 *
 * Only an explicit zero status proves a pass. A promoted or background job, a
 * timeout, a cancellation, a signal, a denied sandbox and a missing status are
 * all "not proven" -- reading a missing status as success is how an unfinished
 * call became evidence.
 */
function structuredNotProof(result) {
  if (result.kind === 'background' || result.kind === 'promoted') return true
  if (result.timedOut === true || result.aborted === true) return true
  if (typeof result.stopped === 'string' && result.stopped.length > 0) return true
  if (typeof result.signal === 'string' && result.signal.length > 0) return true
  if (result.sandbox !== null && typeof result.sandbox === 'object' && result.sandbox.denied === true) return true
  return result.exitCode !== 0
}

function shellCheckFailed(args, content, isError) {
  if (isError || args.run_in_background === true) return true
  const structured = structuredOutcome(content)
  if (structured !== undefined && structuredNotProof(structured)) return true
  const text = textOf(content)
  const rendered = structuredOutcome(text)
  if (rendered !== undefined && structuredNotProof(rendered)) return true
  if (FAILURE_MARKERS.test(text)) return true
  return exitMarkersFailed(text)
}

/** Best-effort target paths named by a tool call's arguments. */
export function targetsOf(rawArguments) {
  let parsed
  if (typeof rawArguments === 'string') {
    try {
      parsed = JSON.parse(rawArguments)
    } catch {
      return []
    }
  } else {
    parsed = rawArguments
  }
  if (parsed === null || typeof parsed !== 'object') return []
  const found = []
  for (const key of ['file_path', 'filePath', 'path', 'file']) {
    const value = parsed[key]
    if (typeof value === 'string' && value.length > 0) found.push(value)
  }
  return [...new Set(found)]
}

/** True when every path is prose, where no command can prove the change. */
function onlyDocumentation(paths, suffixes) {
  if (paths.length === 0) return false
  const lowered = suffixes.map(suffix => suffix.toLowerCase())
  return paths.every(candidate => {
    const lower = candidate.toLowerCase()
    return lowered.some(suffix => lower.endsWith(suffix))
  })
}

/** One signature per attempt, so unrelated failures never look like a retry. */
function attemptSignature(outcome) {
  const args = outcome.args ?? {}
  const command = typeof args.command === 'string' ? args.command.trim() : ''
  const query = typeof args.query === 'string' ? args.query.trim() : ''
  const target = Array.isArray(outcome.targets) && outcome.targets.length > 0 ? outcome.targets[0] : ''
  return [outcome.name, command, query, target].join('\u0000')
}

/** True only when every failing call in the tail repeats the same attempt. */
function repeatedAttempt(failedTail) {
  if (failedTail.length < 2) return false
  const first = attemptSignature(failedTail[0])
  return failedTail.every(outcome => attemptSignature(outcome) === first)
}

function eventsForTurn(events, turn) {
  // PTC dispatch records settle asynchronously, so use session sequence rather than arrival order.
  const ordered = events.every(event => typeof event?.seq === 'number')
    ? [...events].sort((left, right) => left.seq - right.seq)
    : events
  let start = -1
  for (let index = 0; index < ordered.length; index += 1) {
    const event = ordered[index]
    if (event?.type === 'turn/start' && event.data?.turn === turn) start = index
  }
  if (start < 0) return ordered.filter(event => event?.data?.turn === turn)

  let end = ordered.length
  for (let index = start + 1; index < ordered.length; index += 1) {
    const event = ordered[index]
    if (event?.type === 'turn/start' || (event?.type === 'turn/end' && event.data?.turn === turn)) {
      end = index
      break
    }
  }
  return ordered.slice(start, end)
}

/**
 * Reduce one turn's events to the facts both rules need: ordered tool outcomes
 * with the tool name correlated from its `tool/call`, the last successful
 * mutation, and whether a successful check followed it.
 */
export function analyzeTurn(events, turn, mutationTools, checkTools) {
  const mutations = new Set(mutationTools)
  const checks = new Set(checkTools)
  const names = new Map()
  const targets = new Map()
  const callArguments = new Map()
  const outcomes = []

  // Two event families reach this loop and they are NOT interchangeable:
  //
  //   tool/call + tool/result        — a direct tool call (standard-style preset)
  //   tool/ptc-dispatch[-start]      — one dispatch INSIDE a run_code program
  //
  // A PTC preset only ever produces the second family, so reading just the
  // first would make every rule here a silent no-op.
  for (const event of eventsForTurn(events, turn)) {
    const data = event.data

    if (event.type === 'tool/call') {
      if (typeof data.name === 'string' && typeof data.callId === 'string') {
        names.set(data.callId, data.name)
        targets.set(data.callId, targetsOf(data.arguments))
        callArguments.set(data.callId, argumentsOf(data.arguments))
      }
      continue
    }

    if (event.type === 'tool/ptc-dispatch-start') {
      // The subCallId is `<parent callId>:ptc:<n>`, so a nested program's inner
      // dispatches get a longer prefix and can never collide with the outer
      // ones. Keying by it is therefore safe at any depth.
      //
      // The start event must keep the arguments too: a settle event does not
      // always repeat them, and the rule below needs `run_in_background`. Losing
      // it here let a background job read as a finished check.
      if (typeof data.subCallId !== 'string') continue
      names.set(data.subCallId, data.name)
      targets.set(data.subCallId, targetsOf(data.arguments))
      callArguments.set(data.subCallId, argumentsOf(data.arguments))
      continue
    }

    if (event.type === 'tool/ptc-dispatch') {
      if (typeof data.subCallId !== 'string') continue
      const name = typeof data.name === 'string' ? data.name : names.get(data.subCallId) ?? 'unknown'
      const isError = data.isError === true
      // A settle event may carry no arguments at all. The start event's copy is
      // the only place `run_in_background` is guaranteed to survive, so an empty
      // settle payload falls back to it instead of silently reading as success.
      const settledArguments = argumentsOf(data.arguments)
      const args = Object.keys(settledArguments).length > 0
        ? settledArguments
        : argumentsOf(callArguments.get(data.subCallId))
      outcomes.push({
        name,
        isError,
        failed: isError || (checks.has(name) && shellCheckFailed(args, data.content, isError)),
        args,
        content: data.content,
        // `tool/ptc-dispatch` carries its own normalized arguments (the executor
        // appends them on settle), so read them here and only fall back to the
        // start event's copy. Depending on the start event alone would break
        // whenever it and the settle event land under different keys.
        targets: targetsOf(data.arguments).length > 0
          ? targetsOf(data.arguments)
          : targets.get(data.subCallId) ?? [],
        // depth 1 = dispatched by the run_code the model wrote directly.
        // depth 2 = dispatched by a program that was itself dispatched.
        depth: data.parentCallId !== undefined && data.parentCallId === data.rootCallId ? 1 : 2,
        seq: typeof event.seq === 'number' ? event.seq : 0,
      })
      continue
    }

    if (event.type !== 'tool/result') continue
    const message = data.message
    const callId = message?.toolCallId
    const name = names.get(callId) ?? 'unknown'
    const isError = message?.isError === true
    const args = callArguments.get(callId) ?? {}
    outcomes.push({
      name,
      isError,
      failed: isError || (checks.has(name) && shellCheckFailed(args, message?.content, isError)),
      args,
      content: message?.content,
      targets: targets.get(callId) ?? [],
      depth: 1,
      seq: typeof event.seq === 'number' ? event.seq : 0,
    })
  }

  // Dispatch events are appended asynchronously (the executor drains its log
  // work with allSettled), so array order is not execution order. Sort by the
  // session sequence before anything reads a "last" position.
  outcomes.sort((left, right) => left.seq - right.seq)

  // Only depth-1 outcomes build the timeline. A nested program's own failures
  // already surface as its parent dispatch's isError, so counting both would
  // double-count one attempt -- and a nested success must not be read as proof
  // for an outer edit either.
  const rooted = outcomes.filter(outcome => outcome.depth === 1)

  let lastMutation = -1
  let lastCheck = -1
  for (let index = 0; index < rooted.length; index += 1) {
    const outcome = rooted[index]
    if (outcome.failed) continue
    if (mutations.has(outcome.name)) lastMutation = index
    else if (checks.has(outcome.name)) lastCheck = index
  }

  let failStreak = 0
  const failedTail = []
  for (let index = rooted.length - 1; index >= 0; index -= 1) {
    if (!rooted[index].failed) break
    failStreak += 1
    failedTail.push(rooted[index])
  }

  // Only the edits made AFTER the last successful check are unproven. Edits
  // already covered by an earlier check are proven, so naming them in the nudge
  // would point the model at files that need nothing.
  const mutatedFiles = []
  for (let index = lastCheck + 1; index <= lastMutation; index += 1) {
    const outcome = rooted[index]
    if (!outcome.failed && mutations.has(outcome.name)) mutatedFiles.push(...outcome.targets)
  }

  return {
    /** A mutation happened and no successful check came after it. */
    evidenceMissing: lastMutation >= 0 && lastCheck < lastMutation,
    /** Consecutive failing ROOT outcomes at the end of the turn. */
    failStreak,
    /**
     * Whether those failures look like one attempt repeated. The nudge may only
     * claim "the same fix" when the tool, the command and the target match; two
     * unrelated failures are a streak, not a retry.
     */
    repeatedIdea: repeatedAttempt(failedTail),
    /** Every path the turn edited (deduplicated), for exemption and nudges. */
    mutatedFiles: [...new Set(mutatedFiles)],
  }
}

/** The nudge for a turn that edited files and then tried to close. */
function evidenceText(mutatedFiles, attempt = 1) {
  const where = mutatedFiles.length === 0
    ? 'this turn edited files'
    : `this turn edited ${mutatedFiles.map(file => `\`${file}\``).join(', ')}`
  if (attempt > 1) {
    return [
      `st-stack checkpoint — still no successful check after ${where}.`,
      'You are closing the turn without evidence a second time. Run one command now, even a trivial one that reads the file back or executes the program.',
      'If the command genuinely cannot run here, reply with one line naming what blocked it and what you could not verify. Then stop.',
    ].join(' ')
  }
  return [
    `st-stack checkpoint — ${where} but ran no successful check afterwards.`,
    'Run the smallest command that proves the change (the test, the build, or the program itself), then report its result in the same message as the claim.',
    'If no check is possible here, say so in one line and name exactly what you could not verify.',
  ].join(' ')
}

/** The nudge for a turn that closed after repeating a failing idea. */
function unstickText(failStreak, repeatedIdea) {
  const body = repeatedIdea
    ? 'Do not try a third variant of the same fix. Name the premise those attempts share, test that premise directly (st-unstick), then change the approach and say what changed.'
    : 'These failures may have different causes, so do not assume one fix covers them. Say what each failure actually shows, test the premise you think they share, then change the approach and say what changed.'
  return [
    `st-stack checkpoint — the last ${failStreak} tool calls failed in a row.`,
    body,
  ].join(' ')
}

export function apply(ctx, config) {
  const evidence = booleanOption(config, 'evidence')
  const unstick = booleanOption(config, 'unstick')
  const includeSubagents = booleanOption(config, 'includeSubagents')
  const failStreak = positiveInteger(config, 'failStreak')
  const maxSteersPerTurn = positiveInteger(config, 'maxSteersPerTurn')
  const mutationTools = stringList(config, 'mutationTools')
  const checkTools = stringList(config, 'checkTools')
  const documentationSuffixes = stringList(config, 'documentationSuffixes')

  if (mutationTools.length === 0) throw new TypeError(`${name}: mutationTools must not be empty`)

  /**
   * Per `sessionId:turn` nudge budget. `seen` is how much of the turn had
   * happened at the last nudge, so a re-entered hook with no new activity
   * cannot nudge again for the same state. Returns the 1-based nudge number
   * this call spends, or 0 when the budget is gone.
   */
  const claimed = new Map()
  const CLAIM_LIMIT = 200

  const claim = (key, seen) => {
    const entry = claimed.get(key)
    if (entry !== undefined && (entry.count >= maxSteersPerTurn || seen <= entry.seen)) return 0
    const count = (entry?.count ?? 0) + 1
    claimed.set(key, { count, seen })
    if (claimed.size > CLAIM_LIMIT) {
      const oldest = claimed.keys().next().value
      claimed.delete(oldest)
    }
    return count
  }

  let warned = false
  const warnOnce = message => {
    if (warned) return
    warned = true
    try {
      ctx.logger.warn(message)
    } catch {
      // Logger unavailable — the guard exists only to avoid log spam.
    }
  }

  ctx.on('agent/turn-stopping', ({ agent, turn }) => {
    try {
      if (typeof agent?.steer !== 'function') return
      const session = agent.session
      if (session === undefined) return
      if (!includeSubagents && (session.header?.delegationDepth ?? 0) > 0) return

      const events = snapshotSessionEvents(session)
      const turnEvents = eventsForTurn(events, turn)
      const key = `${session.id}:${turn}`

      const { evidenceMissing, failStreak: streak, mutatedFiles, repeatedIdea } =
        analyzeTurn(turnEvents, turn, mutationTools, checkTools)

      let text
      if (unstick && streak >= failStreak) text = unstickText(streak, repeatedIdea)
      else if (evidence && evidenceMissing && !onlyDocumentation(mutatedFiles, documentationSuffixes)) {
        text = evidenceText(mutatedFiles.slice(0, 3))
      }
      if (text === undefined) return

      // Claim only after the decision: a turn that violates nothing keeps its
      // whole budget, and a repeated hook call with no new turn activity is a
      // no-op instead of a second nudge for the same state.
      const attempt = claim(key, turnEvents.length)
      if (attempt === 0) return

      // The second nudge for the same rule is phrased harder: the first one
      // already asked politely and the model closed anyway.
      if (attempt > 1 && evidence && evidenceMissing) {
        text = evidenceText(mutatedFiles.slice(0, 3), attempt)
      }

      agent.steer({
        id: `${SOURCE_KIND}-${session.id}-${turn}`,
        role: 'user',
        content: [{ type: 'text', text }],
        source: { kind: SOURCE_KIND },
      })
    } catch (error) {
      warnOnce(`${name}: turn check failed, leaving the turn to close: ${String((error && error.message) || error)}`)
    }
  })
}
