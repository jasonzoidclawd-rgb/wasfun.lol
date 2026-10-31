// Packs the Windows app into an MSIX for the Microsoft Store, on any computer
// (the Mac mini runner has no Windows SDK, so no makeappx).
//
// The layout follows Microsoft's own cross-platform packer (msix-packaging,
// src/msix/pack): payload files, then AppxManifest.xml, AppxBlockMap.xml and
// [Content_Types].xml; zip64 records; a data descriptor after every file; each
// 64 KB block deflated with a full flush so the block map can give its
// compressed size. The package is unsigned: the Store signs what it publishes.
//
//   node scripts/pack-msix.mjs --exe <wasfun-overlay.exe> --version 0.3.3 --out <file.msix>
//
// The identity is the Partner Center reservation (Product identity page,
// 2026-10-29). Store versions are four numbers ending in 0.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { constants, deflateRawSync } from "node:zlib";

export const STORE_IDENTITY = {
  name: "holeinpants.wasfun.app",
  publisher: "CN=2B98FAEA-64D9-445E-8B8F-4A1235A017A8",
  publisherDisplayName: "hole in pants",
  displayName: "wasfun.app",
};

export const EXECUTABLE = "wasfun.lol.exe";
const BLOCK_SIZE = 64 * 1024;

/** The icons the manifest names, from src-tauri/icons (made by `tauri icon`). */
export const ASSETS = ["StoreLogo.png", "Square150x150Logo.png", "Square44x44Logo.png"];

const CONTENT_TYPES = {
  exe: { type: "application/x-msdownload", compress: true },
  dll: { type: "application/x-msdownload", compress: true },
  png: { type: "image/png", compress: false },
  json: { type: "application/json", compress: true },
};
const MANIFEST_TYPE = "application/vnd.ms-appx.manifest+xml";
const BLOCKMAP_TYPE = "application/vnd.ms-appx.blockmap+xml";

/** 0.3.3 → 0.3.3.0; the Store refuses a fourth number other than 0. */
export function storeVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version ?? ""));
  if (!match) throw new Error(`expected a semver version like 0.3.3, got ${version}`);
  for (const part of match.slice(1)) {
    if (Number(part) > 65535) throw new Error(`version part ${part} is over 65535`);
  }
  return `${match[1]}.${match[2]}.${match[3]}.0`;
}

