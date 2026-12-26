import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { acquireImage } from '../../src/story/images.js';
import { artifacts, readJSON, writeJSON } from '../../src/story/run.js';
import { loadMaps } from './planet.js';
import { makeScene } from './scenes.js';

export const example = fileURLToPath(new URL('.', import.meta.url));
export const order = ['front', 'offshore', 'launch', 'altitude', 'phased', 'handoff', 'laser', 'gateway', 'propagation', 'fleet', 'blocked', 'arrival'];
export const layout = order.map((scene, i) => ({ id: i + 1, scene, phase: [0.02, 0.18, 0.49, 0.58, 0.15, 0.34, 0.15, 0.12, 0.33, 0.56, 0.76, 0.42][i],
  duration: [7, 7, 8, 8, 8, 8, 8, 7, 9, 8, 8, 7][i] }));

// Only the moving paths use this palette. The still images remain 1080p.
export function loopProfile(page) {
  const [width, fps, tolerance] = {
    front: [1152, 20, 8], offshore: [1280, 20, 12], launch: [1280, 20, 8], altitude: [1152, 20, 3],
    phased: [1024, 16, 8], handoff: [1280, 20, 3], laser: [1280, 20, 4], gateway: [1152, 18, 11],
    propagation: [1280, 20, 8], fleet: [1280, 18, 7], blocked: [1152, 20, 5], arrival: [1280, 20, 10]
  }[page.scene];
  return { width, fps, tolerance };
}

export async function starlinkLibrary(run, source, { offline = false } = {}) {
  const items = await readJSON(path.join(example, 'assets.json'));
  const assets = {};
  await mkdir(path.join(run.dir, 'images'));
  for (const [key, item] of Object.entries(items)) {
    if (key === 'stack') {
      const embedded = source.pictures.find(pic => pic.id === item.sha256);
      if (!embedded) throw Error('未找到本例对应的 Word 配图，请使用通用 Word 入口重新编排');
      const file = path.join(run.dir, 'images', 'deployment.jpg');
      await writeFile(file, embedded.buffer, { flag: 'wx' });
      assets[key] = { ...item, file, origin: 'docx', part: embedded.source };
    } else {
      assets[key] = await acquireImage(item, path.join(artifacts, '.image-cache'), { offline });
    }
  }
  await writeJSON(path.join(run.dir, 'assets.json'), assets);
  const maps = await loadMaps(assets);
  return { assets, scene: page => makeScene(page.scene, maps, assets) };
}
