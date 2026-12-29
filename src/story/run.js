import { freeBytes,storageWarning } from './storage.js';
import { findOffice } from '../office-command.js';
import { fileURLToPath } from 'node:url';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { withBuildLock, runOwnedProcess } from '../run-resources.js';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const artifacts = path.join(root, 'artifacts');
export const readJSON = async file => JSON.parse(await readFile(file, 'utf8'));
export const writeJSON = (file, obj) => writeFile(file, JSON.stringify(obj, null, 2) + '\n', { mode: 0o600 });
export const two = n => String(n).padStart(2, '0');

export function officeCLI() {
  return findOffice();
}

// Share the same build lease with create/build, review copies and the cleanup
// CLI. Partial runs remain in their own directory with failure evidence.
export async function inRun(label, inputs, work, { output = artifacts, lease } = {}) {
  return withBuildLock(artifacts, async owned => {
    await mkdir(output, { recursive: true });
    const dir = await mkdtemp(path.join(path.resolve(output), label + '-'));
    const start = Date.now();
    const storage={availableBytesAtStart:await freeBytes(dir)};
    if(!lease&&['word-story','rehearse','motion','refresh','showcase','revisions'].includes(label)){
      const warning=storageWarning(storage.availableBytesAtStart);
      if(warning)process.stderr.write(warning+'\n');
    }
    const state = {
      version: 1, startedAt: new Date(start).toISOString(), status: 'running', inputs, outputs: [], storage,
      cleanup: { removedBytes: 0, removed: [], retained: [] }, processes: [], warnings: []
    };
    const log = () => writeJSON(path.join(dir, 'run-manifest.json'), state);
    const exec = async (exe, args, opts = {}) => {
      let stats;
      try {
        const result = await runOwnedProcess(exe, args, { maxBuffer: 12 * 1024 * 1024, ...opts });
        stats = result.metrics;
        return result;
      } catch (error) {
        stats = error.metrics;
        let reason;
        try { reason = JSON.parse(error.stdout).message; } catch { reason = error.stderr?.trim().slice(-500); }
        if (reason) error.message += ' ' + reason;
        throw error;
      } finally {
        state.processes.push({ program: path.basename(exe), elapsedMs: stats?.elapsedMs,
          sampledChildPeakRssKb: stats?.sampledChildPeakRssKb ?? null });
      }
    };
    const office = async (args, options) => {
      const raw = await exec(officeCLI(), [...args, '--json'], options);
      const result = JSON.parse(raw.stdout);
      if (result.status !== 'ok') throw Error('GenOffice ' + (result.message || result.summary || result.status));
      return result;
    };
    await log();
    try {
      const result = await work({ dir, lease: owned, state, log, exec, office });
      state.status = 'success';
      return { dir, ...result };
    } catch (error) {
      state.status = 'failed';
      state.failure = error.message;
      state.cleanup.retained.push({ path: '.', reason: 'failed run, retained for diagnosis' });
      error.message += '（现场保留在 ' + dir + '）';
      throw error;
    } finally {
      state.completedAt = new Date().toISOString();
      storage.availableBytesAtEnd=await freeBytes(dir);
      state.outputs = (await readdir(dir)).filter(f => f !== 'run-manifest.json');
      const samples = state.processes.map(p => p.sampledChildPeakRssKb).filter(Boolean);
      state.metrics = { elapsedMs: Date.now() - start, nodeProcessPeakRssKb: process.resourceUsage().maxRSS,
        sampledChildPeakRssKb: samples.length ? Math.max(...samples) : null, sampleIntervalMs: 200,
        scope: 'Node process lifetime plus separate peak of individual owned CLI trees. Short peaks may be missed. Excludes shared GenOffice GUI. Nested builds have separate manifests.' };
      await log();
    }
  }, lease);
}
