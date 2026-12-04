'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Luggage,
  Sparkles,
  Plus,
  X,
  Check,
  Loader2,
  Trash2,
  UserPlus,
  Package,
  Shirt,
  Plug,
  FileText,
  HeartPulse,
  Backpack,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { createBrowserClient } from '@/lib/supabase';
import type {
  TripPackingItem,
  TripPackingList as TripPackingListData,
  PackingCategory,
  PackingScope,
} from '@/types/api';

interface TripPackingListProps {
  tripId: string;
  currentUserId?: string;
}

type Tab = 'personal' | 'group';

const PERSONAL_GROUPS: { key: string; label: string; Icon: React.ComponentType<{ size?: number; className?: string }>; categories: PackingCategory[] }[] = [
  { key: 'clothing', label: 'Clothing', Icon: Shirt, categories: ['clothing'] },
  { key: 'electronics', label: 'Electronics', Icon: Plug, categories: ['electronics'] },
  { key: 'documents', label: 'Documents', Icon: FileText, categories: ['documents'] },
  { key: 'health', label: 'Health & Toiletries', Icon: HeartPulse, categories: ['health', 'toiletries'] },
  { key: 'essentials', label: 'Essentials', Icon: Backpack, categories: ['essentials'] },
];

const GROUP_GROUPS: { key: string; label: string; Icon: React.ComponentType<{ size?: number; className?: string }>; categories: PackingCategory[] }[] = [
  { key: 'group_gear', label: 'Shared Gear', Icon: Package, categories: ['group_gear'] },
  { key: 'essentials', label: 'Shared Essentials', Icon: Backpack, categories: ['essentials'] },
];

const PERSONAL_ADD_CATEGORIES: { value: PackingCategory; label: string }[] = [
  { value: 'clothing', label: 'Clothing' },
  { value: 'electronics', label: 'Electronics' },
  { value: 'documents', label: 'Documents' },
  { value: 'toiletries', label: 'Toiletries' },
  { value: 'health', label: 'Health' },
  { value: 'essentials', label: 'Essentials' },
];

/**
 * AI Smart Packing List & Shared Group Checklist.
 *
 * Collapsible card (with a live "X/Y Packed" progress pill) that expands into
 * two sub-tabs:
 *  - Personal: a private, categorized checklist with an AI auto-generate button.
 *  - Group: a shared checklist any member can add to, claim ("I'll Bring This"),
 *    and check off.
 *
 * Supabase Realtime keeps group claims / check-offs in sync across co-travelers.
 */
