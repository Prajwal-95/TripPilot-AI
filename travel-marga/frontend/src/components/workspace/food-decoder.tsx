'use client';

import React, { useState } from 'react';
import type { FoodDishInfo } from '@/types/trip-extensions';
import { MOCK_FOOD_DISHES } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Search, ScrollText, MapPin, Copy, X } from 'lucide-react';

interface FoodDecoderProps {
  onClose?: () => void;
}

export function FoodDecoder({ onClose }: FoodDecoderProps) {
  const [query, setQuery] = useState('');
  const [card, setCard] = useState<FoodDishInfo | null>(null);

  const results = query
    ? MOCK_FOOD_DISHES.filter(
        (d) =>
          d.localName.toLowerCase().includes(query.toLowerCase()) ||
          d.englishName.toLowerCase().includes(query.toLowerCase()) ||
          d.ingredients.some((i) => i.toLowerCase().includes(query.toLowerCase()))
      )
    : MOCK_FOOD_DISHES;

  if (card) {
    return (
      <Card className="fixed inset-0 z-50 bg-white overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Allergy card</h2>
          <button onClick={() => setCard(null)} className="text-ink-400 hover:text-ink-700">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 p-6 flex items-center justify-center">
          <div className="w-full max-w-md">
            <div className="rounded-xl border-2 border-ink-900 bg-white p-5 shadow-xl">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] uppercase tracking-wider text-ink-500 font-bold">Show restaurant staff</span>
                <span className="text-[10px] font-mono text-ink-700">High contrast</span>
              </div>
              <div className="text-3xl font-bold text-ink-900 mb-2">{card.localName}</div>
              <p className="text-sm text-ink-600 mb-3">{card.englishName} · {card.foreignScript}</p>
              <p className="text-sm font-semibold text-ink-900 mb-1">I am allergic to:</p>
              <div className="flex flex-wrap gap-2 mb-3">
                {card.allergens.map((a) => (
                  <span key={a} className="px-2 py-1 rounded border border-terracotta-200 bg-terracotta-50 text-terracotta-800 text-xs font-semibold">
                    {a}
                  </span>
                ))}
              </div>
              <p className="text-xs text-ink-500 mb-1">Ingredients: {card.ingredients.join(', ')}</p>
              {card.cautionFlag && (
                <p className="text-xs text-terracotta-700 font-medium">{card.cautionFlag}</p>
              )}
            </div>
            <Button size="sm" variant="outline" className="w-full mt-3" onClick={() => setCard(null)}>
              <Copy size={14} className="mr-1.5" /> Copy text
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <ScrollText size={15} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Food decoder</h2>
        </div>
        {onClose && (
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700 p-1">
            <X size={18} />
          </button>
        )}
      </div>

      <div className="p-4 space-y-3">
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dish (e.g. Okonomiyaki, Khao Soi)"
            className="w-full border border-ink-200 rounded-md bg-white pl-8 pr-2.5 py-1.5 text-sm focus:ring-2 focus:ring-forest-500"
          />
        </div>

        <div className="divide-y divide-ink-100">
          {results.map((d) => (
            <div key={d.localName} className="px-3 py-2 hover:bg-sand-100 cursor-pointer rounded-xl transition-colors" onClick={() => setCard(d)}>
              <div className="flex items-center justify-between mb-1">
                <p className="text-sm font-medium text-ink-900">{d.localName}</p>
                <span className="text-[10px] font-mono text-ink-400">{d.foreignScript}</span>
              </div>
              <p className="text-xs text-ink-600">{d.englishName}</p>
              <div className="flex gap-1 mt-1">
                <Badge
                  variant={d.isVegetarian ? 'forest' : 'neutral'}
                  size="sm"
                >
                  {d.isVegetarian ? 'Veg' : 'Non-veg'}
                </Badge>
                <Badge variant={d.isHalal ? 'forest' : 'neutral'} size="sm">
                  {d.isHalal ? 'Halal' : ''}
                </Badge>
                {d.allergens.length > 0 && (
                  <Badge variant="outline" size="sm" className="text-terracotta-600 border-terracotta-200">
                    ⚠ {d.allergens[0]}
                  </Badge>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-ink-100">
          <span className="text-xs text-ink-400">{results.length} dishes</span>
          <Button size="sm" variant="terracotta" className="h-8">
            <MapPin size={14} className="mr-1.5" /> Allergy card
          </Button>
        </div>
      </div>
    </Card>
  );
}





