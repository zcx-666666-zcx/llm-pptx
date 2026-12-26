import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { generatePptx } from '../src/presentation.js';
import { planAnimations, applyAnimationPlan } from '../src/animation.js';

const deck = { title: '示例', slides: [{ title: '首页', bullets: ['内容'] }, { title: '正文', bullets: ['第一项', '第二项'] }] };

test('workflow produces unique validated output without changing the input', async t => {
  const { runAnimationWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-pptx-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'input.pptx'), bytes = await generatePptx(deck);
  await writeFile(input, bytes);
  const a = await runAnimationWorkflow({ input, outputRoot: dir });
  const b = await runAnimationWorkflow({ input, outputRoot: dir });
  assert.notEqual(a.directory, b.directory);
  assert.deepEqual(await readFile(input), bytes);
  assert.deepEqual(await readFile(a.staticPath), bytes);
  assert.equal(a.report.structuralValidation.passed, true);
  assert.equal(a.report.totalSlides, 2);
  assert.ok(a.report.animatedObjects > 0);
  assert.equal(a.report.powerPointPlaybackValidated, false);
  assert.equal(JSON.parse(await readFile(a.reportPath, 'utf8')).wpsPlaybackValidated, false);
});

test('workflow rejects stale plans and preserves existing animation by default', async t => {
  const { runAnimationWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-pptx-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'input.pptx'), original = await generatePptx(deck);
  const stalePlan = await planAnimations(original);
  const animated = await applyAnimationPlan(original, stalePlan);
  await writeFile(input, animated.buffer);
  await assert.rejects(runAnimationWorkflow({ input, outputRoot: dir, plan: stalePlan }), /不一致/);
  const result = await runAnimationWorkflow({ input, outputRoot: dir });
  assert.equal(result.report.animatedSlides, 0);
  assert.equal(result.report.skippedSlides, 2);
});

test('workflow rejects unsupported file types and missing files', async () => {
  const { runAnimationWorkflow } = await import('../src/codex-workflow.js');
  await assert.rejects(runAnimationWorkflow({ input: '/tmp/test.txt' }), /pptx/i);
  await assert.rejects(runAnimationWorkflow({ input: '/tmp/missing-codex-workflow.pptx' }), /ENOENT/);
});

test('a supplied plan controls animation triggers and is recorded', async t => {
  const { runAnimationWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-pptx-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'input.pptx'), bytes = await generatePptx(deck);
  await writeFile(input, bytes);
  const plan = await planAnimations(bytes);
  plan.slides[0].steps[0].trigger = 'click';
  const result = await runAnimationWorkflow({ input, outputRoot: dir, plan });
  assert.equal(result.report.planOrigin, 'provided');
  assert.equal(result.report.details[0].clickSteps, 1);
  assert.equal(JSON.parse(await readFile(result.planPath, 'utf8')).slides[0].steps[0].trigger, 'click');
});

