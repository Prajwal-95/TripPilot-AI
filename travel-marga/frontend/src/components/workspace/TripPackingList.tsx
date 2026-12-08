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
  RotateCcw,
  AlertTriangle,
  PartyPopper,
  SkipForward,
  CheckCircle2,
  ListChecks,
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

const CATEGORY_META: Record<PackingCategory, { label: string; badge: string }> = {
  clothing: { label: 'Clothing', badge: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]' },
  electronics: { label: 'Electronics', badge: 'bg-[#EAF6EE] text-[#0E5529] border-[#9FD3AF]' },
  documents: { label: 'Documents', badge: 'bg-amber-50 text-amber-700 border-amber-100' },
  toiletries: { label: 'Toiletries', badge: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]' },
  health: { label: 'Health', badge: 'bg-[#EAF6EE] text-[#0E5529] border-[#9FD3AF]' },
  group_gear: { label: 'Shared Gear', badge: 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]' },
  essentials: { label: 'Essentials', badge: 'bg-forest-50 text-forest-700 border-forest-100' },
};

/** One-tap essential bundles batch-added (skipping duplicates) to My Packing List. */
const ESSENTIAL_BUNDLES: {
  key: string;
  label: string;
  items: { name: string; category: PackingCategory }[];
}[] = [
  {
    key: 'wallet_keys_phone',
    label: '+ Wallet, Keys & Phone',
    items: [
      { name: 'Wallet', category: 'essentials' },
      { name: 'Keys', category: 'essentials' },
      { name: 'Phone', category: 'electronics' },
    ],
  },
  {
    key: 'chargers',
    label: '+ Chargers & Power Bank',
    items: [
      { name: 'Phone Charger', category: 'electronics' },
      { name: 'Charging Cable', category: 'electronics' },
      { name: 'Power Bank', category: 'electronics' },
    ],
  },
  {
    key: 'id_tickets',
    label: '+ ID & Tickets',
    items: [
      { name: 'ID / Passport', category: 'documents' },
      { name: 'Travel Tickets', category: 'documents' },
      { name: 'Boarding Pass', category: 'documents' },
    ],
  },
  {
    key: 'medicines_toiletries',
    label: '+ Medicines & Toiletries',
    items: [
      { name: 'Medicines', category: 'health' },
      { name: 'Toothbrush', category: 'toiletries' },
      { name: 'Toiletries Kit', category: 'toiletries' },
    ],
  },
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
  // "Still Missing" filter + Doorstep Roll-Call + return-trip reset + quick bundles.
  const [hidePacked, setHidePacked] = useState(false);
  const [rollCallOpen, setRollCallOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [bundling, setBundling] = useState<string | null>(null);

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
  const unpackedCount = totalCount - packedCount;

  // Roll-Call covers the traveler's personal items + shared group items they claimed.
  const rollCallItems = [
    ...data.personal_items,
    ...data.group_items.filter((i) => i.claimed_by_id === currentUserId),
  ];
  const rollCallRemaining = rollCallItems.filter((i) => !i.is_packed).length;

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

  // Mark a single item taken (used by the Roll-Call stepper + summary).
  const markTaken = async (item: TripPackingItem) => {
    if (!item.is_packed) {
      await api.updateTripPackingItem(tripId, item.id, { is_packed: true });
      await load();
    }
  };

  // Uncheck every personal item so the same list can be reused for the return trip.
  const resetForReturn = async () => {
    if (resetting) return;
    const confirmed =
      typeof window === 'undefined' ||
      window.confirm('Uncheck all your personal items so you can reuse this list when packing to come back home?');
    if (!confirmed) return;
    setResetting(true);
    setError(null);
    try {
      const packedPersonal = data.personal_items.filter((i) => i.is_packed);
      await Promise.all(
        packedPersonal.map((i) => api.updateTripPackingItem(tripId, i.id, { is_packed: false }))
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset checklist');
    } finally {
      setResetting(false);
    }
  };

  // Batch-add an essential bundle, skipping any item already on the personal list.
  const addBundle = async (bundle: (typeof ESSENTIAL_BUNDLES)[number]) => {
    if (bundling) return;
    setBundling(bundle.key);
    setError(null);
    try {
      const existing = new Set(
        data.personal_items.map((i) => i.item_name.trim().toLowerCase())
      );
      for (const it of bundle.items) {
        const key = it.name.trim().toLowerCase();
        if (existing.has(key)) continue;
        await api.addTripPackingItem(tripId, {
          item_name: it.name,
          category: it.category,
          scope: 'personal',
        });
        existing.add(key);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add essentials');
    } finally {
      setBundling(null);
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
          {/* Control bar: Still-Missing filter · Roll-Call · Reset for return trip */}
          <div className="flex flex-wrap items-center gap-1.5 mb-3">
            <div className="inline-flex rounded-lg bg-sand-100 p-0.5">
              <button
                type="button"
                onClick={() => setHidePacked(false)}
                className={`px-2.5 py-1 rounded-md text-[12px] font-semibold transition-colors ${
                  !hidePacked ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700'
                }`}
              >
                All Items
              </button>
              <button
                type="button"
                onClick={() => setHidePacked(true)}
                className={`px-2.5 py-1 rounded-md text-[12px] font-semibold transition-colors ${
                  hidePacked ? 'bg-white text-terracotta-600 shadow-sm' : 'text-ink-500 hover:text-ink-700'
                }`}
              >
                Still Missing ({unpackedCount})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRollCallOpen(true)}
              disabled={rollCallItems.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-forest-600 text-white text-[12px] font-bold hover:bg-forest-700 disabled:opacity-50"
            >
              <ListChecks size={14} className="shrink-0" /> Verify All Items (Roll-Call)
            </button>
            <button
              type="button"
              onClick={resetForReturn}
              disabled={resetting || packedCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-ink-200 text-ink-600 text-[12px] font-semibold hover:bg-sand-100 disabled:opacity-50"
            >
              {resetting ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} className="shrink-0" />}
              Reset All for Return Trip
            </button>
          </div>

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
              hidePacked={hidePacked}
              bundling={bundling}
              onGenerate={generate}
              onToggle={togglePacked}
              onRemove={remove}
              onAddBundle={addBundle}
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
              hidePacked={hidePacked}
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

      {rollCallOpen && (
        <RollCallModal
          items={rollCallItems}
          onClose={() => {
            setRollCallOpen(false);
            load();
          }}
          onMarkTaken={markTaken}
        />
      )}
    </div>
  );
}

function PersonalTab({
  items,
  generating,
  busyItem,
  hidePacked,
  bundling,
  onGenerate,
  onToggle,
  onRemove,
  onAddBundle,
  onAdd,
}: {
  items: TripPackingItem[];
  generating: boolean;
  busyItem: string | null;
  hidePacked: boolean;
  bundling: string | null;
  onGenerate: () => void;
  onToggle: (i: TripPackingItem) => void;
  onRemove: (i: TripPackingItem) => void;
  onAddBundle: (b: (typeof ESSENTIAL_BUNDLES)[number]) => void;
  onAdd: (name: string, category: PackingCategory) => Promise<void>;
}) {
  const visibleItems = hidePacked ? items.filter((i) => !i.is_packed) : items;
  const hiddenCount = items.length - visibleItems.length;

  return (
    <div className="space-y-3">
      <Button variant="secondary" size="sm" isLoading={generating} onClick={onGenerate} className="w-full sm:w-auto">
        <Sparkles size={15} /> AI Auto-Generate Packing List
      </Button>

      {/* 1-tap essential bundles */}
      <div>
        <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5">Quick-Add Essentials</p>
        <div className="flex flex-wrap gap-1.5">
          {ESSENTIAL_BUNDLES.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => onAddBundle(b)}
              disabled={bundling !== null}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-terracotta-200 bg-terracotta-50 text-terracotta-700 text-[11.5px] font-semibold hover:bg-terracotta-100 disabled:opacity-60"
            >
              {bundling === b.key ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} className="shrink-0" />}
              {b.label.replace(/^\+ /, '')}
            </button>
          ))}
        </div>
      </div>

      <AddItemRow scope="personal" onAdd={onAdd} />

      {hidePacked && visibleItems.length === 0 && items.length > 0 ? (
        <p className="text-[12.5px] text-forest-600 py-4 text-center inline-flex items-center justify-center gap-1.5 w-full">
          <CheckCircle2 size={15} /> Everything&apos;s packed — nothing missing!
        </p>
      ) : items.length === 0 ? (
        <p className="text-[12.5px] text-ink-400 py-4 text-center">
          No personal items yet — tap the button above to auto-generate a tailored list.
        </p>
      ) : (
        PERSONAL_GROUPS.map((group) => {
          const groupItems = visibleItems.filter((i) => group.categories.includes(i.category));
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
      {hidePacked && hiddenCount > 0 && visibleItems.length > 0 && (
        <p className="text-[11px] text-ink-400 text-center">{hiddenCount} packed item(s) hidden</p>
      )}
    </div>
  );
}

function GroupTab({
  items,
  currentUserId,
  busyItem,
  hidePacked,
  onToggle,
  onClaim,
  onRemove,
  onAdd,
}: {
  items: TripPackingItem[];
  currentUserId?: string;
  busyItem: string | null;
  hidePacked: boolean;
  onToggle: (i: TripPackingItem) => void;
  onClaim: (i: TripPackingItem) => void;
  onRemove: (i: TripPackingItem) => void;
  onAdd: (name: string) => Promise<void>;
}) {
  const visibleItems = hidePacked ? items.filter((i) => !i.is_packed) : items;

  return (
    <div className="space-y-3">
      <AddItemRow scope="group" onAdd={onAdd} />

      {hidePacked && visibleItems.length === 0 && items.length > 0 ? (
        <p className="text-[12.5px] text-forest-600 py-4 text-center inline-flex items-center justify-center gap-1.5 w-full">
          <CheckCircle2 size={15} /> All shared gear is packed — nothing missing!
        </p>
      ) : items.length === 0 ? (
        <p className="text-[12.5px] text-ink-400 py-4 text-center">
          No shared items yet — add gear the group can chip in on (first-aid kit, power bank, board games…).
        </p>
      ) : (
        GROUP_GROUPS.map((group) => {
          const groupItems = visibleItems.filter((i) => group.categories.includes(i.category));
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
                            isMine ? 'bg-forest-50 text-forest-700 border-forest-100' : 'bg-[#FFF4EA] text-[#C25E12] border-[#FFC99A]'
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

/**
 * "Doorstep Roll-Call" — a focused, one-by-one bag check.
 *
 * Steps through each item (personal + claimed group) with big thumb-friendly
 * "Taken / In Bag" and "Not Yet / Skip" buttons, then shows a clear summary:
 * either a 100%-checked celebration or the list of still-missing items with a
 * one-tap "Mark Taken Now" on each. Fully responsive to 375px, no overflow.
 */
function RollCallModal({
  items,
  onClose,
  onMarkTaken,
}: {
  items: TripPackingItem[];
  onClose: () => void;
  onMarkTaken: (item: TripPackingItem) => Promise<void>;
}) {
  // Snapshot the items when the modal mounts so the stepper is stable even if
  // background Realtime reloads swap the parent's data.
  const [queue] = useState<TripPackingItem[]>(() => items);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const total = queue.length;
  const current = queue[index];

  const advance = () => {
    if (index + 1 >= total) setDone(true);
    else setIndex((i) => i + 1);
  };

  const take = async () => {
    if (!current || busy) return;
    setBusy(true);
    setResults((r) => ({ ...r, [current.id]: true }));
    try {
      await onMarkTaken(current);
    } catch {
      /* non-fatal — keep stepping */
    }
    setBusy(false);
    advance();
  };

  const skip = () => {
    if (!current || busy) return;
    setResults((r) => ({ ...r, [current.id]: false }));
    advance();
  };

  const markTakenNow = async (item: TripPackingItem) => {
    if (busy) return;
    setBusy(true);
    setResults((r) => ({ ...r, [item.id]: true }));
    try {
      await onMarkTaken(item);
    } catch {
      /* ignore */
    }
    setBusy(false);
  };

  const skipped = queue.filter((i) => results[i.id] === false);
  const takenCount = queue.filter((i) => results[i.id] === true).length;

  return (
    <div className="fixed inset-0 z-[70] bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-md h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-3 bg-white border-b border-ink-100">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-ink-900 min-w-0">
            <ListChecks size={16} className="text-forest-600 shrink-0" />
            <span className="truncate">Doorstep Roll-Call</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close roll-call"
            className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100 shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 flex-1 flex flex-col">
          {total === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 py-10">
              <Backpack size={40} className="text-ink-300" />
              <p className="text-[13px] text-ink-500">No items to verify yet — add or generate a packing list first.</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 px-4 py-2 rounded-xl bg-ink-900 text-white text-sm font-semibold"
              >
                Done
              </button>
            </div>
          ) : done ? (
            <div className="flex-1 flex flex-col">
              {skipped.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-8">
                  <span className="p-4 rounded-full bg-forest-100 text-forest-600">
                    <PartyPopper size={34} />
                  </span>
                  <p className="text-[15px] font-bold text-forest-700">🎉 100% Checked — Every Item is Taken!</p>
                  <p className="text-[12.5px] text-ink-500">
                    All {total} item{total === 1 ? '' : 's'} are in the bag. Have a great trip!
                  </p>
                </div>
              ) : (
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="p-2 rounded-full bg-amber-100 text-amber-600 shrink-0">
                      <AlertTriangle size={20} />
                    </span>
                    <p className="text-[15px] font-bold text-amber-700">
                      ⚠️ {skipped.length} Item{skipped.length === 1 ? '' : 's'} Still Missing
                    </p>
                  </div>
                  <p className="text-[12px] text-ink-500 mb-3">
                    {takenCount} of {total} taken. Grab these before you go:
                  </p>
                  <ul className="space-y-2">
                    {skipped.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-semibold text-ink-900 break-words">
                            {item.item_name}
                            {item.quantity > 1 && (
                              <span className="ml-1.5 text-[11px] font-semibold text-ink-400">×{item.quantity}</span>
                            )}
                          </p>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                              CATEGORY_META[item.category]?.badge ?? 'bg-sand-100 text-ink-600 border-ink-200'
                            }`}
                          >
                            {CATEGORY_META[item.category]?.label ?? item.category}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => markTakenNow(item)}
                          disabled={busy}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-forest-600 text-white text-[12px] font-bold hover:bg-forest-700 disabled:opacity-60"
                        >
                          {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                          Mark Taken Now
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <button
                type="button"
                onClick={onClose}
                className="mt-4 w-full px-4 py-2.5 rounded-xl bg-ink-900 text-white text-sm font-bold hover:bg-ink-800"
              >
                Done
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col">
              {/* Progress */}
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] font-semibold text-ink-500 tabular-nums">
                  Item {index + 1} of {total}
                </span>
                <span className="text-[11px] font-semibold text-forest-600 tabular-nums">{takenCount} taken</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-sand-200 overflow-hidden mb-4">
                <div
                  className="h-full bg-forest-500 transition-all"
                  style={{ width: `${Math.round((index / total) * 100)}%` }}
                />
              </div>

              {/* Current item card */}
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-6">
                <span className="p-4 rounded-2xl bg-white border border-ink-200 text-terracotta-500">
                  <Backpack size={30} />
                </span>
                <p className="text-[18px] font-bold text-ink-900 leading-snug break-words px-2">
                  {current?.item_name}
                  {current && current.quantity > 1 && (
                    <span className="ml-1.5 text-[15px] font-semibold text-ink-400">×{current.quantity}</span>
                  )}
                </p>
                {current && (
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                      CATEGORY_META[current.category]?.badge ?? 'bg-sand-100 text-ink-600 border-ink-200'
                    }`}
                  >
                    {CATEGORY_META[current.category]?.label ?? current.category}
                  </span>
                )}
                <p className="text-[12.5px] text-ink-400">Is it in your bag?</p>
              </div>

              {/* Actions */}
              <div className="grid grid-cols-1 gap-2 mt-2">
                <button
                  type="button"
                  onClick={take}
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-forest-600 text-white text-[15px] font-bold hover:bg-forest-700 disabled:opacity-60"
                >
                  {busy ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
                  Taken / In Bag
                </button>
                <button
                  type="button"
                  onClick={skip}
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-white border border-ink-200 text-ink-600 text-[15px] font-semibold hover:bg-sand-100 disabled:opacity-60"
                >
                  <SkipForward size={18} />
                  Not Yet / Skip
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}