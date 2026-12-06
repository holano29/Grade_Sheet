import {
  Award,
  BookOpen,
  CalendarCheck,
  ClipboardList,
  FlaskConical,
  FolderCheck,
  GraduationCap,
  Heart,
  Layers,
  MessageSquare,
  PenLine,
  Presentation,
  Star,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { categoryIconId } from '../lib/categoryIcons';

const ICONS: Record<string, LucideIcon> = {
  'calendar-check': CalendarCheck,
  heart: Heart,
  'graduation-cap': GraduationCap,
  users: Users,
  'folder-check': FolderCheck,
  'pen-line': PenLine,
  'message-square': MessageSquare,
  presentation: Presentation,
  flask: FlaskConical,
  'book-open': BookOpen,
  clipboard: ClipboardList,
  star: Star,
  award: Award,
  layers: Layers,
};

export function CategoryIcon({ name, title = '', size = 18 }: { name?: string; title?: string; size?: number }) {
  const Icon = ICONS[categoryIconId(name, title)] ?? Layers;
  return <Icon size={size} aria-hidden />;
}