test('GenOffice generation feeds a preserved static deck into animation', async t => {
  const { runGenOfficeWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-genoffice-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const spec = path.join(dir, 'pages');
  const source = await generatePptx(deck);
  const result = await runGenOfficeWorkflow({ spec, outputRoot: dir, cliPath: '/fake/genoffice', run: async (exe, args) => {
    assert.equal(exe, '/fake/genoffice');
    assert.deepEqual(args.slice(0, 5), ['create', '--type', 'pptx', '--spec', spec]);
    await writeFile(args[args.indexOf('--out') + 1], source);
    return { stdout: JSON.stringify({ status: 'ok', detail: {} }) };
  } });
  assert.deepEqual(await readFile(result.staticPath), source);
  assert.equal(result.report.structuralValidation.passed, true);
  assert.equal(result.report.totalSlides, 2);
});

test('GenOffice generation failure never creates an animated result', async t => {
  const { runGenOfficeWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-genoffice-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(runGenOfficeWorkflow({ spec: '/tmp/pages', outputRoot: dir, run: async () => ({ stdout: JSON.stringify({ status: 'error', message: '页面不合格' }) }) }), /页面不合格/);
});

test('successful GenOffice run records deliverables and removes only its staging file', async t => {
  const { runGenOfficeWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-lifecycle-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = await generatePptx(deck);
  const result = await runGenOfficeWorkflow({ spec: '/tmp/pages', outputRoot: dir, isOpen: async () => false, run: async (_exe, args) => {
    await writeFile(args[args.indexOf('--out') + 1], source);
    return { stdout: '{"status":"ok"}' };
  } });
  const manifest = JSON.parse(await readFile(result.manifestPath, 'utf8'));
  assert.equal(manifest.status, 'success');
  assert.equal(manifest.cleanup.removedBytes, source.length);
  assert.equal(manifest.outputs.length, 4);
  assert.ok(manifest.metrics.elapsedMs >= 0);
  assert.ok(manifest.metrics.nodeProcessPeakRssKb > 0);
  await assert.rejects(stat(result.sourceDirectory), { code: 'ENOENT' });
  assert.deepEqual(await readFile(result.staticPath), source);
});

test('failed GenOffice run preserves its own staging and a failure manifest', async t => {
  const { runGenOfficeWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-failure-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(runGenOfficeWorkflow({ spec: '/tmp/pages', outputRoot: dir, run: async (_exe, args) => {
    await writeFile(args[args.indexOf('--out') + 1], 'partial');
    throw new Error('creation failed');
  } }), /creation failed/);
  const [run] = await readdir(dir);
  const manifest = JSON.parse(await readFile(path.join(dir, run, 'run-manifest.json'), 'utf8'));
  assert.equal(manifest.status, 'failed');
  assert.equal(await readFile(path.join(dir, run, 'staging', 'static.pptx'), 'utf8'), 'partial');
});

test('open or uninspectable staging is retained', async t => {
  const { runGenOfficeWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-open-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = await generatePptx(deck);
  const result = await runGenOfficeWorkflow({ spec: '/tmp/pages', outputRoot: dir, isOpen: async () => true, run: async (_exe, args) => {
    await writeFile(args[args.indexOf('--out') + 1], source);
    return { stdout: '{"status":"ok"}' };
  } });
  assert.deepEqual(await readFile(path.join(result.sourceDirectory, 'static.pptx')), source);
  assert.equal(result.cleanup.removedBytes, 0);
  assert.equal(result.cleanup.retained.length, 1);
});

test('direct animation builds record resource metrics in their own manifest', async t => {
  const { runAnimationWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-direct-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'input.pptx');
  await writeFile(input, await generatePptx(deck));
  const result = await runAnimationWorkflow({ input, outputRoot: dir });
  const manifest = JSON.parse(await readFile(result.manifestPath, 'utf8'));
  assert.equal(manifest.status, 'success');
  assert.equal(manifest.outputs.length, 4);
  assert.ok(manifest.metrics.nodeProcessPeakRssKb > 0);
  assert.ok(manifest.outputBytes > 0);
});

test('GenOffice builds in the same process run serially', async t => {
  const { runGenOfficeWorkflow } = await import('../src/codex-workflow.js');
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-serial-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = await generatePptx(deck);
  let active = 0, maxActive = 0;
  const run = async (_exe, args) => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, 30));
    await writeFile(args[args.indexOf('--out') + 1], source);
    active--;
    return { stdout: '{"status":"ok"}' };
  };
  await Promise.all([1, 2].map(() => runGenOfficeWorkflow({ spec: '/tmp/pages', outputRoot: dir, run, isOpen: async () => false })));
  assert.equal(maxActive, 1);
});

test('GenOffice build uses a source-specific narrative recipe before compiling',async t=>{
 const {runGenOfficeWorkflow}=await import('../src/codex-workflow.js');
 const dir=await mkdtemp(path.join(tmpdir(),'codex-recipe-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const source=await generatePptx(deck);let called=false;
 const result=await runGenOfficeWorkflow({spec:'/tmp/pages',outputRoot:dir,isOpen:async()=>false,
  planForSource:async bytes=>{called=true;assert.deepEqual(bytes,source);const plan=await planAnimations(bytes);plan.slides.forEach(p=>p.steps=[]);return plan;},
  run:async(_exe,args)=>{await writeFile(args[args.indexOf('--out')+1],source);return{stdout:'{"status":"ok"}'};}});
 assert.equal(called,true);assert.equal(result.report.animatedSlides,0);
});
