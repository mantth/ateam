import { User } from 'lucide-react';
import { RoleIcon } from './RoleIcon';

const AVATAR_TONES = [
  'bg-indigo-600',
  'bg-cyan-600',
  'bg-violet-600',
  'bg-pink-600',
  'bg-orange-600',
  'bg-emerald-600',
];

interface EntityAvatarProps {
  id: string;
  name: string;
  human?: boolean;
  role?: string | null;
  online?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export function EntityAvatar({
  id,
  name,
  human = false,
  role,
  online,
  size = 'sm',
  className = '',
}: EntityAvatarProps) {
  const hash = Array.from(id).reduce((value, char) => value + char.charCodeAt(0), 0);
  const tone = human ? AVATAR_TONES[0] : AVATAR_TONES[hash % AVATAR_TONES.length];
  const dimensions = size === 'md' ? 'h-10 w-10' : size === 'xs' ? 'h-6 w-6' : 'h-8 w-8';
  const iconSize = size === 'md' ? 'h-5 w-5' : size === 'xs' ? 'h-3 w-3' : 'h-4 w-4';
  const dotSize = size === 'xs' ? 'h-2 w-2' : 'h-2.5 w-2.5';

  return (
    <div
      role="img"
      aria-label={name}
      className={`relative flex shrink-0 items-center justify-center rounded-full text-white ${dimensions} ${tone} ${className}`}
    >
      {human ? (
        <User className={iconSize} />
      ) : (
        <RoleIcon role={role} className={iconSize} strokeWidth={2} />
      )}
      {online !== undefined && (
        <span
          className={`absolute -right-0.5 -top-0.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${dotSize} ${
            online ? 'bg-emerald-400' : 'bg-slate-400'
          }`}
        />
      )}
    </div>
  );
}
