import React from 'react';

export interface AvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
  role?: 'owner' | 'editor' | 'viewer';
  className?: string;
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  size = 'md',
  role,
  className = '',
}) => {
  const initials = name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const sizes = {
    sm: 'w-6 h-6 text-[10px]',
    md: 'w-8 h-8 text-xs',
    lg: 'w-10 h-10 text-sm',
  };

  const roleRings = {
    owner: 'ring-2 ring-terracotta-500',
    editor: 'ring-2 ring-ink-700',
    viewer: 'ring-1 ring-ink-300',
  };

  return (
    <div
      title={`${name} ${role ? `(${role})` : ''}`}
      className={`relative inline-flex items-center justify-center rounded-full bg-sand-200 font-semibold text-ink-700 overflow-hidden select-none shrink-0 ${
        sizes[size]
      } ${role ? roleRings[role] : ''} ${className}`}
    >
      {src ? (
        <img src={src} alt={name} className="w-full h-full object-cover" />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
};

