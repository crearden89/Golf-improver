// Copies MediaPipe's WASM build into public/ so Deep analysis works offline (spec 3).
// Runs after every npm install ("postinstall" in package.json). The copies are git-ignored.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const to = join(root, 'public/mediapipe/wasm');

// Only the classic build: FilesetResolver.forVisionTasks() loads vision_wasm_internal unless it is
// asked for the ES-module build, so copying both would add 15 MB to the offline download for nothing.
const FILES = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];

if (!existsSync(from)) {
  console.warn('copy-mediapipe-wasm: @mediapipe/tasks-vision is not installed; Deep analysis will not run.');
} else {
  mkdirSync(to, { recursive: true });
  for (const f of FILES) copyFileSync(join(from, f), join(to, f));
}
