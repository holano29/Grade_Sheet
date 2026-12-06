import type { ReactNode } from 'react';
import { formatGrade } from '../lib/format';

export function equivalentTone(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'tone-empty';
  if (value >= 90) return 'tone-high';
  if (value >= 85) return 'tone-good';
  if (value >= 80) return 'tone-mid';
  if (value >= 75) return 'tone-watch';
  return 'tone-low';
}

export function EquivalentValue({ value, children }: { value: number | null | undefined; children?: ReactNode }) {
  return (
    <span className={`inline-block font-semibold tabular ${equivalentTone(value)}`}>
      {children ?? formatGrade(value ?? null)}
    </span>
  );
}
