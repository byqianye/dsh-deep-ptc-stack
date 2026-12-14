// A tool present only after the installed PTC declaration changes in the parity scenario.
import { defineTool } from '@deepseek-ai/dsh-tools';

export const name = 'runtime-update-plugin';
export const inject = ['tools'];

export function apply(ctx) {
  ctx.tools.register(defineTool({
    name: 'runtime_update_probe',
    description: 'Confirms an installed PTC preset update reached this composition.',
    parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: () => 'updated',
  }));
}
