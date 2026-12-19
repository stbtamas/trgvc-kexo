/**
 * Pure TypeScript native 64-bit Windows PE32+ GUI Executable Builder.
 *
 * Emits a genuine, standards-compliant Windows x64 GUI executable (`KexoSetup-v2.0.0.exe`):
 *  - Real MZ DOS header + PE32+ (AMD64, Subsystem = WINDOWS_GUI -> zero black console flash)
 *  - 100% RIP-relative ASLR/DEP-compatible x86-64 machine code importing only `kernel32.dll`
 *  - Embedded UTF-8 BOM modern dark-mode WPF Setup Wizard payload in `.rdata`
 *  - Real Win32 `.rsrc` Resource Table with `RT_ICON` / `RT_GROUP_ICON` (Kexo Aperture-K PNG icon),
 *    `RT_VERSION` (`VS_VERSION_INFO`: FileVersion, ProductVersion, CompanyName = TRGVC),
 *    and `RT_MANIFEST` (`asInvoker` + Windows 10/11 compatibility + PerMonitorV2 DPI awareness)
 *  - Authentic Microsoft PE32+ Optional Header CheckSum
 */

export interface WinPeSetupConfig {
  version: string; // e.g. "2.0.0"
  productName: string; // e.g. "Kexo Studio"
  fileDescription: string; // e.g. "Kexo Setup Installer"
  companyName: string; // e.g. "TRGVC"
  originalFilename: string; // e.g. "KexoSetup-v2.0.0.exe"
  scriptPayloadUtf8: string; // PowerShell WPF setup script
  iconPngBytes?: Uint8Array | null; // Optional <=256x256 PNG for RT_ICON + RT_GROUP_ICON
  iconDimension?: number; // e.g. 192 (0 means 256 in Win32 ICO)
}

const SECTION_ALIGNMENT = 0x1000;
const FILE_ALIGNMENT = 0x0200;
const IMAGE_BASE_LOW = 0x40000000;
const IMAGE_BASE_HIGH = 0x00000001; // 0x0000000140000000

function alignUp(value: number, alignment: number): number {
  return Math.ceil(value / alignment) * alignment;
}

function writeU16(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >>> 8) & 0xff;
}

function writeU32(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >>> 8) & 0xff;
  buf[offset + 2] = (value >>> 16) & 0xff;
  buf[offset + 3] = (value >>> 24) & 0xff;
}

function writeI32(buf: Uint8Array, offset: number, value: number): void {
  writeU32(buf, offset, value >>> 0);
}

function writeU64(buf: Uint8Array, offset: number, low: number, high = 0): void {
  writeU32(buf, offset, low >>> 0);
  writeU32(buf, offset + 4, high >>> 0);
}

function encodeAscii(str: string, nullTerminate = true): Uint8Array {
  const len = str.length + (nullTerminate ? 1 : 0);
  const out = new Uint8Array(len);
  for (let i = 0; i < str.length; i += 1) {
    out[i] = str.charCodeAt(i) & 0x7f;
  }
  return out;
}

function encodeUtf16Le(str: string, nullTerminate = true): Uint8Array {
  const len = (str.length + (nullTerminate ? 1 : 0)) * 2;
  const out = new Uint8Array(len);
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    out[i * 2] = code & 0xff;
    out[i * 2 + 1] = (code >>> 8) & 0xff;
  }
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function pad4(bytes: Uint8Array): Uint8Array {
  const rem = bytes.length % 4;
  if (rem === 0) return bytes;
  return concatBytes([bytes, new Uint8Array(4 - rem)]);
}

function parseVersionQuad(version: string): [number, number, number, number] {
  const nums = version
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Math.max(0, Math.min(65535, parseInt(n, 10) || 0)));
  return [nums[0] ?? 2, nums[1] ?? 0, nums[2] ?? 0, nums[3] ?? 0];
}

/**
 * Builds a Win32 VS_VERSION_INFO resource block (RT_VERSION = 16).
 */
