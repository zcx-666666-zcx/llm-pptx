import { createHash } from 'node:crypto';
import { findOffice } from './office-command.js';
import { mkdir, mkdtemp, readFile, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBuildLock, runOwnedProcess } from './run-resources.js';
import { planAnimations, applyAnimationPlan } from './animation.js';

const defaultOutputRoot = fileURLToPath(new URL('../artifacts/', import.meta.url));
const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');
let pending = Promise.resolve();

function serialized(task) {
  const next = pending.then(task, task);
  pending = next.catch(() => {});
  return next;
}

async function isOpenInGenOffice(cliPath, file) {
  try {
    const { stdout } = await runOwnedProcess(cliPath, ['selection', file, '--json'], { timeout: 10000 });
    return JSON.parse(stdout).error !== 'file_not_open_in_gui';
  } catch (error) {
    try { if (JSON.parse(error.stdout).error === 'file_not_open_in_gui') return false; } catch {}
    return true;
  }
}

export async function readWorkflowInput(input) {
  if (typeof input !== 'string' || path.extname(input).toLowerCase() !== '.pptx') throw new Error('请选择 .pptx 文件');
  return readFile(path.resolve(input));
}

async function buildAnimation({ input, outputRoot = defaultOutputRoot, plan } = {}, prepared) {
  const started = Date.now();
  const source = prepared?.buffer ?? await readWorkflowInput(input);
  const root = path.resolve(outputRoot);
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, 'codex-pptx-'));
  const manifestPath = path.join(directory, 'run-manifest.json');
  const manifest = { version: 1, status: 'running', startedAt: new Date(started).toISOString(), inputs: { input: typeof input === 'string' ? path.resolve(input) : null }, outputs: [], cleanup: { removedBytes: 0, removed: [], retained: [] } };
  if (prepared) manifest.tables={checked:prepared.checked,restored:prepared.restored};
  const saveManifest = () => writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
  await saveManifest();
  try {
  const selectedPlan = plan ?? await planAnimations(source);
  const result = await applyAnimationPlan(source, selectedPlan);
  const staticPath = path.join(directory, 'static.pptx');
  const animatedPath = path.join(directory, 'animated.pptx');
  const planPath = path.join(directory, 'animation-plan.json');
  const reportPath = path.join(directory, 'verification.json');
  const report = {
    ...result.report,
    sourceSha256: sha256(source),
    animatedSha256: sha256(result.buffer),
    planOrigin: plan ? 'provided' : 'rules',
    visualValidated: false,
    warnings: selectedPlan.slides.flatMap(page => (page.warnings ?? []).map(message => ({ slide: page.number, message }))),
  };
  for (const [name, contents] of [
    [staticPath, source], [animatedPath, result.buffer],
    [planPath, JSON.stringify(selectedPlan, null, 2) + '\n'],
    [reportPath, JSON.stringify(report, null, 2) + '\n'],
  ]) await writeFile(name, contents, { flag: 'wx', mode: 0o600 });
  manifest.outputs = [staticPath, animatedPath, planPath, reportPath].map(file => path.basename(file));
  manifest.outputBytes = (await Promise.all([staticPath, animatedPath, planPath, reportPath].map(async file => (await stat(file)).size))).reduce((a, b) => a + b, 0);
  manifest.status = 'success';
  manifest.metrics = { elapsedMs: Date.now() - started, nodeProcessPeakRssKb: process.resourceUsage().maxRSS, childProcessPeakRssKb: null };
  await saveManifest();
  return { directory, staticPath, animatedPath, planPath, reportPath, report, manifestPath, metrics: manifest.metrics, cleanup: manifest.cleanup };
  } catch (error) {
    manifest.status = 'failed';
    manifest.failure = error.message;
    manifest.metrics = { elapsedMs: Date.now() - started, nodeProcessPeakRssKb: process.resourceUsage().maxRSS, childProcessPeakRssKb: null };
    await saveManifest();
    error.message += `（失败现场：${directory}）`;
    throw error;
  }
}

export function runAnimationWorkflow(options = {}) {
  return serialized(() => withBuildLock(defaultOutputRoot, () => buildAnimation(options), options.lease));
}

