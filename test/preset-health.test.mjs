import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyDiagnosis } from '../lib/preset/preset-health.mjs';
import { deriveDeepPtc, presetDescription, PRESET_META } from '../lib/preset/model.mjs';
import snapshot from '../lib/preset/preset.json' with { type: 'json' };

test('only failed rows count against the preset; waiting rows are kept', () => {
  assert.deepEqual(classifyDiagnosis(undefined), { failed: [], pending: [] });
  const waiting = 'reachability (dsh-deep-ptc-stack/guard): waiting for tools, systemPrompt';
  assert.deepEqual(classifyDiagnosis(waiting), { failed: [], pending: [waiting] });
  const failed = 'tool-jobs (dsh-deep-ptc-stack/jobs-tool): Cannot find module x';
  const never = 'execution (cordis:group): never started';
  assert.deepEqual(classifyDiagnosis(`${failed}\n${waiting}\r\n${never}\n`), { failed: [failed, never], pending: [waiting] });
});

// 融合包用自己的显示名（深度PTC模式 (Stack)），后缀 (Stack) 是与 deep-ptc / dsh-stack 共存的标记。
const NAME = '深度PTC模式 (Stack)';
test('the published name and description are language-neutral status text', () => {
  assert.equal(PRESET_META.name, NAME);
  assert.equal(presetDescription({ kind: 'environment', environment: 'powershell' }), `${NAME} · PowerShell`);
  assert.equal(presetDescription({ kind: 'environment', environment: 'wsl', distribution: 'Ubuntu' }), `${NAME} · WSL (Ubuntu)`);
  assert.equal(presetDescription({ kind: 'environment', environment: 'zsh', distribution: 'Ubuntu' }), `${NAME} · Zsh`);
  assert.equal(presetDescription({ kind: 'official' }), `${NAME} · 官方 Shell Official shell`);
  assert.equal(presetDescription({ kind: 'safe' }), `${NAME} · 安全模式 Safe mode`);
  assert.equal(presetDescription({ kind: 'safe', reason: ' a\n b ' }), `${NAME} · 安全模式 Safe mode: a b`);
  assert.ok(presetDescription({ kind: 'safe', reason: 'x'.repeat(900) }).length < 500);
});

test('safe mode publishes its reason', () => {
  const { preset } = deriveDeepPtc(snapshot, { environment: 'powershell', safeMode: true, safeModeReason: 'tool-jobs (m): boom' }, 'win32');
  assert.equal(preset.description, `${NAME} · 安全模式 Safe mode: tool-jobs (m): boom`);
});