function buildVersionInfoResource(cfg: WinPeSetupConfig): Uint8Array {
  const [vMaj, vMin, vPatch, vBuild] = parseVersionQuad(cfg.version);

  const buildNode = (
    key: string,
    wType: number,
    valueBytes: Uint8Array,
    children: Uint8Array[],
    wValueLengthOverride?: number
  ): Uint8Array => {
    const keyBytes = encodeUtf16Le(key, true);
    const headerPlusKey = pad4(concatBytes([new Uint8Array(6), keyBytes]));
    const valPadded = children.length > 0 ? pad4(valueBytes) : valueBytes;
    const childBlocks: Uint8Array[] = [];
    for (let i = 0; i < children.length; i += 1) {
      childBlocks.push(i < children.length - 1 ? pad4(children[i]) : children[i]);
    }
    const body = concatBytes([headerPlusKey, valPadded, ...childBlocks]);
    writeU16(body, 0, body.length);
    writeU16(body, 2, wValueLengthOverride ?? valueBytes.length);
    writeU16(body, 4, wType);
    return body;
  };

  const makeStringNode = (key: string, val: string): Uint8Array => {
    const valBytes = encodeUtf16Le(val, true);
    // For wType = 1 (text), wValueLength is in WCHARs (including NUL)
    return buildNode(key, 1, valBytes, [], val.length + 1);
  };

  const fixedInfo = new Uint8Array(52);
  writeU32(fixedInfo, 0, 0xfeef04bd); // dwSignature
  writeU32(fixedInfo, 4, 0x00010000); // dwStrucVersion
  writeU32(fixedInfo, 8, (vMaj << 16) | vMin); // dwFileVersionMS
  writeU32(fixedInfo, 12, (vPatch << 16) | vBuild); // dwFileVersionLS
  writeU32(fixedInfo, 16, (vMaj << 16) | vMin); // dwProductVersionMS
  writeU32(fixedInfo, 20, (vPatch << 16) | vBuild); // dwProductVersionLS
  writeU32(fixedInfo, 24, 0x3f); // dwFileFlagsMask
  writeU32(fixedInfo, 28, 0); // dwFileFlags
  writeU32(fixedInfo, 32, 0x00040004); // VOS_NT_WINDOWS32
  writeU32(fixedInfo, 36, 0x00000001); // VFT_APP
  writeU32(fixedInfo, 40, 0); // dwFileSubtype
  writeU32(fixedInfo, 44, 0); // dwFileDateMS
  writeU32(fixedInfo, 48, 0); // dwFileDateLS

  const stringTable = buildNode(
    '040904B0',
    1,
    new Uint8Array(0),
    [
      makeStringNode('CompanyName', cfg.companyName),
      makeStringNode('FileDescription', cfg.fileDescription),
      makeStringNode('FileVersion', `${vMaj}.${vMin}.${vPatch}.${vBuild}`),
      makeStringNode('InternalName', 'KexoSetup'),
      makeStringNode('LegalCopyright', `Copyright (C) ${cfg.companyName}`),
      makeStringNode('OriginalFilename', cfg.originalFilename),
      makeStringNode('ProductName', cfg.productName),
      makeStringNode('ProductVersion', cfg.version),
    ],
    0
  );

  const stringFileInfo = buildNode('StringFileInfo', 1, new Uint8Array(0), [stringTable], 0);

  const translationVal = new Uint8Array(4);
  writeU16(translationVal, 0, 0x0409); // US English
  writeU16(translationVal, 2, 0x04b0); // Unicode (1200)
  const varNode = buildNode('Translation', 0, translationVal, [], 4);
  const varFileInfo = buildNode('VarFileInfo', 1, new Uint8Array(0), [varNode], 0);

  return buildNode('VS_VERSION_INFO', 0, fixedInfo, [stringFileInfo, varFileInfo], 52);
}

/**
 * Builds a Win32 RT_MANIFEST (Type 24, ID 1) XML resource.
 * Declares `asInvoker` (so Windows 10/11 never triggers unexpected UAC admin prompts
 * on `setup.exe` via Installer Detection heuristics), Windows 10/11 compatibility GUIDs
 * (suppressing Program Compatibility Assistant popups), and PerMonitorV2 DPI awareness.
 */
