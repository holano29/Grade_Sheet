export const CATEGORY_ICON_OPTIONS = [
  { id: 'calendar-check', label: 'Attendance' },
  { id: 'heart', label: 'Deportment' },
  { id: 'graduation-cap', label: 'Exams' },
  { id: 'users', label: 'Class standing' },
  { id: 'folder-check', label: 'Outputs' },
  { id: 'pen-line', label: 'Written work' },
  { id: 'message-square', label: 'Recitation' },
  { id: 'presentation', label: 'Projects' },
  { id: 'flask', label: 'Laboratory' },
  { id: 'book-open', label: 'Readings' },
  { id: 'clipboard', label: 'Checklist' },
  { id: 'star', label: 'Performance' },
  { id: 'award', label: 'Honors' },
  { id: 'layers', label: 'General' },
] as const;

export function iconForTitle(title: string): string {
  const text = title.toLowerCase();
  if (text.includes('attend')) return 'calendar-check';
  if (text.includes('deport')) return 'heart';
  if (text.includes('exam')) return 'graduation-cap';
  if (text.includes('standing') || text.includes('class')) return 'users';
  if (text.includes('summative') || text.includes('output')) return 'folder-check';
  if (text.includes('quiz') || text.includes('written') || text.includes('seat')) return 'pen-line';
  if (text.includes('recit')) return 'message-square';
  if (text.includes('project')) return 'presentation';
  if (text.includes('lab')) return 'flask';
  if (text.includes('read')) return 'book-open';
  return 'layers';
}

export function categoryIconId(icon: string | undefined, title: string): string {
  if (icon && CATEGORY_ICON_OPTIONS.some((option) => option.id === icon)) return icon;
  return iconForTitle(title);
}
