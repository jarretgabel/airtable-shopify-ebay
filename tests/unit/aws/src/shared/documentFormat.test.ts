import test from 'node:test';
import assert from 'node:assert/strict';
import { documentExtension, findDocumentProblem, type DocumentExtension } from '../../../../../aws/src/shared/documentFormat.js';
import { DOCX, PDF, XLSX, oleWith, zipOf } from '../documentFixtures.js';

const REAL: Record<DocumentExtension, Buffer> = {
  pdf: PDF, xlsx: XLSX, docx: DOCX, xls: oleWith('Workbook'), doc: oleWith('WordDocument'), csv: Buffer.from('Brand,Model\r\nMcIntosh,MC275\r\n'), zip: zipOf(['photos/amp.jpg', 'list.xlsx']),
};

test('accepts each document type, and only under its own name', () => {
  for (const [extension, bytes] of Object.entries(REAL)) assert.equal(findDocumentProblem(extension as DocumentExtension, bytes), null, extension);
  for (const [extension, bytes] of [['pdf', XLSX], ['xlsx', DOCX], ['docx', XLSX], ['docx', REAL.zip], ['xls', REAL.doc], ['doc', oleWith('Property')], ['csv', XLSX], ['csv', PDF], ['zip', PDF]] as const) {
    assert.equal(findDocumentProblem(extension, bytes), 'mismatch', extension);
  }
});

test('refuses programs and web pages renamed as documents', () => {
  const program = Buffer.from('MZ\x90\0\x03\0\0\0', 'latin1');
  for (const extension of Object.keys(REAL) as DocumentExtension[]) assert.equal(findDocumentProblem(extension, program), 'mismatch', extension);
  assert.equal(findDocumentProblem('pdf', Buffer.from('<html></html>')), 'mismatch');
  assert.equal(findDocumentProblem('zip', Buffer.concat([program, REAL.zip])), 'mismatch', 'self-extracting');
});

test('refuses zips with programs, scripts, macros or other archives inside', () => {
  for (const name of ['setup.exe', 'a/b/RUN.BAT', 'amp.jpg.js', 'evil.exe. ', 'list.xlsm', 'more.zip', 'Player.app/Contents/Info.plist', 'a\\b.scr']) {
    assert.equal(findDocumentProblem('zip', zipOf(['ok.jpg', name])), 'unsafe', name);
  }
  assert.equal(findDocumentProblem('zip', zipOf(['stereo.com/amp.jpg', 'docs/', 'notes.txt'])), null);
});

test('refuses locked files and Office files with macros', () => {
  assert.equal(findDocumentProblem('zip', zipOf(['a.jpg'], { encrypted: true })), 'locked');
  assert.equal(findDocumentProblem('xlsx', oleWith('EncryptedPackage')), 'locked');
  assert.equal(findDocumentProblem('docx', zipOf(['[Content_Types].xml', 'word/document.xml', 'word/vbaProject.bin'])), 'unsafe');
});

test('refuses empty, cut-off and tampered zips without crashing', () => {
  const zip = zipOf(['a.jpg', 'setup.exe']);
  for (const length of [0, 1, 21, 40, zip.length - 1]) assert.equal(findDocumentProblem('zip', zip.subarray(0, length)), 'mismatch');
  const fewer = Buffer.from(zip);
  fewer.writeUInt16LE(1, zip.length - 12);
  assert.equal(findDocumentProblem('zip', fewer), 'mismatch', 'a count that hides the last file');
  assert.equal(findDocumentProblem('zip', zipOf([])), 'mismatch');
});

test('reads the extension from the end of the name only', () => {
  assert.equal(documentExtension('Gear List.PDF'), 'pdf');
  for (const name of ['list.pdf.exe', 'pdf', 'list.xlsm', 'a.constructor', 'list.']) assert.equal(documentExtension(name), null, name);
});