export function TripPackingList({ tripId, currentUserId }: TripPackingListProps) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<Tab>('personal');
  const [data, setData] = useState<TripPackingListData>({ personal_items: [], group_items: [] });
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.getTripPackingList(tripId));
    } catch {
      /* non-critical */
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    load();
  }, [load]);

  // Live updates when anyone adds / claims / checks off an item.
  useEffect(() => {
    const channel = supabase
      .channel(`trip-packing-${tripId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_packing_items', filter: `trip_id=eq.${tripId}` }, () => {
        load();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, tripId, load]);

  const allItems = [...data.personal_items, ...data.group_items];
  const packedCount = allItems.filter((i) => i.is_packed).length;
  const totalCount = allItems.length;

  const generate = async () => {
    setGenerating(true);
    setError(null);
    try {
      await api.generateTripPackingList(tripId);
      await load();
      setTab('personal');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate list');
    } finally {
      setGenerating(false);
    }
  };

  const togglePacked = async (item: TripPackingItem) => {
    setBusyItem(item.id);
    try {
      await api.updateTripPackingItem(tripId, item.id, { is_packed: !item.is_packed });
      await load();
    } catch {
      /* ignore */
    } finally {
      setBusyItem(null);
    }
  };

  const claim = async (item: TripPackingItem) => {
    setBusyItem(item.id);
    try {
      const isMine = item.claimed_by_id === currentUserId;
      await api.updateTripPackingItem(tripId, item.id, { claim: !isMine });
      await load();
    } catch {
      /* ignore */
    } finally {
      setBusyItem(null);
    }
  };

  const remove = async (item: TripPackingItem) => {
    setBusyItem(item.id);
    try {
      await api.deleteTripPackingItem(tripId, item.id);
      await load();
    } catch {
      /* ignore */
    } finally {
      setBusyItem(null);
    }
  };

  return (
    <div className="mb-6 rounded-2xl border border-ink-200 bg-white shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-sand-50 transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="p-1.5 rounded-xl bg-terracotta-50 text-terracotta-600 shrink-0">
            <Luggage size={18} />
          </span>
          <span className="text-left min-w-0">
            <span className="block text-sm font-semibold text-ink-900 truncate">Packing & Group Checklist</span>
            <span className="block text-[11px] text-ink-400 truncate">AI packing list + shared group gear</span>
          </span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-forest-50 text-forest-700 border border-forest-100">
            {packedCount}/{totalCount} Packed
          </span>
          <span className="text-ink-400 text-xs">{expanded ? '▴' : '▾'}</span>
        </span>
      </button>

      {expanded && (
        <div className="border-t border-ink-100 px-3 sm:px-4 py-3">
          {/* Sub-tabs */}
          <div className="flex gap-1.5 mb-3">
            <button
              type="button"
              onClick={() => setTab('personal')}
              className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors ${
                tab === 'personal' ? 'bg-terracotta-600 text-white' : 'bg-sand-100 text-ink-600 hover:bg-sand-200'
              }`}
            >
              My Packing List
            </button>
            <button
              type="button"
              onClick={() => setTab('group')}
              className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors ${
                tab === 'group' ? 'bg-terracotta-600 text-white' : 'bg-sand-100 text-ink-600 hover:bg-sand-200'
              }`}
            >
              Shared Group Gear
            </button>
          </div>

          {error && <div className="mb-2 text-[12px] text-terracotta-600 break-words">{error}</div>}

          {tab === 'personal' ? (
            <PersonalTab
              items={data.personal_items}
              generating={generating}
              busyItem={busyItem}
              onGenerate={generate}
              onToggle={togglePacked}
              onRemove={remove}
              onAdd={async (itemName, category) => {
                await api.addTripPackingItem(tripId, { item_name: itemName, category, scope: 'personal' });
                await load();
              }}
            />
          ) : (
            <GroupTab
              items={data.group_items}
              currentUserId={currentUserId}
              busyItem={busyItem}
              onToggle={togglePacked}
              onClaim={claim}
              onRemove={remove}
              onAdd={async (itemName) => {
                await api.addTripPackingItem(tripId, { item_name: itemName, category: 'group_gear', scope: 'group' });
                await load();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function PersonalTab({
  items,
  generating,
  busyItem,
  onGenerate,
  onToggle,
  onRemove,
  onAdd,
}: {
  items: TripPackingItem[];
  generating: boolean;
  busyItem: string | null;
  onGenerate: () => void;
  onToggle: (i: TripPackingItem) => void;
  onRemove: (i: TripPackingItem) => void;
  onAdd: (name: string, category: PackingCategory) => Promise<void>;
}) {
  return (
    <div className="space-y-3">
      <Button variant="secondary" size="sm" isLoading={generating} onClick={onGenerate} className="w-full sm:w-auto">
        <Sparkles size={15} /> AI Auto-Generate Packing List
      </Button>

      <AddItemRow scope="personal" onAdd={onAdd} />

      {items.length === 0 ? (
        <p className="text-[12.5px] text-ink-400 py-4 text-center">
          No personal items yet — tap the button above to auto-generate a tailored list.
        </p>
      ) : (
        PERSONAL_GROUPS.map((group) => {
          const groupItems = items.filter((i) => group.categories.includes(i.category));
          if (groupItems.length === 0) return null;
          return (
            <div key={group.key}>
              <div className="flex items-center gap-1.5 mb-1">
                <group.Icon size={13} className="text-ink-400" />
                <span className="text-[11px] uppercase tracking-wider font-semibold text-ink-400">{group.label}</span>
              </div>
              <ul className="space-y-1">
                {groupItems.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    busy={busyItem === item.id}
                    onToggle={() => onToggle(item)}
                    onRemove={() => onRemove(item)}
                  />
                ))}
              </ul>
            </div>
          );
        })
      )}
    </div>
  );
}

function GroupTab({
  items,
  currentUserId,
  busyItem,
  onToggle,
  onClaim,
  onRemove,
  onAdd,
}: {
  items: TripPackingItem[];
  currentUserId?: string;
  busyItem: string | null;
  onToggle: (i: TripPackingItem) => void;
  onClaim: (i: TripPackingItem) => void;
  onRemove: (i: TripPackingItem) => void;
  onAdd: (name: string) => Promise<void>;
}) {
  return (
    <div className="space-y-3">
      <AddItemRow scope="group" onAdd={onAdd} />

      {items.length === 0 ? (
        <p className="text-[12.5px] text-ink-400 py-4 text-center">
          No shared items yet — add gear the group can chip in on (first-aid kit, power bank, board games…).
        </p>
      ) : (
        GROUP_GROUPS.map((group) => {
          const groupItems = items.filter((i) => group.categories.includes(i.category));
          if (groupItems.length === 0) return null;
          return (
            <div key={group.key}>
              <div className="flex items-center gap-1.5 mb-1">
                <group.Icon size={13} className="text-ink-400" />
                <span className="text-[11px] uppercase tracking-wider font-semibold text-ink-400">{group.label}</span>
              </div>
              <ul className="space-y-1">
                {groupItems.map((item) => {
                  const isMine = item.claimed_by_id === currentUserId;
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-ink-100 bg-sand-50/60 px-2.5 py-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => onToggle(item)}
                        disabled={busyItem === item.id}
                        aria-label={item.is_packed ? 'Mark unpacked' : 'Mark packed'}
                        className={`shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                          item.is_packed ? 'bg-forest-600 border-forest-600 text-white' : 'border-ink-300 bg-white'
                        }`}
                      >
                        {item.is_packed && <Check size={11} />}
                      </button>
                      <span className={`flex-1 min-w-0 text-[13px] break-words ${item.is_packed ? 'line-through text-ink-400' : 'text-ink-800'}`}>
                        {item.item_name}
                        {item.quantity > 1 && (
                          <span className="ml-1.5 text-[10.5px] font-semibold text-ink-400">×{item.quantity}</span>
                        )}
                      </span>

                      {item.claimed_by_id ? (
                        <span
                          className={`shrink-0 inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                            isMine ? 'bg-forest-50 text-forest-700 border-forest-100' : 'bg-sky-50 text-sky-700 border-sky-100'
                          }`}
                        >
                          <UserPlus size={10} /> {isMine ? 'You’ve got this' : item.claimed_by_name || 'Claimed'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onClaim(item)}
                          disabled={busyItem === item.id}
                          className="shrink-0 inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border border-terracotta-200 text-terracotta-600 hover:bg-terracotta-50"
                        >
                          <UserPlus size={10} /> I&apos;ll Bring This
                        </button>
                      )}

                      {item.claimed_by_id && (
                        <button
                          type="button"
                          onClick={() => onClaim(item)}
                          disabled={busyItem === item.id}
                          className="shrink-0 text-[10px] text-ink-400 hover:text-terracotta-600"
                        >
                          unclaim
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onRemove(item)}
                        disabled={busyItem === item.id}
                        aria-label="Delete item"
                        className="shrink-0 text-ink-300 hover:text-terracotta-600 p-0.5"
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })
      )}
    </div>
  );
}

function ItemRow({
  item,
  busy,
  onToggle,
  onRemove,
}: {
  item: TripPackingItem;
  busy: boolean;
  onToggle: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-sand-50 group">
      <button
        type="button"
        onClick={onToggle}
        disabled={busy}
        aria-label={item.is_packed ? 'Mark unpacked' : 'Mark packed'}
        className={`shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors ${
          item.is_packed ? 'bg-forest-600 border-forest-600 text-white' : 'border-ink-300 bg-white'
        }`}
      >
        {item.is_packed && <Check size={11} />}
      </button>
      <span className={`flex-1 min-w-0 text-[13px] break-words ${item.is_packed ? 'line-through text-ink-400' : 'text-ink-800'}`}>
        {item.item_name}
      </span>
      {item.quantity > 1 && (
        <span className="shrink-0 text-[10.5px] font-semibold text-ink-400 tabular-nums">×{item.quantity}</span>
      )}
      <button
        type="button"
        onClick={onRemove}
        disabled={busy}
        aria-label="Delete item"
        className="shrink-0 text-ink-300 hover:text-terracotta-600 p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
      >
        <Trash2 size={13} />
      </button>
    </li>
  );
}

function AddItemRow({
  scope,
  onAdd,
}: {
  scope: PackingScope;
  onAdd: (name: string, category: PackingCategory) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<PackingCategory>(scope === 'group' ? 'group_gear' : 'essentials');
  const [adding, setAdding] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setAdding(true);
    try {
      await onAdd(trimmed, category);
      setName('');
    } catch {
      /* ignore */
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
        }}
        placeholder={scope === 'group' ? 'Add shared item…' : 'Add an item…'}
        className="flex-1 min-w-[8rem] px-2.5 py-1.5 text-[13px] bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-terracotta-500 outline-none"
      />
      {scope === 'personal' && (
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as PackingCategory)}
          className="px-2 py-1.5 text-[12px] bg-white border border-ink-200 rounded-lg outline-none"
        >
          {PERSONAL_ADD_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      )}
      <Button size="sm" variant="outline" isLoading={adding} onClick={submit}>
        <Plus size={14} /> Add
      </Button>
    </div>
  );
}