import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const extSrc = path.join(root, 'extension');
const extDist = path.join(root, 'extension-dist');
const publicZipPath = path.join(root, 'public', 'Markfed-GPS-Extension.zip');
const isPublicOnly = process.argv.includes('--public');

function readEnvFile() {
  const envPath = path.join(root, '.env');
  const map = {};
  if (!fs.existsSync(envPath)) return map;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    map[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return map;
}

const env = readEnvFile();
const apiKey = process.env.VITE_FIREBASE_API_KEY || env.VITE_FIREBASE_API_KEY || '';
const projectId =
  process.env.VITE_FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || 'gpsportal-kawardha';
const workspaceId =
  process.env.VITE_WORKSPACE_ID || env.VITE_WORKSPACE_ID || 'kawardha-counter';
const intouchUsername =
  process.env.VITE_INTOUCH_USERNAME || env.VITE_INTOUCH_USERNAME || '';
const intouchPassword =
  process.env.VITE_INTOUCH_PASSWORD || env.VITE_INTOUCH_PASSWORD || '';

if (!apiKey) {
  console.warn('Warning: VITE_FIREBASE_API_KEY not found in .env; extension Firestore sync will be unconfigured.');
}

// Pure-Node ZIP archive builder (no external zip CLI or package required)
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function writeZipFromDir(dirPath, outFile) {
  const names = fs.readdirSync(dirPath).filter((n) => fs.statSync(path.join(dirPath, n)).isFile());
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const name of names) {
    const raw = fs.readFileSync(path.join(dirPath, name));
    const compressed = zlib.deflateRawSync(raw);
    const useDeflate = compressed.length < raw.length;
    const data = useDeflate ? compressed : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);
    const nameBuf = Buffer.from(name, 'utf8');

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0x0800, 6);
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(0, 10);
    localHdr.writeUInt16LE(0x5421, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(data.length, 18);
    localHdr.writeUInt32LE(raw.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, data);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(0x5421, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(data.length, 20);
    centralHdr.writeUInt32LE(raw.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + data.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, Buffer.concat([...localParts, centralBuf, eocd]));
}

async function buildBundle(outDir, { includeLocalInTouchCreds }) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(extSrc, 'src', 'background.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['chrome114', 'edge114'],
    outfile: path.join(outDir, 'background.js'),
    define: {
      __FIREBASE_API_KEY__: JSON.stringify(apiKey),
      __FIREBASE_PROJECT_ID__: JSON.stringify(projectId),
      __WORKSPACE_ID__: JSON.stringify(workspaceId),
      __INTOUCH_USERNAME__: JSON.stringify(includeLocalInTouchCreds ? intouchUsername : ''),
      __INTOUCH_PASSWORD__: JSON.stringify(includeLocalInTouchCreds ? intouchPassword : ''),
    },
  });

  await esbuild.build({
    entryPoints: [path.join(extSrc, 'src', 'content.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome114', 'edge114'],
    outfile: path.join(outDir, 'content.js'),
  });

  await esbuild.build({
    entryPoints: [path.join(extSrc, 'src', 'intouchBridge.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome114', 'edge114'],
    outfile: path.join(outDir, 'intouchBridge.js'),
  });

  await esbuild.build({
    entryPoints: [path.join(extSrc, 'src', 'portalBridge.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome114', 'edge114'],
    outfile: path.join(outDir, 'portalBridge.js'),
  });

  await esbuild.build({
    entryPoints: [path.join(extSrc, 'src', 'popup.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome114', 'edge114'],
    outfile: path.join(outDir, 'popup.js'),
  });

  fs.copyFileSync(path.join(extSrc, 'manifest.json'), path.join(outDir, 'manifest.json'));
  fs.copyFileSync(path.join(extSrc, 'src', 'popup.html'), path.join(outDir, 'popup.html'));
}

// 1. Always build credential-free public ZIP for GitHub Pages / Portal download
const publicStageDir = path.join(root, '.tmp-ext-public');
try {
  await buildBundle(publicStageDir, { includeLocalInTouchCreds: false });
  writeZipFromDir(publicStageDir, publicZipPath);
  console.log('Built credential-free extension ZIP at:', publicZipPath);
} finally {
  fs.rmSync(publicStageDir, { recursive: true, force: true });
}

// 2. Unless --public flag is set, also build local unpacked folder with .env defaults
if (!isPublicOnly) {
  await buildBundle(extDist, { includeLocalInTouchCreds: true });
  console.log('Built unpacked Edge/Chrome extension at:', extDist);
}
