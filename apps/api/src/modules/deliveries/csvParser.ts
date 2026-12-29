/**
 * Zero-dependency RFC-4180 CSV parser supporting quoted commas, escaped quotes,
 * CRLF/LF line endings, and empty-line skipping.
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);

  return rows;
}

export function parseCsvToObjects(
  csvText: string
): Array<{ rowNumber: number; values: Record<string, string> }> {
  const matrix = parseCsvMatrix(csvText);
  const headers = matrix[0];
  if (!headers || headers.length === 0) return [];

  const results: Array<{ rowNumber: number; values: Record<string, string> }> = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const cells = matrix[r] ?? [];
    const values: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const header = headers[c];
      if (!header) continue;
      const cell = cells[c] ?? '';
      if (cell !== '') {
        values[header] = cell;
      }
    }
    results.push({ rowNumber: r + 1, values });
  }
  return results;
}
