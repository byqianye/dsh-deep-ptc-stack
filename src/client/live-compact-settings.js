// Live Compact settings: the engine ships inside this package (live-compact/, root row id
// "compaction-spine"). The host serves its config under that namespace, so this section edits it
// through the same configForms API the Deep PTC settings use. Every field is optional: blank keeps
// the runtime cascade (explicit setting > SPINE_* environment > Live Compact 1.2.0 defaults).

export function createLiveCompactSettings({ React, h }) {
  const NS = 'compaction-spine';
  const FIELDS = [
    { key: 'localCut', bool: true }, { key: 'ingressOffload', bool: true }, { key: 'stageFold', bool: true },
    { key: 'foldConservatism' }, { key: 'ingressMinTokens' }, { key: 'minTokens' }, { key: 'pointerTokens' },
    { key: 'keepRounds' }, { key: 'chunkMin' }, { key: 'chunkMax' }, { key: 'keepRoundTokens' },
    { key: 'bigGate' }, { key: 'cooldownMs' }, { key: 'thresholdRatio' }, { key: 'headroomTokens' },
    { key: 'retainTokens' }, { key: 'compactionRetries' },
  ];
  const BASIC = new Set(['localCut', 'ingressOffload', 'stageFold', 'foldConservatism', 'minTokens', 'pointerTokens', 'keepRounds']);
  const LABELS = {
    localCut: ['启用本地确定性小切', 'Local deterministic cut', 'true / false，默认 true；设 false 即原生 Penro Loop 模式', 'true / false, default true; false = Pure Penro Loop mode'],
    ingressOffload: ['大结果入站归档', 'Ingress offload', 'true / false，默认 true', 'true / false, default true'],
    stageFold: ['阶段折叠', 'Stage fold', 'true / false，默认 true', 'true / false, default true'],
    foldConservatism: ['折叠保守程度', 'Fold conservatism', 'auto / light / standard 或正数倍率', 'auto / light / standard, or a positive multiplier'],
    ingressMinTokens: ['工具结果归档附加下限', 'Ingress minimum tokens', '默认 0，由 Penro 动态计算', 'Default 0: computed dynamically'],
    minTokens: ['起切 token 数', 'Cut start tokens', '默认 20000', 'Default 20000'],
    pointerTokens: ['大结果只留指针', 'Pointer-only tokens', '0 = 跟随一刀上限', '0 = follow chunkMax'],
    keepRounds: ['保留原文轮数', 'Rounds kept verbatim', '至少 1 轮，默认 3', 'At least 1, default 3'],
    chunkMin: ['一刀最小 token', 'Minimum cut tokens', '默认 1000', 'Default 1000'],
    chunkMax: ['一刀最大 token', 'Maximum cut tokens', '默认 32000', 'Default 32000'],
    keepRoundTokens: ['收尾停止线', 'Tail stop line', '默认 32000', 'Default 32000'],
    bigGate: ['绝对停切线', 'Absolute stop line', '默认 650000', 'Default 650000'],
    cooldownMs: ['官方压缩后冷却 ms', 'Official compaction cooldown ms', '0 = 只跳过一次', '0 = skip once'],
    thresholdRatio: ['官方大压缩触发比例', 'Official compaction threshold', '默认 0.8', 'Default 0.8'],
    headroomTokens: ['官方大压缩预留', 'Official compaction headroom', '默认 65536', 'Default 65536'],
    retainTokens: ['官方大压缩保留', 'Official compaction retain', '默认 8192', 'Default 8192'],
    compactionRetries: ['官方大压缩重试', 'Official compaction retries', '默认 0', 'Default 0'],
  };
  const zh = {
    lc_title: '实时压缩（Live Compact）',
    lc_loading: '读取配置中…', lc_save: '保存', lc_saving: '保存中…', lc_saved: '已保存', lc_failed: '保存失败，修改已保留',
    lc_invalid: '有一项格式不对：布尔填 true/false，数值填数字；留空表示不覆盖默认值。',
    lc_basic: '常用', lc_advanced: '高级设置',
    lc_hint: '引擎随本包内置（Live Compact 1.2.0），无需另装 dsh-live-compact。留空使用环境变量或默认值。',
  };
  const en = {
    lc_title: 'Live Compact',
    lc_loading: 'Loading…', lc_save: 'Save', lc_saving: 'Saving…', lc_saved: 'Saved', lc_failed: 'Save failed; your edits were kept',
    lc_invalid: 'Invalid value: use true/false for switches and a number for numeric fields; blank keeps the default.',
    lc_basic: 'Common', lc_advanced: 'Advanced',
    lc_hint: 'The engine ships with this package (Live Compact 1.2.0); no separate dsh-live-compact install is needed. Blank uses the environment or default value.',
  };
  for (const [key, [zhLabel, enLabel, zhHint, enHint]] of Object.entries(LABELS)) {
    zh[`lc_${key}`] = zhLabel; en[`lc_${key}`] = enLabel;
    zh[`lc_${key}_hint`] = zhHint; en[`lc_${key}_hint`] = enHint;
  }

  function LiveCompactSettings({ form, t }) {
    const subscribe = React.useCallback(listener => form.subscribe(listener), [form]);
    const read = React.useCallback(() => form.getSnapshot(), [form]);
    const state = React.useSyncExternalStore(subscribe, read, read);
    const [draft, setDraft] = React.useState({});
    const [status, setStatus] = React.useState('');
    const [saving, setSaving] = React.useState(false);
    const revision = state?.revision;
    React.useEffect(() => { setDraft({}); }, [revision]);
    if (!state || state.status !== 'ready') return h('p', null, t('lc_loading'));
    const saved = state.value ?? {};
    const writable = state.writable !== false && !saving;
    const shown = key => {
      if (draft[key] !== undefined) return draft[key];
      const value = saved[key];
      return value === undefined || value === null ? '' : String(value);
    };
    const fieldRow = field => {
      const input = field.bool
        ? h('select', {
          id: `live-compact-${field.key}`, disabled: !writable, value: shown(field.key),
          onChange: event => setDraft(current => ({ ...current, [field.key]: event.target.value })),
        },
          h('option', { value: '' }, '—'),
          h('option', { value: 'true' }, 'true'),
          h('option', { value: 'false' }, 'false'))
        : h('input', {
          id: `live-compact-${field.key}`, disabled: !writable, value: shown(field.key), inputMode: 'decimal',
          onChange: event => setDraft(current => ({ ...current, [field.key]: event.target.value })),
        });
      return h('div', { key: field.key, style: { margin: '6px 0' } },
        h('label', { htmlFor: `live-compact-${field.key}`, style: { display: 'block', fontWeight: 500 } }, t(`lc_${field.key}`)),
        input,
        h('div', { style: { fontSize: '0.85em', opacity: 0.75 } }, t(`lc_${field.key}_hint`)));
    };
    const basicFields = FIELDS.filter(field => BASIC.has(field.key));
    const advancedFields = FIELDS.filter(field => !BASIC.has(field.key));
    const parse = field => {
      const raw = String(draft[field.key] ?? '').trim();
      if (raw === '') return { skip: true };
      if (field.bool) {
        if (raw !== 'true' && raw !== 'false') return { invalid: true };
        return { value: raw === 'true' };
      }
      if (field.key === 'foldConservatism') {
        if (['auto', 'light', 'standard'].includes(raw)) return { value: raw };
        const number = Number(raw);
        return Number.isFinite(number) && number > 0 ? { value: number } : { invalid: true };
      }
      const number = Number(raw);
      return Number.isFinite(number) ? { value: number } : { invalid: true };
    };
    async function save() {
      const ops = [];
      for (const field of FIELDS) {
        if (draft[field.key] === undefined) continue;
        const parsed = parse(field);
        if (parsed.invalid) { setStatus('lc_invalid'); return; }
        if (parsed.skip) continue;
        if (saved[field.key] === parsed.value) continue;
        ops.push({ op: 'set', path: [field.key], value: parsed.value });
      }
      if (ops.length === 0) { setStatus(''); return; }
      setSaving(true); setStatus('');
      try {
        const ok = await form.mutate(ops, state.revision);
        if (!ok) throw new Error('rejected');
        setDraft({});
        setStatus('lc_saved');
      } catch {
        setStatus('lc_failed');
      } finally { setSaving(false); }
    }
    return h('div', { className: 'live-compact-settings' },
      h('h3', null, t('lc_title')),
      h('p', { style: { fontSize: '0.9em', opacity: 0.8 } }, t('lc_hint')),
      basicFields.map(fieldRow),
      h('details', null,
        h('summary', null, t('lc_advanced')),
        advancedFields.map(fieldRow)),
      h('div', { style: { marginTop: '8px' } },
        h('button', { type: 'button', disabled: !writable, onClick: save }, saving ? t('lc_saving') : t('lc_save')),
        status ? h('span', { role: 'status', style: { marginLeft: '8px' } }, t(status)) : null));
  }

  return { LiveCompactSettings, dictionaries: { zh, en }, defaultNamespace: NS };
}