export function runGenOfficeWorkflow(options = {}) {
  return serialized(() => withBuildLock(defaultOutputRoot, () => buildGenOffice(options), options.lease));
}

async function buildGenOffice({ spec, outline, planForSource, checkTables, outputRoot = defaultOutputRoot, cliPath = findOffice(), run = (exe, args) => runOwnedProcess(exe, args, { timeout: 180000, maxBuffer: 4 * 1024 * 1024 }), isOpen = file => isOpenInGenOffice(cliPath, file) } = {}) {
  if (typeof spec !== 'string' || !spec.trim()) throw new Error('请提供 GenOffice 页面规格路径');
  const root = path.resolve(outputRoot);
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, 'genoffice-run-'));
  const staging = path.join(directory, 'staging');
  await mkdir(staging);
  const manifestPath = path.join(directory, 'run-manifest.json');
  const started = Date.now();
  const manifest = { version: 1, status: 'running', startedAt: new Date().toISOString(), inputs: { spec: path.resolve(spec), outline: outline ? path.resolve(outline) : null }, outputs: [], staging: ['staging/static.pptx'], cleanup: { removedBytes: 0, removed: [], retained: [] } };
  const saveManifest = () => writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
  await saveManifest();
  const input = path.join(staging, 'static.pptx');
  const args = ['create', '--type', 'pptx', '--spec', path.resolve(spec), '--out', input, '--json'];
  if (outline) args.push('--outline', path.resolve(outline));
  try {
  let raw;
  try { raw = await run(cliPath, args); }
  catch (error) {
    let message;
    try { message = JSON.parse(error.stdout).message; } catch {}
    throw new Error(`GenOffice 静态稿生成失败：${message || error.message}`);
  }
  let generation;
  try { generation = JSON.parse(raw.stdout); } catch { throw new Error('GenOffice 未返回有效的生成结果'); }
  if (generation.status !== 'ok') throw new Error(`GenOffice 静态稿生成失败：${generation.message || generation.summary || '未知错误'}`);
  // Some older GenOffice builds acknowledge table specs but omit their
  // graphicFrame. Only inspect the just-generated copy, before fingerprinting.
  const prepared = checkTables ? await checkTables(await readFile(input)) : undefined;
  if (prepared) manifest.tables={checked:prepared.checked,restored:prepared.restored};
  const plan = planForSource ? await planForSource(prepared?.buffer ?? await readFile(input)) : undefined;
  const result = await buildAnimation({ input, outputRoot: directory, plan },prepared);
  manifest.outputs = [result.staticPath, result.animatedPath, result.planPath, result.reportPath].map(file => path.relative(directory, file));
  manifest.outputBytes = (await Promise.all([result.staticPath, result.animatedPath, result.planPath, result.reportPath].map(async file => (await stat(file)).size))).reduce((a, b) => a + b, 0);
  const size = (await stat(input)).size;
  if (await isOpen(input)) {
    manifest.cleanup.retained.push({ path: 'staging/static.pptx', reason: 'open or editor status unknown' });
  } else {
    await unlink(input);
    await rmdir(staging);
    manifest.cleanup.removedBytes = size;
    manifest.cleanup.removed.push({ path: 'staging/static.pptx', bytes: size, reason: 'run-owned intermediate copied to static deliverable' });
  }
  manifest.status = 'success';
  manifest.metrics = { elapsedMs: Date.now() - started, nodeProcessPeakRssKb: process.resourceUsage().maxRSS, sampledChildPeakRssKb: raw.metrics?.sampledChildPeakRssKb ?? null, childProcessScope: raw.metrics?.scope ?? 'not sampled by injected runner' };
  await saveManifest();
  return { ...result, genoffice: generation, tables: manifest.tables, sourceDirectory: staging, manifestPath, metrics: manifest.metrics, cleanup: manifest.cleanup };
  } catch (error) {
    manifest.status = 'failed';
    manifest.failure = error.message;
    manifest.metrics = { elapsedMs: Date.now() - started, nodeProcessPeakRssKb: process.resourceUsage().maxRSS, childProcessPeakRssKb: null };
    await saveManifest();
    error.message += `（失败现场：${directory}）`;
    throw error;
  }
}
