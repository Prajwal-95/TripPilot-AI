'use client';

import React, { useState } from 'react';
import type { AccessibilityScore } from '@/types/trip-extensions';
import { MOCK_ACCESSIBILITY_SCORES } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import {
  Accessibility,
  Building,
  Eye,
  Mountain,
  Baby,
  Layers,
  ToggleRight,
} from 'lucide-react';

interface AccessibilityAuditorProps {
  activityId?: string;
}

const TAGS: Array<{ key: keyof AccessibilityScore; label: string; icon: React.ReactNode; goodWhenTrue: boolean }> = [
  { key: 'wheelchairAccessible', label: 'Wheelchair', icon: <Accessibility size={13} />, goodWhenTrue: true },
  { key: 'elevatorAvailable', label: 'Elevator', icon: <Building size={13} />, goodWhenTrue: true },
  { key: 'steepIncline', label: 'Steep incline', icon: <Mountain size={13} />, goodWhenTrue: false },
  { key: 'cobblestonePavement', label: 'Cobblestone', icon: <Layers size={13} />, goodWhenTrue: false },
  { key: 'strollerFriendly', label: 'Stroller', icon: <Baby size={13} />, goodWhenTrue: true },
];

export function AccessibilityAuditor({ activityId }: AccessibilityAuditorProps) {
  const [filterOn, setFilterOn] = useState(false);
  const score = activityId ? MOCK_ACCESSIBILITY_SCORES.find((s) => s.activityId === activityId) : undefined;

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <Eye size={15} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Accessibility auditor</h2>
        </div>
        <Button
          size="sm"
          variant={filterOn ? 'terracotta' : 'outline'}
          onClick={() => setFilterOn(!filterOn)}
          className="h-8 gap-1.5"
        >
          <ToggleRight size={14} className={`shrink-0 ${filterOn ? 'text-white' : 'text-ink-600'}`} />
          <span className="text-xs font-medium">Mobility filter</span>
        </Button>
      </div>

      <div className="p-4 space-y-3">
        {score ? (
          <>
            <p className="text-sm text-ink-600">
              Accessibility tags for this stop: <span className="font-semibold text-ink-900">{activityId}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {TAGS.map((tag) => {
                const value = score[tag.key];
                const good = value === tag.goodWhenTrue;
                return (
                  <Badge
                    key={tag.key}
                    variant={good ? 'forest' : 'outline'}
                    size="sm"
                    className={`flex items-center gap-1.5 ${!good ? 'border-terracotta-200 text-terracotta-700' : ''}`}
                  >
                    {tag.icon}
                    {tag.label}
                    {!good && <span className="text-[10px] ml-1">⚠</span>}
                  </Badge>
                );
              })}
            </div>
          </>
        ) : (
          <div className="text-center py-6 text-sm text-ink-500">
            No accessibility data for this activity.
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-ink-100">
          <span className="text-xs text-ink-400">{filterOn ? 'Showing accessible routes only' : 'All routes shown'}</span>
          <Button size="sm" variant="outline" className="h-8">
            <Eye size={14} className="mr-1" /> Venue map
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function AccessibilityTag({ activityId }: { activityId?: string }) {
  const score = activityId ? MOCK_ACCESSIBILITY_SCORES.find((s) => s.activityId === activityId) : undefined;
  if (!score) return null;
  const allGood = TAGS.every((t) => score[t.key] === t.goodWhenTrue);
  return (
    <Badge variant={allGood ? 'forest' : 'neutral'} size="sm">
      {allGood ? 'Accessible' : 'Check access'}
    </Badge>
  );
}


