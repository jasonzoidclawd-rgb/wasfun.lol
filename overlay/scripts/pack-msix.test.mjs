import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { constants, inflateRawSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { ASSETS, EXECUTABLE, STORE_IDENTITY, appxManifest, crc32, packMsix, storeVersion } from "./pack-msix.mjs";

const icons = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src-tauri", "icons");

/** Reads a package back the way an installer does: zip64 end records, central directory, local headers. */
function readPackage(msix) {
  const eocd = msix.length - 22;
  expect(msix.readUInt32LE(eocd)).toBe(0x06054b50);
  expect(msix.readUInt32LE(eocd + 16)).toBe(0xffffffff);
  const locator = eocd - 20;
  expect(msix.readUInt32LE(locator)).toBe(0x07064b50);
  const zip64End = Number(msix.readBigUInt64LE(locator + 8));
  expect(msix.readUInt32LE(zip64End)).toBe(0x06064b50);
  const count = Number(msix.readBigUInt64LE(zip64End + 32));
  let at = Number(msix.readBigUInt64LE(zip64End + 48));
  const entries = new Map();
  for (let index = 0; index < count; index += 1) {
    expect(msix.readUInt32LE(at)).toBe(0x02014b50);
    const method = msix.readUInt16LE(at + 10);
    const crc = msix.readUInt32LE(at + 16);
    const compressedSize = msix.readUInt32LE(at + 20);
    const size = msix.readUInt32LE(at + 24);
    const nameLength = msix.readUInt16LE(at + 28);
    const extraLength = msix.readUInt16LE(at + 30);
    const lfh = msix.readUInt32LE(at + 42);
    const name = msix.subarray(at + 46, at + 46 + nameLength).toString("utf-8");
    at += 46 + nameLength + extraLength;

    expect(msix.readUInt32LE(lfh)).toBe(0x04034b50);
    const lfhSize = 30 + msix.readUInt16LE(lfh + 26) + msix.readUInt16LE(lfh + 28);
    const stored = msix.subarray(lfh + lfhSize, lfh + lfhSize + compressedSize);
    const descriptor = lfh + lfhSize + compressedSize;
    expect(msix.readUInt32LE(descriptor)).toBe(0x08074b50);
    expect(msix.readUInt32LE(descriptor + 4)).toBe(crc);
    expect(Number(msix.readBigUInt64LE(descriptor + 8))).toBe(compressedSize);
    expect(Number(msix.readBigUInt64LE(descriptor + 16))).toBe(size);
    const data = method === 8 ? inflateRawSync(stored) : Buffer.from(stored);
    expect(data.length).toBe(size);
    expect(crc32(data)).toBe(crc);
    entries.set(name, { method, data, stored, lfhSize });
  }
  return entries;
}

function blockMapFiles(xml) {
  return [...xml.matchAll(/<File Name="([^"]+)" Size="(\d+)" LfhSize="(\d+)"(?:\/>|>(.*?)<\/File>)/g)].map((match) => ({
    name: match[1].replace(/\\/g, "/"),
    size: Number(match[2]),
    lfhSize: Number(match[3]),
    blocks: [...(match[4] ?? "").matchAll(/<Block Hash="([^"]+)"(?: Size="(\d+)")?\/>/g)].map((block) => ({
      hash: block[1],
      size: block[2] === undefined ? null : Number(block[2]),
    })),
  }));
}

