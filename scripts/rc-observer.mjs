// Mounted by check-rc-web as a separate Cordis row in the isolated profile.
import { renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { agentEvents } from '@deepseek-ai/dsh-agent';
import { createUserMessage, LlmAdapter } from '@deepseek-ai/dsh-llm';
import { ToolStep, ToolExecutionPipeline, executeToolBatch } from '@deepseek-ai/dsh-tools/pipeline';
import { hostCapabilities } from './node_modules/dsh-deep-ptc-stack/lib/core/rc-host.mjs';
import { act, ledgerRuntime, waitingCards } from './node_modules/dsh-deep-ptc-stack/lib/interaction/ledger.mjs';
import { taskRuntime } from './node_modules/dsh-deep-ptc-stack/lib/tasks/task-tool.mjs';
import { currentVersion, records } from './node_modules/dsh-deep-ptc-stack/lib/tasks/task-state.mjs';
import { groupRuntime } from './node_modules/dsh-deep-ptc-stack/lib/group/group-context.mjs';
import { sleepRuntime } from './node_modules/dsh-deep-ptc-stack/lib/sleep/sleep-context.mjs';
import { SLEEP_EVENT, records as sleepRecords } from './node_modules/dsh-deep-ptc-stack/lib/sleep/sleep-state.mjs';
import { sessionRecords } from './node_modules/dsh-deep-ptc-stack/lib/core/layer.mjs';
import { cardsPath } from './node_modules/dsh-deep-ptc-stack/lib/project/project-state.mjs';
import { createProjectStore } from './node_modules/dsh-deep-ptc-stack/lib/project/project-store.mjs';
import assert from 'node:assert/strict';

export const name = 'test-observer';
export const inject = ['agentPresets', 'agents', 'tools', 'systemPrompt', 'llm'];

const bundledSkills = join(dirname(import.meta.filename), 'node_modules', 'dsh-deep-ptc-stack', 'pstack-skills');
const skills = {
  personal: 'MATRIX_PERSONAL_POTETO_MODE',
  package: '# Poteto mode',
};
function sourceOf(result) {
  if (result.isError) {
    return { source: /hidden by/.test(result.error?.message) ? 'hidden' :
      /unknown or no longer available/.test(result.error?.message) ? 'unavailable' : 'error', error: result.error?.message };
  }
  const { content, provider, resourceBase } = result.value;
  const resource = resourceBase?.kind === 'directory' ? relative(bundledSkills, resourceBase.path) : '';
  if (resource === 'poteto-mode' && typeof provider === 'string' && provider && content.includes(skills.package)) {
    return { source: 'package', provider };
  }
  if (resource.startsWith('..' + sep) && typeof provider === 'string' && provider && content.includes(skills.personal)) {
    return { source: 'personal', provider };
  }
  return { source: 'unexpected', provider, resource };
}

const model = 'matrix-replay';
const replaySummary = 'MATRIX_COMPACTION_SUMMARY';
function userMessage(text) {
  return createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text }] });
}

function observeReplay(ctx, { stage, sessionId }) {
  const requests = [];
  class RecordingAdapter extends LlmAdapter {
    async resolveModel(provider, id) { return { provider, id, name: id, context: { contextWindow: 131072 } }; }
    async *stream(options) {
      const purpose = options.purpose;
      requests.push({ purpose, messages: options.messages.map(({ role, content }) => ({ role, content })) });
      const text = purpose === 'compaction' ? '<summary>' + replaySummary + '</summary>' : 'MATRIX_TURN_COMPLETE';
      yield { type: 'block-start', index: 0, blockType: 'text' };
      yield { type: 'block-end', index: 0, block: { type: 'text', text } };
      yield { type: 'finish', reason: { kind: 'stop' } };
    }
  }
  ctx.effect(() => ctx.llm.registerAdapter([model], new RecordingAdapter()));
  ctx.on('agent/created', ({ agent }) => {
    const { session } = agent;
    const presets = ctx.get('agentPresets');
    if (presets.presetForSession(session) !== 'deep-ptc-stack' || (sessionId && sessionId !== session.id)) return;
    saveFactsLater(session.id, async () => {
      const engine = typeof presets.serviceFor === 'function' ? presets.serviceFor(agent, 'compaction') : agent.ctx.get('compaction');
      const snapshot = () => ({
        events: session.snapshotEvents(), messages: session.deriveMessages(),
        task: currentVersion(taskRuntime.api.read(session)),
      });
      const before = snapshot();
      async function turn(text) {
        const prior = requests.length;
        agent.followup(userMessage(text));
        await agent.whenIdle();
        if (!requests.slice(prior).some(request => request.purpose !== 'compaction')) {
          const errors = session.snapshotEvents().slice(-12).filter(event => event.type.includes('error'));
          throw Error('Recording adapter did not receive the turn: ' + JSON.stringify(errors));
        }
      }
      if (stage === 'old') {
        await turn('MATRIX_LEGACY_FIRST');
        await taskRuntime.api.append(session, records.confirm([{ id: 'G1', section: 'goal', text: 'Keep the saved matrix task' }], 'new'));
        await turn('MATRIX_LEGACY_SECOND');
      } else {
        await turn('MATRIX_CONTINUE_' + stage.toUpperCase());
      }
      let compacted = false;
      if (stage !== 'rollback') {
        compacted = !!await engine.compactNow(agent, AbortSignal.timeout(15000));
        await turn('MATRIX_AFTER_' + stage.toUpperCase());
      }
      return { engine: engine.constructor.name, compacted, before, after: snapshot(),
        chatRequests: requests.filter(request => request.purpose !== 'compaction'),
        compactionRequests: requests.filter(request => request.purpose === 'compaction').length };
    });
  }, { global: true });
}

