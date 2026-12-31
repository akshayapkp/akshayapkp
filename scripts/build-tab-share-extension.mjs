/* Build the AKSHAYA Tab Share Firefox extension package from source.
 *
 * Source:  extensions/akshaya-tab-share/
 * Outputs: public/downloads/akshaya-tab-share-firefox.zip  (served by the
 *          site — staff download it from the Customer Screen Share tool)
 *          ../push-phase1/akshaya-tab-share-firefox.zip    (held delivery
 *          copy, only when that folder exists)
 *
 * The zip keeps manifest.json at the root. Staff unzip it and load
 * manifest.json via about:debugging → Load Temporary Add-on for testing;
 * a Mozilla-signed .xpi can later replace the served file for permanent
 * install (same download button).
 *
 * No dependencies: ZIP writer uses node:zlib deflate + CRC32, with a fixed
 * timestamp so rebuilds are byte-identical when the source is unchanged.
 *
 * Run: node scripts/build-tab-share-extension.mjs
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = join(repoRoot, "extensions", "akshaya-tab-share");
const FILE_NAME = "akshaya-tab-share-firefox.zip";

/* Fixed DOS timestamp (2026-01-01) for reproducible builds. */
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function listFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

function buildZip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const { name, data } of files) {
    const nameBuffer = Buffer.from(name, "utf8");
    const compressed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // local file header
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    local.writeUInt16LE(0, 28); // extra length
    chunks.push(local, nameBuffer, compressed);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0); // central directory header
    header.writeUInt16LE(20, 4); // version made by
    header.writeUInt16LE(20, 6); // version needed
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt16LE(8, 10);
    header.writeUInt16LE(DOS_TIME, 12);
    header.writeUInt16LE(DOS_DATE, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(compressed.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(nameBuffer.length, 28);
    header.writeUInt32LE(offset, 42); // local header offset
    central.push(header, nameBuffer);

    offset += local.length + nameBuffer.length + compressed.length;
  }

  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // end of central directory
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...chunks, ...central, end]);
}

const manifest = JSON.parse(readFileSync(join(sourceDir, "manifest.json"), "utf8"));
const files = listFiles(sourceDir).map((full) => ({
  name: relative(sourceDir, full).split("\\").join("/"),
  data: readFileSync(full),
}));
if (!files.some((file) => file.name === "manifest.json")) {
  throw new Error("manifest.json missing from extension source");
}

const zip = buildZip(files);
const publicDir = join(repoRoot, "public", "downloads");
mkdirSync(publicDir, { recursive: true });
const publicPath = join(publicDir, FILE_NAME);
writeFileSync(publicPath, zip);
console.log(`wrote ${publicPath} (${zip.length} bytes, ${files.length} files, version ${manifest.version})`);

const heldDir = join(repoRoot, "..", "push-phase1");
if (existsSync(heldDir) && statSync(heldDir).isDirectory()) {
  const heldPath = join(heldDir, FILE_NAME);
  writeFileSync(heldPath, zip);
  console.log(`wrote ${heldPath} (held delivery copy)`);
}
