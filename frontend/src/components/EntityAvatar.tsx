import { Bot, User } from 'lucide-react';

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
  online?: boolean;
  size?: 'sm' | 'md';
}

export function EntityAvatar({
  id,
  name,
  human = false,
  online,
  size = 'sm',
}: EntityAvatarProps) {
  const hash = Array.from(id).reduce((value, char) => value + char.charCodeAt(0), 0);
  const tone = human ? AVATAR_TONES[0] : AVATAR_TONES[hash % AVATAR_TONES.length];
  const dimensions = size === 'md' ? 'h-10 w-10' : 'h-8 w-8';
  const iconSize = size === 'md' ? 'h-5 w-5' : 'h-4 w-4';

  return (
    <div
      role="img"
      aria-label={name}
      className={`relative mt-0.5 flex shrink-0 items-center justify-center rounded-full text-white ${dimensions} ${tone}`}
    >
      {human ? <User className={iconSize} /> : <Bot className={iconSize} />}
      {online !== undefined && (
        <span
          className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
            online ? 'bg-emerald-400' : 'bg-slate-400'
          }`}
        />
      )}
    </div>
  );
}
