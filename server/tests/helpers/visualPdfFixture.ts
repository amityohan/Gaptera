export type SyntheticVisualPageSpec =
  | {
      kind: 'embedded_image';
      caption?: string;
      imgWidth?: number;
      imgHeight?: number;
      rgbFill?: [number, number, number];
      drawBox?: [number, number, number, number]; // x, y, w, h in PDF pt
    }
  | {
      kind: 'vector_diagram';
      caption?: string;
      bodyText?: string;
    }
  | {
      kind: 'text_only';
      lines: string[];
    }
  | {
      kind: 'dense_vector_fallback';
      caption?: string;
    };

function escapePdfText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildRgbImageStream(
  width: number,
  height: number,
  rgbFill: [number, number, number],
): Buffer {
  const bytes = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const offset = i * 3;
    bytes[offset] = (rgbFill[0] + (i % 17)) % 256;
    bytes[offset + 1] = rgbFill[1];
    bytes[offset + 2] = rgbFill[2];
  }
  return bytes;
}

/**
 * Generates deterministic, self-contained valid PDF 1.4 documents exercising:
 * - Embedded DeviceRGB XObject raster images
 * - Multi-primitive vector diagram paths
 * - Pure prose text pages
 * - Dense vector low-text pages triggering full_page_fallback
 */
export function buildSyntheticVisualPdf(
  pages: SyntheticVisualPageSpec[],
): Buffer {
  const specs = pages.length > 0 ? pages : [{ kind: 'text_only' as const, lines: ['Empty'] }];

  // Object numbering:
  // 1 = Catalog, 2 = Pages, 3 = Font
  const objects: Buffer[] = [];
  const pageObjectIds: number[] = [];
  let nextObjId = 4;

  const pageEntries: Array<{
    pageObjId: number;
    contentObjId: number;
    imageObjId?: number;
    streamBuf: Buffer;
    imageBuf?: Buffer;
    imgWidth?: number;
    imgHeight?: number;
  }> = [];

  for (const spec of specs) {
    const pageObjId = nextObjId++;
    const contentObjId = nextObjId++;
    pageObjectIds.push(pageObjId);

    if (spec.kind === 'embedded_image') {
      const imageObjId = nextObjId++;
      const imgWidth = spec.imgWidth ?? 80;
      const imgHeight = spec.imgHeight ?? 60;
      const rgbFill = spec.rgbFill ?? [40, 110, 210];
      const [dx, dy, dw, dh] = spec.drawBox ?? [120, 460, 240, 180];
      const imageBuf = buildRgbImageStream(imgWidth, imgHeight, rgbFill);

      const cmds = [
        `q ${dw} 0 0 ${dh} ${dx} ${dy} cm /Im1 Do Q`,
        ...(spec.caption
          ? [
              `BT /F1 12 Tf 120 ${Math.max(40, dy - 22)} Td (${escapePdfText(spec.caption)}) Tj ET`,
            ]
          : []),
      ].join('\n');

      pageEntries.push({
        pageObjId,
        contentObjId,
        imageObjId,
        streamBuf: Buffer.from(cmds, 'latin1'),
        imageBuf,
        imgWidth,
        imgHeight,
      });
    } else if (spec.kind === 'vector_diagram') {
      const cmds = [
        'q',
        '1.5 w',
        // Outer flowchart boxes + connecting lines + triangle arrows
        '100 440 120 70 re',
        '280 440 120 70 re',
        '190 320 120 70 re',
        '220 475 m 280 475 l',
        '250 440 m 250 390 l',
        '160 440 m 220 390 l',
        '340 440 m 280 390 l',
        'S',
        'Q',
        ...(spec.caption
          ? [`BT /F1 12 Tf 100 296 Td (${escapePdfText(spec.caption)}) Tj ET`]
          : []),
        ...(spec.bodyText
          ? [`BT /F1 12 Tf 72 720 Td (${escapePdfText(spec.bodyText)}) Tj ET`]
          : []),
      ].join('\n');

      pageEntries.push({
        pageObjId,
        contentObjId,
        streamBuf: Buffer.from(cmds, 'latin1'),
      });
    } else if (spec.kind === 'dense_vector_fallback') {
      // Draw 30+ grid strokes across nearly the whole page (>75% coverage) with < 20 chars text
      const lines: string[] = ['q', '1 w'];
      for (let i = 0; i < 16; i++) {
        const y = 100 + i * 38;
        lines.push(`40 ${y} m 570 ${y} l`);
        const x = 40 + i * 33;
        lines.push(`${x} 100 m ${x} 700 l`);
      }
      lines.push('S', 'Q');
      if (spec.caption) {
        lines.push(`BT /F1 10 Tf 40 72 Td (${escapePdfText(spec.caption)}) Tj ET`);
      }
      pageEntries.push({
        pageObjId,
        contentObjId,
        streamBuf: Buffer.from(lines.join('\n'), 'latin1'),
      });
    } else {
      const cmds = ['BT', '/F1 12 Tf', '72 720 Td'];
      spec.lines.forEach((line, idx) => {
        if (idx > 0) cmds.push('0 -18 Td');
        cmds.push(`(${escapePdfText(line)}) Tj`);
      });
      cmds.push('ET');
      pageEntries.push({
        pageObjId,
        contentObjId,
        streamBuf: Buffer.from(cmds.join('\n'), 'latin1'),
      });
    }
  }

  objects.push(
    Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', 'latin1'),
  );
  objects.push(
    Buffer.from(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageEntries.length} >>\nendobj\n`,
      'latin1',
    ),
  );
  objects.push(
    Buffer.from(
      '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
      'latin1',
    ),
  );

  for (const entry of pageEntries) {
    const xObjResource = entry.imageObjId
      ? ` /XObject << /Im1 ${entry.imageObjId} 0 R >>`
      : '';
    objects.push(
      Buffer.from(
        `${entry.pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >>${xObjResource} >> /Contents ${entry.contentObjId} 0 R >>\nendobj\n`,
        'latin1',
      ),
    );
    objects.push(
      Buffer.concat([
        Buffer.from(
          `${entry.contentObjId} 0 obj\n<< /Length ${entry.streamBuf.length} >>\nstream\n`,
          'latin1',
        ),
        entry.streamBuf,
        Buffer.from('\nendstream\nendobj\n', 'latin1'),
      ]),
    );
    if (entry.imageObjId && entry.imageBuf && entry.imgWidth && entry.imgHeight) {
      objects.push(
        Buffer.concat([
          Buffer.from(
            `${entry.imageObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${entry.imgWidth} /Height ${entry.imgHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${entry.imageBuf.length} >>\nstream\n`,
            'latin1',
          ),
          entry.imageBuf,
          Buffer.from('\nendstream\nendobj\n', 'latin1'),
        ]),
      );
    }
  }

  const header = Buffer.from('%PDF-1.4\n', 'latin1');
  const chunks: Buffer[] = [header];
  const offsets: number[] = [0];
  let byteOffset = header.length;

  for (const objBuf of objects) {
    offsets.push(byteOffset);
    chunks.push(objBuf);
    byteOffset += objBuf.length;
  }

  const xrefStart = byteOffset;
  const xrefLines = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  ];
  chunks.push(Buffer.from(xrefLines.join(''), 'latin1'));

  return Buffer.concat(chunks);
}
