'use client';

import React, { useState } from 'react';
import type { Day, Activity, WeatherDay } from '@/types/api';
import { ActivityCard } from './activity-card';
import { WeatherDayCard } from './weather-card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Card } from '../ui/card';
import { Plus, CalendarDays, Clock, GripVertical, MapPin, Sparkles } from 'lucide-react';
import { formatDayDate } from '@/lib/category-styles';
import { ConflictBanner } from '@/components/workspace/conflict-banner';
import { RoleGate } from '@/components/workspace/role-gate';

interface ItineraryTimelineProps {
  days: Day[];
  selectedActivityId?: string | null;
  onActivitySelect?: (activityId: string) => void;
  onVote: (activityId: string, value: 1 | -1) => void;
  onDelete: (activityId: string) => void;
  onAddActivity?: (dayId: string) => void | Promise<void>;
  onOptimizeDay?: (dayId: string) => void;
  weatherByDayId?: Record<string, WeatherDay | undefined>;
  conflictsByDayId?: Record<string, any[]>;
  userRole?: string;
  className?: string;
  onViewRouteMap?: (dayIndex: number) => void;
}

function isOutdoorActivity(activity: Activity): boolean {
  return activity.category === 'nature' || activity.category === 'sightseeing';
}

export const ItineraryTimeline: React.FC<ItineraryTimelineProps> = ({
  days,
  selectedActivityId,
  onActivitySelect,
  onVote,
  onDelete,
  onAddActivity,
  onOptimizeDay,
  weatherByDayId = {},
  conflictsByDayId = {},
  userRole = 'owner',
  className = '',
  onViewRouteMap,
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  if ((days ?? []).length === 0) {
    return (
      <div className={`rounded-xl border border-dashed border-ink-300 bg-white p-8 text-center ${className}`}>
        <CalendarDays size={32} className="mx-auto text-ink-300 mb-2" />
        <p className="text-sm text-ink-500">No itinerary days yet. Add your first day to start planning.</p>
      </div>
    );
  }

  const toggleDay = (dayId: string) => {
    setCollapsed((prev) => ({ ...prev, [dayId]: !prev[dayId] }));
  };

  return (
    <div className={`space-y-5 ${className}`}>
      {days.map((day) => {
        const isCollapsed = collapsed[day.id] === true;

        return (
          <Card key={day.id} variant="elevated" className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 bg-white/80 border-b border-ink-200">
              {(conflictsByDayId?.[day.id] ?? []).length > 0 && (
                <ConflictBanner
                  conflicts={conflictsByDayId[day.id]}
                  key={`conflict-banner-${day.id}`}
                />
              )}
              <div className="flex items-center gap-3 min-w-0">
                <button
                  onClick={() => toggleDay(day.id)}
                  className="p-1 -ml-1 rounded-md text-ink-400 hover:bg-sand-200 hover:text-ink-700 transition-colors"
                  aria-label={isCollapsed ? 'Expand day' : 'Collapse day'}
                >
                  <GripVertical size={16} className={`transition-transform ${isCollapsed ? 'rotate-90' : ''}`} />
                </button>
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="terracotta" size="sm">
                      Day {day.day_index}
                    </Badge>
                    <span className="text-sm font-semibold text-ink-900">
                      {formatDayDate(day.date)}
                    </span>
                    {day.theme && (
                      <span className="text-xs text-ink-500 hidden sm:inline">· {day.theme}</span>
                    )}
                  </div>
                  <span className="text-[11px] text-ink-400 ml-7">
                    {(day.activities ?? []).length} activit
                    {(day.activities ?? []).length === 1 ? 'y' : 'ies'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {onAddActivity && (
                  <RoleGate role={userRole} required={['owner', 'editor']}>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void onAddActivity?.(day.id)}
                      className="gap-1.5"
                    >
                      <Plus size={14} />
                      <span className="hidden sm:inline">Add</span>
                    </Button>
                  </RoleGate>
                )}
                {weatherByDayId[day.id] && (
                  <WeatherDayCard day={weatherByDayId[day.id]!} className="w-[210px] ml-2" />
                )}
                {onViewRouteMap && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onViewRouteMap(day.day_index - 1)}
                    className="h-8 gap-1.5 text-[11px] ml-2"
                  >
                    <MapPin size={13} />
                    <span className="hidden sm:inline">View on Route Map</span>
                  </Button>
                )}
                {onOptimizeDay && (userRole === 'owner' || userRole === 'editor') && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void onOptimizeDay?.(day.id)}
                    className="h-8 gap-1.5 text-[11px] ml-2 flex items-center gap-1"
                  >
                    <Sparkles size={11} />
                    <span className="hidden sm:inline">AI Optimize</span>
                  </Button>
                )}
              </div>
            </div>

            {!isCollapsed && (
              <div className="px-4 py-4 space-y-3">
                {(day.activities ?? []).length === 0 ? (
                  <p className="text-sm text-ink-400 text-center py-4">
                    No activities planned for this day yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {(day.activities || []).map((activity) => (
                      <ActivityCard
                        key={activity.id}
                        activity={activity}
                        position={activity.position}
                        isSelected={activity.id === selectedActivityId}
                        onSelect={onActivitySelect}
                        onVote={onVote}
                        onDelete={onDelete}
                        isOutdoors={isOutdoorActivity(activity)}
                        userRole={userRole}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
};