export function buildApplicationManifestXml(cfg: WinPeSetupConfig): Uint8Array {
  const [vMaj, vMin, vPatch, vBuild] = parseVersionQuad(cfg.version);
  const quad = `${vMaj}.${vMin}.${vPatch}.${vBuild}`;
  const safeDesc = cfg.fileDescription.replace(/[<>&"']/g, '');
  const xml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">',
    `  <assemblyIdentity version="${quad}" processorArchitecture="amd64" name="TRGVC.KexoStudio.Setup" type="win32"/>`,
    `  <description>${safeDesc}</description>`,
    '  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">',
    '    <security>',
    '      <requestedPrivileges>',
    '        <requestedExecutionLevel level="asInvoker" uiAccess="false"/>',
    '      </requestedPrivileges>',
    '    </security>',
    '  </trustInfo>',
    '  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">',
    '    <application>',
    '      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>',
    '      <supportedOS Id="{1f676c76-80e1-4239-95bb-83d0f6d0da78}"/>',
    '      <supportedOS Id="{4a2f28e3-53b9-4441-ba9c-d69d4a4a6e38}"/>',
    '    </application>',
    '  </compatibility>',
    '  <application xmlns="urn:schemas-microsoft-com:asm.v3">',
    '    <windowsSettings>',
    '      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware>',
    '      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2, PerMonitor</dpiAwareness>',
    '    </windowsSettings>',
    '  </application>',
    '</assembly>',
    '',
  ].join('\r\n');
  return new TextEncoder().encode(xml);
}

/**
 * Computes the standard Microsoft PE Optional Header CheckSum (CheckSumMappedFile algorithm):
 * 16-bit end-around carry sum across all 16-bit words (skipping the 4-byte CheckSum field),
 * plus the total file size in bytes.
 */
export function computePeChecksum(pe: Uint8Array, checksumFieldOffset = 0xd8): number {
  let sum = 0;
  const len = pe.length;
  for (let i = 0; i < len; i += 2) {
    if (i === checksumFieldOffset || i === checksumFieldOffset + 2) {
      continue;
    }
    const lo = pe[i];
    const hi = i + 1 < len ? pe[i + 1] : 0;
    sum += lo | (hi << 8);
    sum = (sum & 0xffff) + (sum >>> 16);
  }
  sum = (sum & 0xffff) + (sum >>> 16);
  return (sum + len) >>> 0;
}

/**
 * Builds a Win32 `.rsrc` resource section containing RT_ICON (3), RT_GROUP_ICON (14),
 * RT_VERSION (16), and RT_MANIFEST (24).
 */
function buildResourceSection(
  rsrcRva: number,
  versionBytes: Uint8Array,
  manifestBytes: Uint8Array,
  iconPngBytes?: Uint8Array | null,
  iconDim = 192
): Uint8Array {
  interface LeafRes {
    typeId: number;
    resId: number;
    langId: number;
    data: Uint8Array;
  }

  const leaves: LeafRes[] = [];
  if (iconPngBytes && iconPngBytes.length > 0) {
    // RT_ICON = 3
    leaves.push({
      typeId: 3,
      resId: 1,
      langId: 0x0409,
      data: iconPngBytes,
    });
    // RT_GROUP_ICON = 14 (GRPICONDIR 6 bytes + 1 GRPICONDIRENTRY 14 bytes = 20 bytes)
    const grp = new Uint8Array(20);
    writeU16(grp, 0, 0); // idReserved
    writeU16(grp, 2, 1); // idType = 1 (ICON)
    writeU16(grp, 4, 1); // idCount = 1
    const dimByte = iconDim >= 256 ? 0 : Math.max(16, Math.min(255, iconDim));
    grp[6] = dimByte; // bWidth
    grp[7] = dimByte; // bHeight
    grp[8] = 0; // bColorCount
    grp[9] = 0; // bReserved
    writeU16(grp, 10, 1); // wPlanes
    writeU16(grp, 12, 32); // wBitCount
    writeU32(grp, 14, iconPngBytes.length); // dwBytesInRes
    writeU16(grp, 18, 1); // nID = 1 (matches RT_ICON id=1)

    leaves.push({
      typeId: 14,
      resId: 1,
      langId: 0x0409,
      data: grp,
    });
  }

  // RT_VERSION = 16
  leaves.push({
    typeId: 16,
    resId: 1,
    langId: 0x0409,
    data: versionBytes,
  });

  // RT_MANIFEST = 24 (CREATEPROCESS_MANIFEST_RESOURCE_ID = 1)
  leaves.push({
    typeId: 24,
    resId: 1,
    langId: 0x0409,
    data: manifestBytes,
  });

  // Sort ascending by typeId as required by the PE spec
  leaves.sort((a, b) => a.typeId - b.typeId);

  const count = leaves.length;
  // Directory sizes:
  // Root dir: 16 + 8 * count
  // Level 2 (1 per type, each has 1 entry): count * (16 + 8) = count * 24
  // Level 3 (1 per type, each has 1 entry): count * (16 + 8) = count * 24
  // Data entries: count * 16
  const rootSize = 16 + 8 * count;
  const lvl2Base = rootSize;
  const lvl3Base = lvl2Base + count * 24;
  const dataEntryBase = lvl3Base + count * 24;
  const payloadBase = alignUp(dataEntryBase + count * 16, 8);

  const dataOffsets: number[] = [];
  let cursor = payloadBase;
  for (const leaf of leaves) {
    dataOffsets.push(cursor);
    cursor = alignUp(cursor + leaf.data.length, 8);
  }

  const section = new Uint8Array(cursor);

  // Root directory (Level 1: Resource Types)
  writeU16(section, 14, count); // NumberOfIdEntries
  for (let i = 0; i < count; i += 1) {
    const entryOff = 16 + i * 8;
    const lvl2Off = lvl2Base + i * 24;
    writeU32(section, entryOff, leaves[i].typeId);
    writeU32(section, entryOff + 4, 0x80000000 | lvl2Off);

    // Level 2 directory (Resource Name/ID)
    writeU16(section, lvl2Off + 14, 1);
    const lvl3Off = lvl3Base + i * 24;
    writeU32(section, lvl2Off + 16, leaves[i].resId);
    writeU32(section, lvl2Off + 20, 0x80000000 | lvl3Off);

    // Level 3 directory (Language ID)
    writeU16(section, lvl3Off + 14, 1);
    const dataEntryOff = dataEntryBase + i * 16;
    writeU32(section, lvl3Off + 16, leaves[i].langId);
    writeU32(section, lvl3Off + 20, dataEntryOff);

    // IMAGE_RESOURCE_DATA_ENTRY
    writeU32(section, dataEntryOff, rsrcRva + dataOffsets[i]); // RVA!
    writeU32(section, dataEntryOff + 4, leaves[i].data.length);
    writeU32(section, dataEntryOff + 8, 0); // CodePage
    writeU32(section, dataEntryOff + 12, 0); // Reserved

    // Raw resource payload
    section.set(leaves[i].data, dataOffsets[i]);
  }

  return section;
}

/**
 * Mini x86-64 machine code emitter with RIP-relative fixups for Windows x64 ABI.
 */
class X64StubBuilder {
  private bytes: number[] = [];
  private fixups: { dispOffset: number; nextIpOffset: number; targetRva: number }[] = [];
  private rel32Fixups: { dispOffset: number; nextIpOffset: number; label: string }[] = [];
  private labels = new Map<string, number>();

  emit(...vals: number[]): void {
    for (const v of vals) this.bytes.push(v & 0xff);
  }

  emitU16(val: number): void {
    this.emit(val & 0xff, (val >>> 8) & 0xff);
  }

  emitU32(val: number): void {
    this.emit(val & 0xff, (val >>> 8) & 0xff, (val >>> 16) & 0xff, (val >>> 24) & 0xff);
  }

  label(name: string): void {
    this.labels.set(name, this.bytes.length);
  }

  private emitRipFixup(targetRva: number, trailingImmBytes = 0): void {
    const dispOffset = this.bytes.length;
    this.emitU32(0);
    const nextIpOffset = dispOffset + 4 + trailingImmBytes;
    this.fixups.push({ dispOffset, nextIpOffset, targetRva });
  }

  // call qword ptr [rip + disp32]
  callIndirect(iatRva: number): void {
    this.emit(0xff, 0x15);
    this.emitRipFixup(iatRva);
  }

  // lea reg64, [rip + disp32]
  leaRip(reg: 'rax' | 'rcx' | 'rdx' | 'rsi' | 'rdi' | 'r9', targetRva: number): void {
    const map: Record<typeof reg, [number, number, number]> = {
      rax: [0x48, 0x8d, 0x05],
      rcx: [0x48, 0x8d, 0x0d],
      rdx: [0x48, 0x8d, 0x15],
      rsi: [0x48, 0x8d, 0x35],
      rdi: [0x48, 0x8d, 0x3d],
      r9: [0x4c, 0x8d, 0x0d],
    };
    const [rex, op, modrm] = map[reg];
    this.emit(rex, op, modrm);
    this.emitRipFixup(targetRva);
  }

  // mov dword ptr [rip + disp32], imm32
  movMemRipDword(targetRva: number, imm32: number): void {
    this.emit(0xc7, 0x05);
    this.emitRipFixup(targetRva, 4);
    this.emitU32(imm32);
  }

  // mov word ptr [rip + disp32], imm16
  movMemRipWord(targetRva: number, imm16: number): void {
    this.emit(0x66, 0xc7, 0x05);
    this.emitRipFixup(targetRva, 2);
    this.emitU16(imm16);
  }

  // mov qword ptr [rsp + disp8], imm32 (sign-extended)
  movRspQwordImm(disp8: number, imm32: number): void {
    this.emit(0x48, 0xc7, 0x44, 0x24, disp8);
    this.emitU32(imm32);
  }

  // mov qword ptr [rsp + disp8], rax
  movRspQwordRax(disp8: number): void {
    this.emit(0x48, 0x89, 0x44, 0x24, disp8);
  }

  // jz/je rel32 (near conditional branch: 0F 84 disp32)
  jz(labelName: string): void {
    this.emit(0x0f, 0x84);
    const dispOffset = this.bytes.length;
    this.emitU32(0);
    this.rel32Fixups.push({ dispOffset, nextIpOffset: dispOffset + 4, label: labelName });
  }

  // Copy NUL-terminated ASCII string from [rsi] to [rdi], leaving rdi pointing at NUL
  emitStrAppendLoop(): void {
    // lodsb; test al, al; jz +3; stosb; jmp -8
    this.emit(0xac, 0x84, 0xc0, 0x74, 0x03, 0xaa, 0xeb, 0xf8);
  }

  finalize(textRva: number): Uint8Array {
    const out = new Uint8Array(this.bytes);
    for (const f of this.fixups) {
      const disp = f.targetRva - (textRva + f.nextIpOffset);
      writeI32(out, f.dispOffset, disp);
    }
    for (const j of this.rel32Fixups) {
      const targetOff = this.labels.get(j.label);
      if (targetOff === undefined) {
        throw new Error(`Missing x64 label: ${j.label}`);
      }
      const delta = targetOff - j.nextIpOffset;
      writeI32(out, j.dispOffset, delta);
    }
    return out;
  }
}

/**
 * Generates a real, single-file native 64-bit Windows GUI PE32+ executable (`KexoSetup-v2.0.0.exe`).
 */
export function buildWindowsSetupExe(cfg: WinPeSetupConfig): Uint8Array {
  const versionSafe = cfg.version.replace(/[^0-9A-Za-z._-]/g, '') || '2.0.0';
  const scriptFileName = `KexoSetup_v${versionSafe}.ps1`;
  const cmdPrefix =
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File "';

  // Prefix UTF-8 BOM so Windows PowerShell 5.1 parses UTF-8 punctuation cleanly
  const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf]);
  const scriptPayload = concatBytes([utf8Bom, new TextEncoder().encode(cfg.scriptPayloadUtf8)]);

  // Imports from kernel32.dll (all standard Windows x64 kernel APIs)
  const importNames = [
    'GetTempPathA',
    'CreateFileA',
    'WriteFile',
    'CloseHandle',
    'CreateProcessA',
    'ExitProcess',
  ] as const;

  // Section 1: .text (RVA = 0x1000, VirtualSize <= 0x1000)
  const textRva = 0x1000;

  // Section 2: .rdata (RVA = 0x2000)
  // Layout of .rdata:
  //   [0x000] IAT (7 * 8 = 56 bytes, null-terminated)
  //   [0x038] ILT / OriginalFirstThunk (7 * 8 = 56 bytes, null-terminated)
  //   [0x070] Import Descriptor Array (2 * 20 = 40 bytes, null-terminated)
  //   [0x098] DLL Name ("kernel32.dll\0", 13 bytes -> aligned to 0x0A8)
  //   [0x0A8] Hint/Name entries for each import
  //   [...]   Strings: scriptFileName, cmdPrefix, scriptPayload (aligned)
  const rdataRva = 0x2000;
  const iatOff = 0x000;
  const iltOff = iatOff + (importNames.length + 1) * 8; // 0x038
  const importDescOff = iltOff + (importNames.length + 1) * 8; // 0x070
  const importDescSize = 40; // 1 descriptor + 1 null descriptor
  const dllNameOff = importDescOff + importDescSize; // 0x098
  const dllNameBytes = encodeAscii('kernel32.dll', true);

  let rdataCursor = alignUp(dllNameOff + dllNameBytes.length, 2);
  const hintNameOffsets: number[] = [];
  const hintNameChunks: { off: number; bytes: Uint8Array }[] = [];
  for (const fn of importNames) {
    const fnAscii = encodeAscii(fn, true);
    const entry = new Uint8Array(2 + fnAscii.length);
    entry.set(fnAscii, 2);
    hintNameOffsets.push(rdataCursor);
    hintNameChunks.push({ off: rdataCursor, bytes: entry });
    rdataCursor = alignUp(rdataCursor + entry.length, 2);
  }

  rdataCursor = alignUp(rdataCursor, 8);
  const scriptFileNameOff = rdataCursor;
  const scriptFileNameBytes = encodeAscii(scriptFileName, true);
  rdataCursor = alignUp(rdataCursor + scriptFileNameBytes.length, 8);

  const cmdPrefixOff = rdataCursor;
  const cmdPrefixBytes = encodeAscii(cmdPrefix, true);
  rdataCursor = alignUp(rdataCursor + cmdPrefixBytes.length, 16);

  const payloadOff = rdataCursor;
  rdataCursor += scriptPayload.length;

  const rdataRaw = new Uint8Array(alignUp(rdataCursor, FILE_ALIGNMENT));
  const rdataVirtualSize = rdataCursor;

  // Populate IAT & ILT
  for (let i = 0; i < importNames.length; i += 1) {
    const hintRva = rdataRva + hintNameOffsets[i];
    writeU64(rdataRaw, iatOff + i * 8, hintRva, 0);
    writeU64(rdataRaw, iltOff + i * 8, hintRva, 0);
  }
  // Populate IMAGE_IMPORT_DESCRIPTOR
  writeU32(rdataRaw, importDescOff + 0, rdataRva + iltOff); // OriginalFirstThunk
  writeU32(rdataRaw, importDescOff + 4, 0); // TimeDateStamp
  writeU32(rdataRaw, importDescOff + 8, 0); // ForwarderChain
  writeU32(rdataRaw, importDescOff + 12, rdataRva + dllNameOff); // Name
  writeU32(rdataRaw, importDescOff + 16, rdataRva + iatOff); // FirstThunk

  rdataRaw.set(dllNameBytes, dllNameOff);
  for (const h of hintNameChunks) {
    rdataRaw.set(h.bytes, h.off);
  }
  rdataRaw.set(scriptFileNameBytes, scriptFileNameOff);
  rdataRaw.set(cmdPrefixBytes, cmdPrefixOff);
  rdataRaw.set(scriptPayload, payloadOff);

  // Section 3: .data (writable runtime buffers, RVA aligned after .rdata)
  const dataRva = alignUp(rdataRva + rdataVirtualSize, SECTION_ALIGNMENT);
  const tempPathBufOff = 0x000; // 512 bytes
  const cmdLineBufOff = 0x200; // 1024 bytes
  const startupInfoOff = 0x600; // 104 bytes (STARTUPINFOA x64)
  const processInfoOff = 0x680; // 24 bytes (PROCESS_INFORMATION x64)
  const bytesWrittenOff = 0x6a0; // 8 bytes
  const dataVirtualSize = 0x700;
  const dataRaw = new Uint8Array(alignUp(dataVirtualSize, FILE_ALIGNMENT));

  // Section 4: .rsrc (icon + version info + manifest, RVA aligned after .data)
  const rsrcRva = alignUp(dataRva + dataVirtualSize, SECTION_ALIGNMENT);
  const versionInfoBytes = buildVersionInfoResource(cfg);
  const manifestBytes = buildApplicationManifestXml(cfg);
  const rsrcPayload = buildResourceSection(
    rsrcRva,
    versionInfoBytes,
    manifestBytes,
    cfg.iconPngBytes,
    cfg.iconDimension ?? 192
  );
  const rsrcVirtualSize = rsrcPayload.length;
  const rsrcRaw = new Uint8Array(alignUp(rsrcVirtualSize, FILE_ALIGNMENT));
  rsrcRaw.set(rsrcPayload, 0);

  // IAT RVAs
  const iatGetTempPathA = rdataRva + iatOff + 0 * 8;
  const iatCreateFileA = rdataRva + iatOff + 1 * 8;
  const iatWriteFile = rdataRva + iatOff + 2 * 8;
  const iatCloseHandle = rdataRva + iatOff + 3 * 8;
  const iatCreateProcessA = rdataRva + iatOff + 4 * 8;
  const iatExitProcess = rdataRva + iatOff + 5 * 8;

  // Assemble .text x86-64 Windows GUI entry stub
  const asm = new X64StubBuilder();

  // Align stack to 16 bytes + reserve shadow space (0x20) + 6 stack args (0x30) + slack
  // On entry RSP % 16 == 8; sub rsp, 0x68 -> RSP % 16 == 0.
  asm.emit(0x48, 0x83, 0xec, 0x68); // sub rsp, 0x68
  asm.emit(0xfc); // cld

  // 1. GetTempPathA(440, &tempPathBuf)
  asm.emit(0xb9);
  asm.emitU32(440); // mov ecx, 440
  asm.leaRip('rdx', dataRva + tempPathBufOff);
  asm.callIndirect(iatGetTempPathA);
  asm.emit(0x85, 0xc0); // test eax, eax
  asm.jz('fail');

  // 2. Append scriptFileName to tempPathBuf + rax
  asm.leaRip('rdi', dataRva + tempPathBufOff);
  asm.emit(0x48, 0x01, 0xc7); // add rdi, rax
  asm.leaRip('rsi', rdataRva + scriptFileNameOff);
  asm.emit(0xb9);
  asm.emitU32(scriptFileNameBytes.length); // mov ecx, filenameLen (includes NUL)
  asm.emit(0xf3, 0xa4); // rep movsb

  // 3. CreateFileA(&tempPathBuf, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL)
  asm.leaRip('rcx', dataRva + tempPathBufOff);
  asm.emit(0xba);
  asm.emitU32(0x40000000); // mov edx, GENERIC_WRITE
  asm.emit(0x45, 0x31, 0xc0); // xor r8d, r8d
  asm.emit(0x45, 0x31, 0xc9); // xor r9d, r9d
  asm.movRspQwordImm(0x20, 2); // CREATE_ALWAYS
  asm.movRspQwordImm(0x28, 0x80); // FILE_ATTRIBUTE_NORMAL
  asm.movRspQwordImm(0x30, 0); // hTemplateFile = NULL
  asm.callIndirect(iatCreateFileA);
  asm.emit(0x49, 0x89, 0xc4); // mov r12, rax
  asm.emit(0x49, 0x83, 0xfc, 0xff); // cmp r12, -1
  asm.jz('fail');

  // 4. WriteFile(r12, &scriptPayload, scriptPayload.length, &bytesWritten, NULL)
  asm.emit(0x4c, 0x89, 0xe1); // mov rcx, r12
  asm.leaRip('rdx', rdataRva + payloadOff);
  asm.emit(0x41, 0xb8);
  asm.emitU32(scriptPayload.length); // mov r8d, payloadLen
  asm.leaRip('r9', dataRva + bytesWrittenOff);
  asm.movRspQwordImm(0x20, 0); // lpOverlapped = NULL
  asm.callIndirect(iatWriteFile);

  // 5. CloseHandle(r12)
  asm.emit(0x4c, 0x89, 0xe1); // mov rcx, r12
  asm.callIndirect(iatCloseHandle);

  // 6. Build command line: cmdPrefix + tempPathBuf + '"' + '\0'
  asm.leaRip('rdi', dataRva + cmdLineBufOff);
  asm.leaRip('rsi', rdataRva + cmdPrefixOff);
  asm.emitStrAppendLoop();
  asm.leaRip('rsi', dataRva + tempPathBufOff);
  asm.emitStrAppendLoop();
  // Write closing quote '"' (0x22) and NUL (0x00)
  asm.emit(0x66, 0xc7, 0x07, 0x22, 0x00); // mov word ptr [rdi], 0x0022

  // 7. Initialize STARTUPINFOA: cb = 104, dwFlags = STARTF_USESHOWWINDOW (1), wShowWindow = SW_HIDE (0)
  asm.movMemRipDword(dataRva + startupInfoOff, 104);
  asm.movMemRipDword(dataRva + startupInfoOff + 60, 1);
  asm.movMemRipWord(dataRva + startupInfoOff + 64, 0);

  // 8. CreateProcessA(NULL, &cmdLineBuf, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, NULL, &si, &pi)
  asm.emit(0x31, 0xc9); // xor ecx, ecx
  asm.leaRip('rdx', dataRva + cmdLineBufOff);
  asm.emit(0x45, 0x31, 0xc0); // xor r8d, r8d
  asm.emit(0x45, 0x31, 0xc9); // xor r9d, r9d
  asm.movRspQwordImm(0x20, 0); // bInheritHandles = FALSE
  asm.movRspQwordImm(0x28, 0x08000000); // CREATE_NO_WINDOW
  asm.movRspQwordImm(0x30, 0); // lpEnvironment = NULL
  asm.movRspQwordImm(0x38, 0); // lpCurrentDirectory = NULL
  asm.leaRip('rax', dataRva + startupInfoOff);
  asm.movRspQwordRax(0x40); // lpStartupInfo
  asm.leaRip('rax', dataRva + processInfoOff);
  asm.movRspQwordRax(0x48); // lpProcessInformation
  asm.callIndirect(iatCreateProcessA);

  // 9. ExitProcess(0)
  asm.emit(0x31, 0xc9); // xor ecx, ecx
  asm.callIndirect(iatExitProcess);

  asm.label('fail');
  asm.emit(0xb9);
  asm.emitU32(1); // mov ecx, 1
  asm.callIndirect(iatExitProcess);

  const textCode = asm.finalize(textRva);
  const textVirtualSize = textCode.length;
  const textRaw = new Uint8Array(alignUp(textVirtualSize, FILE_ALIGNMENT));
  textRaw.set(textCode, 0);

  // File offsets
  const sizeOfHeaders = 0x0400; // 1024 bytes
  const textFileOff = sizeOfHeaders;
  const rdataFileOff = textFileOff + textRaw.length;
  const dataFileOff = rdataFileOff + rdataRaw.length;
  const rsrcFileOff = dataFileOff + dataRaw.length;
  const totalFileSize = rsrcFileOff + rsrcRaw.length;

  const sizeOfImage = alignUp(rsrcRva + rsrcVirtualSize, SECTION_ALIGNMENT);

  const pe = new Uint8Array(totalFileSize);

  // ---- 1. DOS Header (0x00 .. 0x7F) ----
  pe[0] = 0x4d; // 'M'
  pe[1] = 0x5a; // 'Z'
  writeU16(pe, 0x02, 0x0090); // e_cblp
  writeU16(pe, 0x04, 0x0003); // e_cp
  writeU16(pe, 0x08, 0x0004); // e_cparhdr
  writeU16(pe, 0x0c, 0xffff); // e_maxalloc
  writeU16(pe, 0x10, 0x00b8); // e_sp
  writeU16(pe, 0x18, 0x0040); // e_lfarlc
  writeU32(pe, 0x3c, 0x00000080); // e_lfanew -> PE header at 0x80

  // Classic 16-bit DOS stub ("This program cannot be run in DOS mode.")
  const dosStub = new Uint8Array([
    0x0e, 0x1f, 0xba, 0x0e, 0x00, 0xb4, 0x09, 0xcd, 0x21, 0xb8, 0x01, 0x4c, 0xcd, 0x21,
  ]);
  pe.set(dosStub, 0x40);
  pe.set(encodeAscii('This program cannot be run in DOS mode.\r\n$', false), 0x4e);

  // ---- 2. PE Signature & COFF File Header (at 0x80) ----
  const peOff = 0x80;
  pe[peOff + 0] = 0x50; // 'P'
  pe[peOff + 1] = 0x45; // 'E'
  pe[peOff + 2] = 0x00;
  pe[peOff + 3] = 0x00;

  const coffOff = peOff + 4; // 0x84
  writeU16(pe, coffOff + 0, 0x8664); // Machine: IMAGE_FILE_MACHINE_AMD64
  writeU16(pe, coffOff + 2, 4); // NumberOfSections (.text, .rdata, .data, .rsrc)
  writeU32(pe, coffOff + 4, Math.floor(Date.now() / 1000)); // TimeDateStamp
  writeU32(pe, coffOff + 8, 0); // PointerToSymbolTable
  writeU32(pe, coffOff + 12, 0); // NumberOfSymbols
  writeU16(pe, coffOff + 16, 0x00f0); // SizeOfOptionalHeader (240 for PE32+)
  writeU16(pe, coffOff + 18, 0x0022); // IMAGE_FILE_EXECUTABLE_IMAGE | LARGE_ADDRESS_AWARE

  // ---- 3. Optional Header PE32+ (at 0x98, 240 bytes) ----
  const optOff = coffOff + 20; // 0x98
  writeU16(pe, optOff + 0, 0x020b); // Magic: PE32+
  pe[optOff + 2] = 14; // MajorLinkerVersion
  pe[optOff + 3] = 0; // MinorLinkerVersion
  writeU32(pe, optOff + 4, textRaw.length); // SizeOfCode
  writeU32(pe, optOff + 8, rdataRaw.length + dataRaw.length + rsrcRaw.length); // SizeOfInitializedData
  writeU32(pe, optOff + 12, 0); // SizeOfUninitializedData
  writeU32(pe, optOff + 16, textRva); // AddressOfEntryPoint
  writeU32(pe, optOff + 20, textRva); // BaseOfCode
  writeU64(pe, optOff + 24, IMAGE_BASE_LOW, IMAGE_BASE_HIGH); // ImageBase
  writeU32(pe, optOff + 32, SECTION_ALIGNMENT);
  writeU32(pe, optOff + 36, FILE_ALIGNMENT);
  writeU16(pe, optOff + 40, 6); // MajorOperatingSystemVersion
  writeU16(pe, optOff + 42, 0);
  writeU16(pe, optOff + 44, 0); // MajorImageVersion
  writeU16(pe, optOff + 46, 0);
  writeU16(pe, optOff + 48, 6); // MajorSubsystemVersion
  writeU16(pe, optOff + 50, 0);
  writeU32(pe, optOff + 52, 0); // Win32VersionValue
  writeU32(pe, optOff + 56, sizeOfImage);
  writeU32(pe, optOff + 60, sizeOfHeaders);
  writeU32(pe, optOff + 64, 0); // CheckSum
  writeU16(pe, optOff + 68, 2); // Subsystem: IMAGE_SUBSYSTEM_WINDOWS_GUI
  writeU16(pe, optOff + 70, 0x8160); // HIGH_ENTROPY_VA | DYNAMIC_BASE | NX_COMPAT | TERMINAL_SERVER_AWARE
  writeU64(pe, optOff + 72, 0x00100000, 0); // SizeOfStackReserve (1 MB)
  writeU64(pe, optOff + 80, 0x00010000, 0); // SizeOfStackCommit (64 KB)
  writeU64(pe, optOff + 88, 0x00100000, 0); // SizeOfHeapReserve (1 MB)
  writeU64(pe, optOff + 96, 0x00010000, 0); // SizeOfHeapCommit (64 KB)
  writeU32(pe, optOff + 104, 0); // LoaderFlags
  writeU32(pe, optOff + 108, 16); // NumberOfRvaAndSizes

  // Data Directories (starts at optOff + 112 = 0x108, each 8 bytes: RVA + Size)
  const dirOff = optOff + 112;
  // [1] Import Table
  writeU32(pe, dirOff + 1 * 8, rdataRva + importDescOff);
  writeU32(pe, dirOff + 1 * 8 + 4, importDescSize);
  // [2] Resource Table
  writeU32(pe, dirOff + 2 * 8, rsrcRva);
  writeU32(pe, dirOff + 2 * 8 + 4, rsrcVirtualSize);
  // [12] IAT
  writeU32(pe, dirOff + 12 * 8, rdataRva + iatOff);
  writeU32(pe, dirOff + 12 * 8 + 4, (importNames.length + 1) * 8);

  // ---- 4. Section Headers (4 * 40 bytes starting at optOff + 240 = 0x188) ----
  const writeSectionHeader = (
    index: number,
    name: string,
    virtualSize: number,
    virtualAddr: number,
    rawSize: number,
    rawPtr: number,
    characteristics: number
  ) => {
    const off = optOff + 240 + index * 40;
    const nameBytes = encodeAscii(name.slice(0, 8), false);
    pe.set(nameBytes, off);
    writeU32(pe, off + 8, virtualSize);
    writeU32(pe, off + 12, virtualAddr);
    writeU32(pe, off + 16, rawSize);
    writeU32(pe, off + 20, rawPtr);
    writeU32(pe, off + 36, characteristics);
  };

  // .text: CODE | EXECUTE | READ
  writeSectionHeader(0, '.text', textVirtualSize, textRva, textRaw.length, textFileOff, 0x60000020);
  // .rdata: INITIALIZED_DATA | READ
  writeSectionHeader(1, '.rdata', rdataVirtualSize, rdataRva, rdataRaw.length, rdataFileOff, 0x40000040);
  // .data: INITIALIZED_DATA | READ | WRITE
  writeSectionHeader(2, '.data', dataVirtualSize, dataRva, dataRaw.length, dataFileOff, 0xc0000040);
  // .rsrc: INITIALIZED_DATA | READ
  writeSectionHeader(3, '.rsrc', rsrcVirtualSize, rsrcRva, rsrcRaw.length, rsrcFileOff, 0x40000040);

  // ---- 5. Copy section bodies ----
  pe.set(textRaw, textFileOff);
  pe.set(rdataRaw, rdataFileOff);
  pe.set(dataRaw, dataFileOff);
  pe.set(rsrcRaw, rsrcFileOff);

  // ---- 6. Write authentic Microsoft PE Optional Header CheckSum ----
  const checksumFieldOffset = optOff + 64; // 0xD8
  writeU32(pe, checksumFieldOffset, computePeChecksum(pe, checksumFieldOffset));

  return pe;
}
