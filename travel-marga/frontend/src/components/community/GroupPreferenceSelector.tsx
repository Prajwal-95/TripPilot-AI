'use client';

import React from 'react';
import { ShieldCheck, UserCheck, UsersRound } from 'lucide-react';
import type { GroupPreference } from '@/types/api';

const OPTIONS: { value: GroupPreference; label: string; Icon: typeof ShieldCheck }[] = [
  { value: 'ladies_only', label: 'Ladies Only', Icon: ShieldCheck },
  { value: 'gents_only', label: 'Gents Only', Icon: UserCheck },
  { value: 'both', label: 'Both Allowed', Icon: UsersRound },
];

interface GroupPreferenceSelectorProps {
  value: GroupPreference;
  onChange: (value: GroupPreference) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Three-option segmented control for the trip safety / group preference:
 * Ladies Only · Gents Only · Both Allowed (default).
 */
export function GroupPreferenceSelector({
  value,
  onChange,
  disabled,
  className = '',
}: GroupPreferenceSelectorProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Group preference"
      className={`inline-flex items-center gap-1 p-1 rounded-lg border border-ink-200 bg-ink-50 ${className}`}
    >
      {OPTIONS.map(({ value: opt, label, Icon }) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(opt)}
            className={[
              'flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors',
              active
                ? 'bg-white text-terracotta-700 shadow-card border border-terracotta-200'
                : 'text-ink-500 hover:text-ink-800 hover:bg-white/60',
              disabled ? 'opacity-60 cursor-not-allowed' : '',
            ].join(' ')}
          >
            <Icon size={13} className="shrink-0" /> {label}
          </button>
        );
      })}
    </div>
  );
}