function saveFactsLater(id, getFacts) {
  const path = join(process.env.DSH_HOME, id + '-facts.json');
  setTimeout(async () => {
    let facts;
    try { facts = await getFacts(); }
    catch (error) { facts = { error: error.stack }; }
    writeFileSync(path + '.tmp', JSON.stringify(facts));
    renameSync(path + '.tmp', path);
  }, 400);
}

export function apply(ctx) {
  if (process.env.PTC_MATRIX_REPLAY) return observeReplay(ctx, JSON.parse(process.env.PTC_MATRIX_REPLAY));
  ctx.on('agent/created', ({ agent }) => {
    const presets = ctx.get('agentPresets');
    const preset = presets.presetForSession(agent.session);
    if (!['ptc', 'deep-ptc-stack'].includes(preset)) return;
    saveFactsLater(agent.session.id, async () => {
      const facts = { preset };
      try {
        const tools = agent.ctx.tools;
        const signal = AbortSignal.timeout(12000);
        if (preset === 'deep-ptc-stack') tools.register({
          name: 'probe_rc_extension', description: 'Offline diagnostic',
          deepPtc: { provider: 'probe-plugin' }, parameters: { type: 'object', properties: {} },
          output: { schema: {}, render: () => [] }, execute: () => ({ ok: true }),
        });
        const toolStep = ToolStep.capture(tools, agent);
        const input = { agent, session: agent.session, scope: agent, signal, toolStep };
        const prompt = await agent.ctx.systemPrompt.assemble(input);
        const sdk = prompt.sections.find(s => s.name === 'tools:sdk')?.text ?? '';
        const defaultModeCount = assembly => assembly.sections
          .map(section => section.text ?? '').join('\n').split('## Default working mode').length - 1;
        facts.direct = toolStep.declarations.map(t => t.name);
        facts.modePrompts = [defaultModeCount(prompt), defaultModeCount(await agent.ctx.systemPrompt.assemble(input))];
        facts.groupVisible = sdk.includes('deep_group');
        facts.updates = prompt.systemUpdates(false).length;
        if (preset === 'ptc' && sdk.includes('session_search')) {
          const content = [{ type: 'text', text: 'projectmarkeralpha was recorded in this temporary session.' }];
          agent.session.append('user/message', createUserMessage({ source: { kind: 'user' }, content }), { surfaceOp: 'append' });
        }
        const engine = typeof presets.serviceFor === 'function' ? presets.serviceFor(agent, 'compaction') : agent.ctx.get('compaction');
        facts.compaction = engine?.constructor.name;
        facts.rootCompaction = ctx.get('compaction')?.constructor.name;
        const ptc = tools.selectBaseRoot(agent);
        facts.bindings = ptc.bindings(agent, toolStep).map(d => d.name);
        const dispatch = async (name, args, suffix = '') => {
          const batch = await executeToolBatch({ agent, signal, toolStep, maxParallelToolCalls: 1,
            calls: [{ type: 'tool-call', name, id: 'probe-' + name + suffix, arguments: JSON.stringify(args) }] },
          new ToolExecutionPipeline(agent.ctx, { get: (name, scope, step) => ptc.binding(name, scope, step) }));
          return batch.results[0].result;
        };
        const execute = async (name, args) => {
          const result = await dispatch(name, args);
          if (result.isError) throw Error(name + ': ' + result.error?.message);
          return result.value;
        };
        facts.archiveInSdk = sdk.includes('live_compact_context');
        const seq = agent.session.seq;
        facts.archive = {};
        for (const [action, options] of Object.entries({
          read: { target: 'ingress:matrix' }, find: { queries: ['matrix'] },
          fold: { changes: [{ start_id: 'matrix', text: 'probe' }] },
          replace: { changes: [{ start_id: 'matrix', text: 'probe' }] },
        })) {
          const result = await dispatch('live_compact_context', { action, ...options }, '-' + action);
          facts.archive[action] = result.isError ? { ok: false, code: result.error?.info?.code, error: result.error?.message } : { ok: true };
          if (facts.archive[action].code === 'UNKNOWN_TOOL') delete facts.archive[action].error;
        }
        facts.archiveMutated = agent.session.seq !== seq;
        facts.skillSources = [];
        for (const suffix of ['-first', '-repeat']) {
          facts.skillSources.push(sourceOf(await dispatch('skill', { name: 'poteto-mode' }, suffix)));
        }
        const message = userMessage('/poteto-mode');
        const gesture = await agentEvents(agent.ctx, agent).waterfall('agent/pre-step', { messages: [message], signal },
          () => Promise.resolve({ kind: 'enter', messages: [message] }));
        const invocation = gesture.messages?.find(row => row.source?.kind === 'skill-invocation');
        const text = invocation?.content.map(block => block.text).join('\n') ?? '';
        facts.userSkill = text.includes(skills.personal) ? 'personal' : text.includes(skills.package) ? 'package' : 'unavailable';
        if (preset === 'deep-ptc-stack') {
          facts.timeline = !!ctx.get('timeline');
          facts.autoResume = !!ctx.get('sessionAutoResume');
          facts.kind = hostCapabilities(ctx).sessionKind(agent.session);
          facts.workspace = hostCapabilities(ctx).workspace(agent.session).kind;
          const project = dirname(agent.session.header.cwd);
          const registry = ctx.get('workspaceRegistry');
          const workspace = await registry.create(registry.environments ? project : agent.session.header.cwd);
          const store = createProjectStore();
          await workspace.attachSession(agent.session.id);
          facts.workspaceId = workspace.id;
          facts.projectFile = cardsPath(ctx, store, agent.session);
          facts.projectDirectory = project;
          facts.sessionDirectory = agent.session.header.cwd;
          const other = join(dirname(project), 'second-project');
          facts.otherProjectDirectory = other;
          store.setSetup(facts.projectFile, 'deferred', agent.session.id);
          const projectCommand = async payload => (await ctx.get('commands').execute(agent, '/deep-ptc-project ' +
            JSON.stringify({ ...payload, path: facts.projectFile }), [], signal)).result;
          const submitted = await projectCommand({ op: 'submit', baseVersion: store.read(facts.projectFile)?.version ?? null, title: 'Project rule',
            items: ['Bound to workspace'] });
          assert.equal(submitted.kind, 'success', submitted.text);
          if (facts.bindings.includes('session_search')) {
            facts.searchResult = await execute('session_search', { query: 'projectmarkeralpha', fields: ['prompt'] });
          }
          const activeProject = await execute('project_cards', { action: 'read' });
          assert.equal(activeProject.workspaceId, workspace.id);
          assert.equal(activeProject.cards[0].items[0].text, 'Bound to workspace');
          facts.workspaceRule = true;
          if (registry.environments?.setResources) {
            const id = workspace.defaultEnvironmentId;
            const original = registry.environments.require(id).resources;
            await registry.environments.setResources(id, [{ kind: 'dir', path: other }, ...original]);
            facts.reorderedFile = cardsPath(ctx, store, agent.session) ?? null;
            facts.afterReorder = store.setup(facts.reorderedFile)?.status;
            await registry.environments.setResources(id, [{ kind: 'dir', path: other }]);
            assert.equal(cardsPath(ctx, store, agent.session), facts.projectFile);
            assert.match(JSON.parse((await projectCommand({ op: 'export' })).text).source, /Bound to workspace/u);
            await registry.environments.setResources(id, original);
          }
          facts.layers = [!!ledgerRuntime.store, !!taskRuntime.api, !!groupRuntime.api];
          facts.missing = ['task', 'ask_user', 'ui_card', 'deep_ptc_tools', 'skill', 'deep_group']
            .filter(name => !facts.bindings.includes(name) || !sdk.includes(name));
          facts.deferred = !sdk.includes('probe_rc_extension') && facts.bindings.includes('probe_rc_extension');
          facts.searchSdk = facts.bindings.filter(name => name.startsWith('session_') && sdk.includes(name));
          await execute('deep_ptc_tools', { action: 'load', names: ['probe_rc_extension'] });
          const updated = await agent.ctx.systemPrompt.assemble({ ...input, toolStep: ToolStep.capture(tools, agent) });
          facts.disclosed = updated.sections.find(s => s.name === 'tools:sdk')?.text.includes('probe_rc_extension');
          const control = async (op, rev) => {
            const line = '/deep-ptc-task-control ' + JSON.stringify({ op, rev, sessionId: agent.session.id, via: 'panel' });
            const result = await ctx.get('commands').execute(agent, line, [], signal);
            return result?.result?.kind;
          };
          const task = () => taskRuntime.api.read(agent.session);
          const paused = await control('pause', task().rev);
          const revision = task().rev;
          const stale = await control('resume', revision - 1);
          const stillHeld = !!task().hold;
          facts.writeDenied = false;
          try { await execute('task', { action: 'complete', verdicts: [{ id: 'G1', pass: true }] }); }
          catch (error) { facts.writeDenied = /paused|hold/i.test(error.message); }
          const resumed = await control('resume', revision);
          facts.control = [paused, stale, stillHeld, resumed, !!task().hold];
          facts.skillSize = (await execute('skill', { name: 'deep-ptc-project-cards' })).content.length;
          facts.groupSkillSize = (await execute('skill', { name: 'deep-group-member' })).content.length;
          facts.matches = (await execute('deep_ptc_tools', { action: 'search', query: 'task' })).total;
          const session = agent.session;
          const sleep = () => sleepRuntime.read(session);
          const toggle = async (arg, expected) => {
            const reply = await ctx.get('commands').execute(agent, '/deep-ptc-sleep ' + arg, [], signal);
            assert.equal(reply.result.kind, expected, reply.result.text);
            if (expected === 'error') assert.match(reply.result.text, /取消任务/u);
          };
          // Use the host ledger without steering a real model on a simulated click.
          const answer = async (kind, decision) => {
            const card = waitingCards(session).find(c => c.kind === kind);
            assert.ok(card, kind);
            const rawInput = JSON.stringify({ action:'answer', id:card.id, rev:card.rev, via:'dock', answers:{decision} });
            const result = await act(ctx, { agent:{ session }, rawInput }, ledgerRuntime.store);
            assert.equal(result.kind, 'success', result.text);
          };
          const items = [{id:'G1',section:'goal',text:'Test sleep'}, {id:'A1',section:'acceptance',text:'Check the lock'}];
          for (const end of ['dropped', 'done']) {
            await toggle('on', 'success');
            await taskRuntime.api.append(session, records.confirm(items, 'new'));
            await execute('task', { action:'sleep', summaryRows:[{label:'Goal', value:'Test sleep'}] });
            await toggle('{"action":"off"}', 'error');
            assert.ok(sleep().on && sleep().taskOpen);
            assert.equal(await control('request-drop', task().rev), 'success');
            await toggle('toggle', 'error');
            await answer('task-adjust', end === 'dropped' ? 'apply' : 'reject');
            if (end === 'done') {
              await toggle('off', 'error');
              // Recreate an old session with a sleep card and an off record written by 2.9.9.
              const append = await sessionRecords();
              await append(session, SLEEP_EVENT, sleepRecords.toggle(false, Date.now()));
              assert.ok(!sleep().on && sleep().taskOpen);
              await toggle('on', 'success');
              await toggle('off', 'error');
              await answer('sleep-confirm', 'start');
              assert.equal(sleep().phase, 'running');
              await toggle('off', 'error');
              assert.equal(await control('pause', task().rev), 'success');
              await toggle('{"on":false}', 'error');
              await taskRuntime.api.append(session, records.release({rev:task().rev,via:'panel'}));
              await execute('task', {action:'complete', verdicts:items.map(({id}) => ({id,pass:true,evidence:'Off was rejected'}))});
            }
            assert.equal(task().closed?.status, end);
            assert.equal(waitingCards(session).length, 0);
            await toggle('off', 'success');
            assert.equal(sleep().on, false);
          }
          facts.sleepLock = true;
        }
      } catch (error) { facts.error = error.stack; }
      return facts;
    });
  }, { global: true });
}
