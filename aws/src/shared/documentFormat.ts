// Checks that a seller's document is what its name says. Only names and headers are read; nothing is ever unpacked or opened.
// This is not a virus scan.

export const DOCUMENT_TYPES = {
  pdf: 'application/pdf',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  zip: 'application/zip',
} as const;

export type DocumentExtension = keyof typeof DOCUMENT_TYPES;

export type DocumentProblem = 'mismatch' | 'locked' | 'unsafe';

/** Programs, scripts, shortcuts, disk images and macro files, plus archives, whose own contents we can't list. */
const UNSAFE_ENTRY = /\.(exe|com|scr|pif|msi|msp|msix|dll|cpl|bat|cmd|ps1|vbs|vbe|js|jse|wsf|wsh|hta|lnk|url|reg|jar|chm|sh|command|app|pkg|dmg|iso|img|vhdx?|do[ct]m|xl[st]m|xlam|xlsb|pp[ts]m|zip|rar|7z|gz|tgz|bz2|xz|tar|cab)$/i;
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const LOCAL_FILE_SIGNATURE = 0x04034b50;
const CENTRAL_FILE_SIGNATURE = 0x02014b50;
const ZIP64_END_SIGNATURE = 0x06064b50;
const END_SIGNATURE = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const END_BYTES = 22;
const MAX_COMMENT_BYTES = 0xffff;

export function documentExtension(filename: string): DocumentExtension | null {
  const extension = /\.([a-z]+)$/i.exec(filename)?.[1]?.toLowerCase() ?? '';
  return Object.hasOwn(DOCUMENT_TYPES, extension) ? extension as DocumentExtension : null;
}

interface ZipEntry { name: string; encrypted: boolean }

/** The zip's own list of files, or null when it isn't a complete zip that starts at the first byte. */
function listZipEntries(bytes: Buffer): ZipEntry[] | null {
  if (bytes.length < END_BYTES || bytes.readUInt32LE(0) !== LOCAL_FILE_SIGNATURE) return null;
  const end = bytes.lastIndexOf(END_SIGNATURE, bytes.length - END_BYTES);
  // The comment has to reach exactly the end of the file, so a second, hidden list can't be used instead.
  if (end < bytes.length - END_BYTES - MAX_COMMENT_BYTES || end < 0 || end + END_BYTES + bytes.readUInt16LE(end + 20) !== bytes.length) return null;

  const count = bytes.readUInt16LE(end + 10);
  let offset = bytes.readUInt32LE(end + 16);
  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > end || bytes.readUInt32LE(offset) !== CENTRAL_FILE_SIGNATURE) return null;
    const nameEnd = offset + 46 + bytes.readUInt16LE(offset + 28);
    if (nameEnd > end) return null;
    entries.push({ name: bytes.toString('utf8', offset + 46, nameEnd), encrypted: (bytes.readUInt16LE(offset + 8) & 1) === 1 });
    offset = nameEnd + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
  }
  // Anything left between the last entry and the end record means the list is not the whole story. Some programs add a zip64 record there.
  const complete = offset === end || (offset + 4 <= end && bytes.readUInt32LE(offset) === ZIP64_END_SIGNATURE);
  return entries.length > 0 && complete ? entries : null;
}

/** Windows ignores dots and spaces at the end of a name, and a Mac app is a folder. */
function isUnsafeEntry(name: string): boolean {
  return name.split(/[\\/]/).some((part, index, parts) => {
    const clean = part.replace(/[.\s\0]+$/, '');
    return index < parts.length - 1 ? /\.app$/i.test(clean) : UNSAFE_ENTRY.test(clean);
  });
}

function checkZip(bytes: Buffer): DocumentProblem | null {
  const entries = listZipEntries(bytes);
  if (!entries) return 'mismatch';
  if (entries.some((entry) => entry.encrypted)) return 'locked';
  return entries.some((entry) => isUnsafeEntry(entry.name)) ? 'unsafe' : null;
}

/** Word and Excel files are zips with a fixed layout. */
function checkOffice(bytes: Buffer, folder: 'word/' | 'xl/'): DocumentProblem | null {
  if (isOleWith(bytes, ['EncryptedPackage'])) return 'locked';
  const names = listZipEntries(bytes)?.map((entry) => entry.name) ?? [];
  if (!names.includes('[Content_Types].xml') || !names.some((name) => name.startsWith(folder))) return 'mismatch';
  return names.some((name) => /vbaProject\.bin$/i.test(name)) ? 'unsafe' : null;
}

/** Old Office files share one container, so the kind comes from the stream names inside it. */
function isOleWith(bytes: Buffer, streams: string[]): boolean {
  return bytes.subarray(0, 8).equals(OLE_SIGNATURE) && streams.some((stream) => bytes.includes(Buffer.from(`${stream}\0`, 'utf16le')));
}

function isText(bytes: Buffer): boolean {
  const utf16 = bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff));
  return utf16 || !bytes.some((byte) => byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d);
}

/** Null when the content matches the extension and is safe to keep. */
export function findDocumentProblem(extension: DocumentExtension, bytes: Buffer): DocumentProblem | null {
  switch (extension) {
    case 'pdf': return bytes.subarray(0, 1024).includes('%PDF-') ? null : 'mismatch';
    case 'xlsx': return checkOffice(bytes, 'xl/');
    case 'docx': return checkOffice(bytes, 'word/');
    case 'xls': return isOleWith(bytes, ['Workbook', 'Book']) ? null : 'mismatch';
    case 'doc': return isOleWith(bytes, ['WordDocument']) ? null : 'mismatch';
    case 'csv': return bytes.length > 0 && isText(bytes) && !bytes.subarray(0, 1024).includes('%PDF-') ? null : 'mismatch';
    case 'zip': return checkZip(bytes);
  }
}