const xmlEscape = (text) =>
  String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function appxManifest({ version, identity = STORE_IDENTITY }) {
  const description = "ARAM: Mayhem augment tiers and builds on top of League of Legends";
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity Name="${xmlEscape(identity.name)}" Publisher="${xmlEscape(identity.publisher)}" Version="${storeVersion(version)}" ProcessorArchitecture="x64"/>
  <Properties>
    <DisplayName>${xmlEscape(identity.displayName)}</DisplayName>
    <PublisherDisplayName>${xmlEscape(identity.publisherDisplayName)}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0"/>
  </Dependencies>
  <Resources>
    <Resource Language="en-us"/>
    <Resource Language="zh-tw"/>
  </Resources>
  <Applications>
    <Application Id="wasfun" Executable="${EXECUTABLE}" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${xmlEscape(identity.displayName)}" Description="${xmlEscape(description)}" BackgroundColor="transparent" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png"/>
    </Application>
  </Applications>
  <Capabilities>
    <Capability Name="internetClient"/>
    <rescap:Capability Name="runFullTrust"/>
  </Capabilities>
</Package>
`;
}

function contentType(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  const known = CONTENT_TYPES[ext];
  if (!known) throw new Error(`no content type for ${name}; add its extension to CONTENT_TYPES`);
  return known;
}

/** Names are kept to characters the package format never percent-encodes. */
function checkName(name) {
  if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(name)) throw new Error(`unsupported file name in package: ${name}`);
  if (/^(AppxManifest\.xml|AppxBlockMap\.xml|AppxSignature\.p7x|\[Content_Types\]\.xml)$/i.test(name) || /^AppxMetadata\//i.test(name)) {
    throw new Error(`${name} is reserved by the package format`);
  }
}

function dosDateTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const u16 = (value) => {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);
  return buffer;
};
const u32 = (value) => {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value >>> 0);
  return buffer;
};
const u64 = (value) => {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  return buffer;
};

/** Splits a file into 64 KB blocks, each deflated on its own and ended with a full flush. */
function encodeBlocks(data, compress) {
  const blocks = [];
  for (let offset = 0; offset < data.length; offset += BLOCK_SIZE) {
    const raw = data.subarray(offset, Math.min(offset + BLOCK_SIZE, data.length));
    const stored = compress ? deflateRawSync(raw, { level: 9, finishFlush: constants.Z_FULL_FLUSH }) : raw;
    blocks.push({ hash: createHash("sha256").update(raw).digest("base64"), bytes: stored, compressedSize: compress ? stored.length : null });
  }
  // The stream's end: an empty final deflate block, outside every block's size.
  const tail = compress ? deflateRawSync(Buffer.alloc(0), { level: 9 }) : Buffer.alloc(0);
  return { blocks, tail };
}

/**
 * Builds the package. `files` maps package paths (forward slashes) to their
 * bytes; the manifest is passed as text. Returns the .msix bytes.
 */
export function packMsix({ files, manifest, now = new Date() }) {
  const { time, day } = dosDateTime(now);
  const chunks = [];
  let offset = 0;
  const central = [];
  const blockMap = [];
  const defaults = new Map();
  const overrides = [];

  // As msix-packaging's ContentTypeWriter: the first type seen for an
  // extension is its default; a file of another type gets an override.
  const addType = (name, type) => {
    const ext = path.extname(name).slice(1);
    const known = defaults.get(ext.toLowerCase());
    if (!ext || (known && known !== type)) overrides.push({ part: `/${name}`, type });
    else if (!known) defaults.set(ext.toLowerCase(), type);
  };

  const write = (buffer) => {
    chunks.push(buffer);
    offset += buffer.length;
  };

  const addFile = (name, data, { compress, inBlockMap, type }) => {
    const nameBytes = Buffer.from(name, "utf-8");
    const lfhOffset = offset;
    const method = compress ? 8 : 0;
    // Local header: zip64 version, sizes and CRC in the data descriptor.
    const lfh = Buffer.concat([
      u32(0x04034b50), u16(45), u16(0x0008), u16(method), u16(time), u16(day),
      u32(0), u32(0), u32(0), u16(nameBytes.length), u16(0), nameBytes,
    ]);
    write(lfh);
    if (type) addType(name, type);
    const { blocks, tail } = encodeBlocks(data, compress);
    for (const block of blocks) write(block.bytes);
    write(tail);
    const compressedSize = blocks.reduce((sum, block) => sum + block.bytes.length, 0) + tail.length;
    const crc = crc32(data);
    write(Buffer.concat([u32(0x08074b50), u32(crc), u64(compressedSize), u64(data.length)]));
    if (inBlockMap) {
      blockMap.push({ name: name.replace(/\//g, "\\"), size: data.length, lfhSize: lfh.length, blocks });
    }
    central.push(
      Buffer.concat([
        u32(0x02014b50), u16(45), u16(45), u16(0x0008), u16(method), u16(time), u16(day),
        u32(crc), u32(compressedSize), u32(data.length), u16(nameBytes.length), u16(0), u16(0),
        u16(0), u16(0), u32(0), u32(lfhOffset), nameBytes,
      ]),
    );
  };

  for (const [name, data] of Object.entries(files)) {
    checkName(name);
    const { type, compress } = contentType(name);
    addFile(name, data, { compress, inBlockMap: true, type });
  }
  addFile("AppxManifest.xml", Buffer.from(manifest, "utf-8"), { compress: true, inBlockMap: true, type: MANIFEST_TYPE });

  const blockMapXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="no"?>` +
    `<BlockMap xmlns="http://schemas.microsoft.com/appx/2010/blockmap" HashMethod="http://www.w3.org/2001/04/xmlenc#sha256">` +
    blockMap
      .map(
        (file) =>
          `<File Name="${xmlEscape(file.name)}" Size="${file.size}" LfhSize="${file.lfhSize}"` +
          (file.blocks.length
            ? `>${file.blocks
                .map((block) => `<Block Hash="${block.hash}"${block.compressedSize === null ? "" : ` Size="${block.compressedSize}"`}/>`)
                .join("")}</File>`
            : "/>"),
      )
      .join("") +
    `</BlockMap>`;
  addFile("AppxBlockMap.xml", Buffer.from(blockMapXml, "utf-8"), { compress: true, inBlockMap: false, type: BLOCKMAP_TYPE });

  const typesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    [...defaults].map(([ext, type]) => `<Default ContentType="${type}" Extension="${ext}"/>`).join("") +
    overrides.map(({ part, type }) => `<Override ContentType="${type}" PartName="${xmlEscape(part)}"/>`).join("") +
    `</Types>`;
  addFile("[Content_Types].xml", Buffer.from(typesXml, "utf-8"), { compress: true, inBlockMap: false, type: null });

  const centralOffset = offset;
  const centralBytes = Buffer.concat(central);
  write(centralBytes);
  const zip64EndOffset = offset;
  write(
    Buffer.concat([
      u32(0x06064b50), u64(44), u16(45), u16(45), u32(0), u32(0),
      u64(central.length), u64(central.length), u64(centralBytes.length), u64(centralOffset),
    ]),
  );
  write(Buffer.concat([u32(0x07064b50), u32(0), u64(zip64EndOffset), u32(1)]));
  write(Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(0xffff), u16(0xffff), u32(0xffffffff), u32(0xffffffff), u16(0)]));
  return Buffer.concat(chunks);
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    if (!key?.startsWith("--") || argv[index + 1] === undefined) throw new Error(`bad argument ${key}`);
    args[key.slice(2)] = argv[index + 1];
  }
  for (const key of ["exe", "version", "out"]) {
    if (!args[key]) throw new Error(`missing --${key}`);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const overlayRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const files = { [EXECUTABLE]: readFileSync(args.exe) };
  for (const asset of ASSETS) files[`Assets/${asset}`] = readFileSync(path.join(overlayRoot, "src-tauri", "icons", asset));
  const msix = packMsix({ files, manifest: appxManifest({ version: args.version }) });
  writeFileSync(args.out, msix);
  console.log(`${args.out}: ${msix.length} bytes, ${STORE_IDENTITY.name} ${storeVersion(args.version)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
