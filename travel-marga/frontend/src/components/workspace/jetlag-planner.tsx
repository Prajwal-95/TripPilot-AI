'use client';

import React from 'react';
import type { JetLagPlan } from '@/types/trip-extensions';
import { MOCK_JET_LAG_PLAN } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Sun, Moon, Coffee, Clock, ArrowRight } from 'lucide-react';

interface JetlagPlannerProps {
  plan?: JetLagPlan;
}

export function JetlagPlanner({ plan = MOCK_JET_LAG_PLAN }: JetlagPlannerProps) {
  const direction = plan.shiftHours >= 0 ? 'ahead' : 'behind';

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <Clock size={15} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Jet lag planner</h2>
        </div>
        <Badge variant="neutral" size="sm">{Math.abs(plan.shiftHours)}h difference</Badge>
      </div>

      <div className="px-4 py-3 text-sm text-ink-600">
        {plan.originTz} → {plan.destTz}: destination is {Math.abs(plan.shiftHours)} hours {direction}.
      </div>

      <div className="p-0">
        <div className="divide-y divide-ink-100 border-t border-ink-200">
          {plan.days.map((day) => (
            <div key={day.dayNumber} className="px-4 py-3">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-ink-900 uppercase">Day {day.dayNumber}</span>
                <span className="text-[10px] font-medium text-ink-400 bg-ink-100 px-1.5 py-0.5 rounded">Protocol</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="flex items-center gap-1.5 p-2 rounded-xl border border-ink-200 bg-white">
                  <Moon size={13} className="text-ink-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold">Sleep window</p>
                    <p className="text-sm font-medium text-ink-800 leading-tight">{day.sleepWindow}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 p-2 rounded-xl border border-ink-200 bg-white">
                  <Sun size={13} className="text-amber-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold">Sunlight</p>
                    <p className="text-sm font-medium text-ink-800 leading-tight">{day.sunExposureWindow}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 p-2 rounded-xl border border-ink-200 bg-white">
                  <Coffee size={13} className="text-terracotta-600 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold">Caffeine cutoff</p>
                    <p className="text-sm font-medium text-ink-800 leading-tight">{day.caffeineCutoff}</p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="px-4 py-3 border-t border-ink-100 flex items-center justify-between">
        <span className="text-xs text-ink-400">3-day circadian reset</span>
        <Button size="sm" variant="outline" className="h-8">
          <ArrowRight size={14} className="mr-1" /> Save to calendar
        </Button>
      </div>
    </Card>
  );
}


