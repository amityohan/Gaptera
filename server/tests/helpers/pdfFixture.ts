function escapePdfLiteralText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildPageContentStream(lines: string[]): string {
  const nonEmptyExists = lines.some((line) => line.length > 0);
  if (!nonEmptyExists) {
    return '';
  }

  const commands: string[] = ['BT', '/F1 12 Tf', '72 720 Td'];
  let pendingStepY = 0;

  for (const line of lines) {
    if (line.length === 0) {
      pendingStepY -= 24;
      continue;
    }
    if (pendingStepY !== 0) {
      commands.push(`0 ${pendingStepY} Td`);
    }
    commands.push(`(${escapePdfLiteralText(line)}) Tj`);
    pendingStepY = -16;
  }

  commands.push('ET');
  return commands.join('\n');
}

/**
 * Generates a deterministic, valid PDF 1.4 buffer with Helvetica Type1 text
 * and an exact cross-reference table. Pass "" for an empty/no-text page.
 */
export function buildSimplePdf(pages: Array<string | string[]>): Buffer {
  const normalizedPages = pages.length > 0 ? pages : [''];
  const objects: string[] = [];

  const pageObjectIds: number[] = [];
  for (let index = 0; index < normalizedPages.length; index++) {
    pageObjectIds.push(4 + index * 2);
  }

  // 1: Catalog
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  // 2: Pages root
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] /Count ${normalizedPages.length} >>\nendobj\n`,
  );
  // 3: Standard Type1 Font
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  );

  // 4..N: Page + Content stream pairs
  for (let index = 0; index < normalizedPages.length; index++) {
    const pageObjId = 4 + index * 2;
    const contentObjId = pageObjId + 1;
    const pageInput = normalizedPages[index];
    const lines = Array.isArray(pageInput) ? pageInput : pageInput.split('\n');
    const stream = buildPageContentStream(lines);
    const streamLength = Buffer.byteLength(stream, 'latin1');

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${streamLength} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  }

  const header = '%PDF-1.4\n';
  const parts: string[] = [header];
  const offsets: number[] = [0];
  let byteOffset = Buffer.byteLength(header, 'latin1');

  for (const obj of objects) {
    offsets.push(byteOffset);
    parts.push(obj);
    byteOffset += Buffer.byteLength(obj, 'latin1');
  }

  const xrefStart = byteOffset;
  const xrefLines: string[] = [`xref\n0 ${objects.length + 1}\n`];
  xrefLines.push('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  parts.push(...xrefLines);
  parts.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  );

  return Buffer.from(parts.join(''), 'latin1');
}
