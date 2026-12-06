export interface ScoreToken {
  raw: number | null;
  mark: string;
}

export function parseScoreTable(text: string): string[][] {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
  const rows = lines.map(splitScoreLine);
  if (rows.length > 1 && rows[0].every((cell) => !isNumeric(cell)) && rows.slice(1).some((row) => row.some(isNumeric))) {
    rows.shift();
  }
  return rows;
}

export function scoreToken(value: string): ScoreToken {
  const trimmed = value.trim();
  if (!trimmed) return { raw: null, mark: '' };
  const parsed = Number(trimmed);
  if (Number.isFinite(parsed) && parsed >= 0) return { raw: Math.round(parsed * 100) / 100, mark: '' };
  return { raw: null, mark: trimmed };
}

export function scoreGridText(rows: string[][]): string {
  return rows.map((row) => row.join('\t')).join('\n');
}

export async function writeClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}

function splitScoreLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((cell) => cell.trim());
  if (line.includes(',')) return splitCsvLine(line);
  return [line.trim()];
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted) {
      if (character === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else quoted = false;
      } else current += character;
    } else if (character === '"') quoted = true;
    else if (character === ',') {
      cells.push(current.trim());
      current = '';
    } else current += character;
  }
  cells.push(current.trim());
  return cells;
}

function isNumeric(value: string): boolean {
  const trimmed = value.trim();
  return trimmed !== '' && Number.isFinite(Number(trimmed));
}
