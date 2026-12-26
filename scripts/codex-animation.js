import { readFile } from 'node:fs/promises';
import { planAnimations } from '../src/animation.js';
import { readWorkflowInput, runAnimationWorkflow, runGenOfficeWorkflow } from '../src/codex-workflow.js';

const [command, input, ...args] = process.argv.slice(2);
const usage = '用法: node scripts/codex-animation.js create <GenOffice页面规格> [--outline <大纲.json>] | plan <已保存的.pptx> | build <已保存的.pptx> [--plan <方案.json>]';
try {
  if (!input || !['create', 'plan', 'build'].includes(command)) throw new Error(usage);
  if (command === 'plan') {
    if (args.length) throw new Error(usage);
    console.log(JSON.stringify(await planAnimations(await readWorkflowInput(input)), null, 2));
  } else if (command === 'build') {
    if (args.length && (args.length !== 2 || args[0] !== '--plan' || !args[1])) throw new Error(usage);
    const plan = args.length ? JSON.parse(await readFile(args[1], 'utf8')) : undefined;
    console.log(JSON.stringify(await runAnimationWorkflow({ input, plan }), null, 2));
  } else {
    if (args.length && (args.length !== 2 || args[0] !== '--outline' || !args[1])) throw new Error(usage);
    console.log(JSON.stringify(await runGenOfficeWorkflow({ spec: input, outline: args[1] }), null, 2));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
