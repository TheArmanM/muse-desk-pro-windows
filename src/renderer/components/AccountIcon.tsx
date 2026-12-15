import {
  Bot,
  Briefcase,
  Code,
  FlaskConical,
  GraduationCap,
  Heart,
  PenLine,
  Rocket,
  Shield,
  Sparkles,
  Star,
  User,
  type LucideIcon,
} from 'lucide-react';
import type { Account } from '@shared/schemas';

const ICONS: Record<Account['icon'], LucideIcon> = {
  bot: Bot,
  sparkles: Sparkles,
  briefcase: Briefcase,
  code: Code,
  'pen-line': PenLine,
  'flask-conical': FlaskConical,
  'graduation-cap': GraduationCap,
  heart: Heart,
  rocket: Rocket,
  shield: Shield,
  star: Star,
  user: User,
};

export function AccountIcon(props: {
  icon: Account['icon'];
  color: string;
  size?: number;
}): React.JSX.Element {
  const Icon = ICONS[props.icon];
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-lg text-white"
      style={{
        background: props.color,
        width: (props.size ?? 18) + 14,
        height: (props.size ?? 18) + 14,
      }}
    >
      <Icon size={props.size ?? 18} />
    </span>
  );
}

export const ACCOUNT_ICON_NAMES = Object.keys(ICONS) as Account['icon'][];
