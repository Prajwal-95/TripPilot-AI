'use client';

import React from 'react';
import type { CrowdLevel } from '@/types/trip-extensions';
import { MOCK_CROWD_LEVELS } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Users, Clock, MapPin, ArrowRight, RefreshCw } from 'lucide-react';

interface CrowdRadarProps {
  activityId?: string;
}

const LEVEL_STYLE: Record<'low' | 'moderate' | 'peak', { variant: 'forest' | 'neutral' | 'outline'; label: string }> = {
  low: { variant: 'forest', label: 'Quiet' },
  moderate: { variant: 'neutral', label: 'Moderate' },
  peak: { variant: 'outline', label: 'Heavily Crowded' },
};

export function CrowdRadar({ activityId }: CrowdRadarProps) {
  const level = activityId ? MOCK_CROWD_LEVELS.find((c) => c.activityId === activityId) : undefined;
  const style = level ? LEVEL_STYLE[level.level] : LEVEL_STYLE.low;

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <Users size={15} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Crowd & trap radar</h2>
        </div>
        <Badge variant={style.variant} size="sm">{style.label}</Badge>
      </div>

      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <p className="text-sm font-medium text-ink-800">
              {level ? level.level.charAt(0).toUpperCase() + level.level.slice(1) : 'Quiet'}
            </p>
            <p className="text-[11px] text-ink-400">{level?.bestHours ?? 'Best anytime'}</p>
          </div>
          <span className="text-sm font-semibold text-ink-900 shrink-0">
            {level?.waitTimeMin ?? 0}-min wait
          </span>
        </div>

        {level?.localAlternative && (
          <div className="rounded-xl border border-forest-100 bg-forest-50 p-3 flex items-center gap-3">
            <MapPin size={14} className="text-forest-600" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-forest-600">Hidden gem alternative</p>
              <p className="text-xs text-forest-600">{level.localAlternative.name} · {level.localAlternative.distance}</p>
            </div>
            <Button size="sm" variant="outline" className="h-8">
              <ArrowRight size={14} className="mr-1" /> Go there
            </Button>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-ink-100">
          <span className="text-xs text-ink-400">Anti-tourist-trap detection</span>
          <Button size="sm" variant="outline" className="h-8">
            <RefreshCw size={14} className="mr-1" /> Refresh
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function CrowdBadge({ activityId }: { activityId?: string }) {
  const level = activityId ? MOCK_CROWD_LEVELS.find((c) => c.activityId === activityId) : undefined;
  const style = level ? LEVEL_STYLE[level.level] : LEVEL_STYLE.low;
  return (
    <Badge variant={style.variant} size="sm" className="ml-1">
      {style.label}
    </Badge>
  );
}




