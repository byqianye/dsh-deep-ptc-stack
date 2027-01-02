import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdvisor } from '../lib/tasks/task-advisor.mjs';

test('task advisor fails closed when host provider is unavailable', async () => {
  let requestedPackage;
  let providerCalls = 0;
  const ctx = {
    get: () => ({ prepareCall: async () => { providerCalls++; } }),
    on: () => () => {},
    effect: fn => fn(),
  };
  const advisor = createAdvisor(ctx, async name => {
    requestedPackage = name;
    throw new Error('Host does not provide this module');
  });
  const agent = { session: { id: 'parent' }, model: { current: () => ({ route: { provider: 'host', model: 'model' } }) } };
  const response = await advisor.request(agent, { requestId: 'a'.repeat(64), editId: 1, rev: 1 }, {
    enabled: () => true,
    read: () => ({ editing: { seq: 1 }, demoted: false, rev: 1 }),
  });
  assert.deepEqual(response, {
    kind: 'error',
    text: 'Discussion unavailable. Edit or answer directly. / 讨论暂不可用，可直接编辑或作答。',
  });
  assert.equal(requestedPackage, '@deepseek-ai/dsh-auxiliary-model');
  assert.equal(providerCalls, 0);
  assert.equal(advisor.take(agent.session.id, 'a'.repeat(64)), undefined);
});
