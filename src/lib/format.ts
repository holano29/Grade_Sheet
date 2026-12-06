export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatGrade(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return round2(value).toFixed(2);
}

export function formatPercent(value: number): string {
  const rounded = round2(value);
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(2)}%`;
}

export function yearSectionLabel(section: { year_level: string; section: string }): string {
  const year = section.year_level.trim();
  const name = section.section.trim();
  if (year && name) return `${year}-${name}`;
  return name || year || 'Section';
}

export function studentLabel(student: {
  last_name: string;
  first_name: string;
  middle_name: string;
}): string {
  const middle = student.middle_name.trim();
  return middle
    ? `${student.last_name}, ${student.first_name} ${middle}`
    : `${student.last_name}, ${student.first_name}`;
}

export function evenPercents(count: number, total = 100): number[] {
  if (count <= 0) return [];
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  let extra = cents - base * count;
  return Array.from({ length: count }, () => {
    const share = base + (extra > 0 ? 1 : 0);
    if (extra > 0) extra -= 1;
    return share / 100;
  });
}

export function uid(): string {
  return crypto.randomUUID();
}

export function todayIso(): string {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addDaysIso(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, (month ?? 1) - 1, day ?? 1);
  date.setDate(date.getDate() + days);
  const nextMonth = String(date.getMonth() + 1).padStart(2, '0');
  const nextDay = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${nextMonth}-${nextDay}`;
}

export function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'grades';
}