describe("packMsix", () => {
  const exe = Buffer.concat([Buffer.from("MZ"), randomBytes(150_000), Buffer.alloc(100_000, 7)]);
  const files = { [EXECUTABLE]: exe };
  for (const asset of ASSETS) files[`Assets/${asset}`] = readFileSync(path.join(icons, asset));
  const manifest = appxManifest({ version: "0.3.3" });
  const entries = readPackage(packMsix({ files, manifest, now: new Date(2026, 9, 29, 12, 0, 0) }));

  test("holds the payload, the manifest and the package's own files", () => {
    expect([...entries.keys()]).toEqual([
      EXECUTABLE,
      ...ASSETS.map((asset) => `Assets/${asset}`),
      "AppxManifest.xml",
      "AppxBlockMap.xml",
      "[Content_Types].xml",
    ]);
    expect(entries.get(EXECUTABLE).data.equals(exe)).toBe(true);
    expect(entries.get("AppxManifest.xml").data.toString()).toBe(manifest);
    expect(entries.get(EXECUTABLE).method).toBe(8);
    expect(entries.get("Assets/StoreLogo.png").method).toBe(0);
  });

  test("the block map matches every block of every payload file", () => {
    const listed = blockMapFiles(entries.get("AppxBlockMap.xml").data.toString());
    expect(listed.map((file) => file.name)).toEqual([EXECUTABLE, ...ASSETS.map((asset) => `Assets/${asset}`), "AppxManifest.xml"]);
    for (const file of listed) {
      const entry = entries.get(file.name);
      expect(file.size).toBe(entry.data.length);
      expect(file.lfhSize).toBe(entry.lfhSize);
      expect(file.blocks.length).toBe(Math.ceil(entry.data.length / 65536));
      let compressedAt = 0;
      file.blocks.forEach((block, index) => {
        const raw = entry.data.subarray(index * 65536, (index + 1) * 65536);
        expect(block.hash).toBe(createHash("sha256").update(raw).digest("base64"));
        if (entry.method === 8) {
          // Each block's bytes inflate on their own to exactly that block.
          const slice = entry.stored.subarray(compressedAt, compressedAt + block.size);
          expect(inflateRawSync(slice, { finishFlush: constants.Z_SYNC_FLUSH }).equals(raw)).toBe(true);
          compressedAt += block.size;
        } else {
          expect(block.size).toBeNull();
        }
      });
      // What MakeAppx leaves too: the 2-byte end of the deflate stream, outside every block.
      if (entry.method === 8) expect(entry.stored.length - compressedAt).toBe(2);
    }
  });

  test("content types cover every part", () => {
    const types = entries.get("[Content_Types].xml").data.toString();
    expect(types).toContain('<Default ContentType="application/x-msdownload" Extension="exe"/>');
    expect(types).toContain('<Default ContentType="image/png" Extension="png"/>');
    expect(types).toContain('<Default ContentType="application/vnd.ms-appx.manifest+xml" Extension="xml"/>');
    expect(types).toContain('<Override ContentType="application/vnd.ms-appx.blockmap+xml" PartName="/AppxBlockMap.xml"/>');
  });

  test("refuses names the format would have to encode, and its own reserved files", () => {
    expect(() => packMsix({ files: { "my app.exe": exe }, manifest })).toThrow(/unsupported file name/);
    expect(() => packMsix({ files: { "AppxManifest.xml": exe }, manifest })).toThrow(/reserved/);
  });
});

describe("appxManifest", () => {
  const manifest = appxManifest({ version: "0.3.3" });

  test("carries the Partner Center identity", () => {
    expect(manifest).toContain(
      `<Identity Name="holeinpants.wasfun.app" Publisher="CN=2B98FAEA-64D9-445E-8B8F-4A1235A017A8" Version="0.3.3.0" ProcessorArchitecture="x64"/>`,
    );
    expect(manifest).toContain(`<PublisherDisplayName>${STORE_IDENTITY.publisherDisplayName}</PublisherDisplayName>`);
    expect(manifest).toContain("<DisplayName>wasfun.app</DisplayName>");
  });

  test("starts the app as a full-trust desktop program", () => {
    expect(manifest).toContain(`Executable="${EXECUTABLE}" EntryPoint="Windows.FullTrustApplication"`);
    expect(manifest).toContain('<rescap:Capability Name="runFullTrust"/>');
  });

  test("names only icons the package carries", () => {
    for (const logo of manifest.matchAll(/Assets\\([A-Za-z0-9]+\.png)/g)) expect(ASSETS).toContain(logo[1]);
  });
});

describe("storeVersion", () => {
  test("adds the fourth number the Store wants", () => {
    expect(storeVersion("0.3.3")).toBe("0.3.3.0");
  });

  test("refuses what the Store cannot take", () => {
    expect(() => storeVersion("0.3")).toThrow(/semver/);
    expect(() => storeVersion("0.70000.0")).toThrow(/65535/);
  });
});

describe("crc32", () => {
  test("matches the standard check value", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });
});
