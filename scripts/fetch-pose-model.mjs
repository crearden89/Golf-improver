// Downloads the MediaPipe pose model once into public/mediapipe/ (spec 3). The model is not in the npm
// package, and the app must never fetch it from a CDN at run time, so the downloaded file is committed.
// Run with: npm run fetch-pose-model   (add -- --force to download it again)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';
// The file committed on 13/12/2026. "latest" can change; if it does, check the new model before updating this.
const EXPECTED_SHA256 = '4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public/mediapipe/pose_landmarker_full.task');

if (existsSync(out) && !process.argv.includes('--force')) process.exit(0);

const res = await fetch(MODEL_URL);
if (!res.ok) throw new Error(`Could not download the pose model: HTTP ${res.status}`);
const bytes = Buffer.from(await res.arrayBuffer());
const sha256 = createHash('sha256').update(bytes).digest('hex');
if (sha256 !== EXPECTED_SHA256) {
  throw new Error(`The pose model changed upstream (sha256 ${sha256}). Check it, then update EXPECTED_SHA256.`);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, bytes);
process.stdout.write(`pose model saved: ${bytes.length} bytes, sha256 ${sha256}\n`);
