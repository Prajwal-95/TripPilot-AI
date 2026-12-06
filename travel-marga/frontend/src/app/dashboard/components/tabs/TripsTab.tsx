'use client';

import { useRouter } from 'next/navigation';
import { Plus, Calendar, Sparkles, DollarSign, RefreshCw, Trash2, Pencil, AlertCircle } from 'lucide-react';
import type { Trip } from '@/types/api';
import { SaasTripCard } from '@/components/trips/SaasTripCard';

interface StatCard {
  label: string;
  value: string;
  icon: React.ReactNode;
  available: boolean;
}

interface TripsTabProps {
  name: string;
  trips: Trip[];
  loading: boolean;
  error: string | null;
  retry: () => void;
  isCreateModalOpen: boolean;
  setIsCreateModalOpen: (open: boolean) => void;
  isEditModalOpen: boolean;
  setIsEditModalOpen: (open: boolean) => void;
  editTrip: Trip | null;
  onEditTrip: (trip: Trip) => void;
  onCreate: (trip: Trip) => void;
  onUpdate: (trip: Trip) => void;
  onDelete: (tripId: string) => void;
  isDeleteConfirmOpen: boolean;
  setIsDeleteConfirmOpen: (open: boolean) => void;
  deleteTarget: Trip | null;
  setDeleteTarget: (trip: Trip) => void;
  onToast: (msg: string) => void;
}

export function TripsTab({
  name,
  trips,
  loading,
  error,
  retry,
  onEditTrip,
  onDelete,
  isDeleteConfirmOpen,
  setIsDeleteConfirmOpen,
  deleteTarget,
  setDeleteTarget,
}: TripsTabProps) {
  const router = useRouter();
  const displayName = name?.trim() || 'Explorer';
  const statCards: StatCard[] = [
    { label: 'Total Trips Scheduled', value: String(trips.length), icon: <Calendar size={20} className="text-terracotta-500" />, available: true },
    { label: 'Total Settled Expenses', value: '—', icon: <DollarSign size={20} className="text-terracotta-500" />, available: false },
    { label: 'AI Copilot Tokens Available', value: '—', icon: <Sparkles size={20} className="text-terracotta-500" />, available: false },
  ];

  const renderStatCards = () => (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {statCards.map((m) => (
        <div
          key={m.label}
          className="glass-card p-6 shadow-subtle transition-all duration-200 hover:-translate-y-1 hover:shadow-card text-center flex flex-col items-center justify-center"
        >
          <div className="mb-2">{m.icon}</div>
          <div className="font-sans text-xs tracking-wider uppercase text-ink-500 font-semibold">{m.label}</div>
          <div className="font-sans text-4xl font-black text-terracotta-500 mt-2 tracking-tight">{m.value}</div>
        </div>
      ))}
    </section>
  );

  const renderHeader = () => (
    <>
      <div className="mb-8">
        <h1 className="font-serif text-4xl italic tracking-wide text-ink-900 mb-2 font-normal">
          Welcome Back, {displayName}!
        </h1>
        <p className="text-ink-500 text-sm">Ready for your next adventure?</p>
      </div>
      <div className="mb-8 mt-4">
        <button
          type="button"
          onClick={() => router.push('/trips/new')}
          className="inline-flex items-center gap-2 bg-gradient-to-r from-terracotta-500 to-terracotta-400 text-white hover:from-terracotta-600 hover:to-terracotta-500 active:from-terracotta-700 shadow-card active:shadow-none transition-all duration-200 rounded-xl font-bold px-5 py-3 focus-visible:ring-2 focus-visible:ring-forest-500 focus-visible:ring-offset-2"
        >
          <Plus size={18} /> Plan a New Trip
        </button>
      </div>
    </>
  );

  const renderEmpty = () => (
    <>
      {renderHeader()}
      <section className="mb-8">
        <h2 className="font-serif text-xl font-bold text-ink-900 mb-4">Your Upcoming Itineraries</h2>
        <div className="glass-card p-12 shadow-subtle text-center">
          <p className="text-ink-500 text-sm">No trips yet. Create your first trip to get started.</p>
          <button
            type="button"
            onClick={() => router.push('/trips/new')}
            className="mt-4 inline-flex items-center gap-1 bg-terracotta-500 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-terracotta-600 transition-colors"
          >
            <Plus size={14} /> Create Trip
          </button>
        </div>
      </section>
      {renderStatCards()}
    </>
  );

  const renderList = () => (
    <>
      {renderHeader()}
      <section className="mb-8">
        <h2 className="font-serif text-xl font-bold text-ink-900 mb-4">Your Upcoming Itineraries</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {trips.map((trip) => {
            return (
              <SaasTripCard
                key={trip.id}
                trip={trip}
                ctaLabel="Open Workspace"
                onOpen={() => router.push(`/trips/${trip.id}`)}
                footer={
                  <div className="flex items-center justify-between gap-2 border-t border-ink-200/50 pt-2.5">
                    <button
                      type="button"
                      onClick={() => onEditTrip(trip)}
                      className="flex items-center gap-1 text-xs font-medium text-forest-600 hover:text-forest-700 transition-colors px-2 py-1 rounded hover:bg-forest-50"
                    >
                      <Pencil size={14} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTarget(trip);
                        setIsDeleteConfirmOpen(true);
                      }}
                      className="flex items-center gap-1 text-xs font-medium text-terracotta-600 hover:text-terracotta-700 hover:bg-terracotta-50 px-2 py-1 rounded transition-colors"
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                }
              />
            );
          })}
        </div>
      </section>
      {renderStatCards()}
    </>
  );

  if (loading) {
    return (
      <>
        {renderHeader()}
        <section className="mb-8">
          <h2 className="font-serif text-xl font-bold text-ink-900 mb-4">Your Upcoming Itineraries</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2].map((i) => (
              <div key={i} className="glass-card p-6 shadow-subtle animate-pulse">
                <div className="h-4 bg-ink-200 rounded-xl w-3/4 mb-2" />
                <div className="h-3 bg-ink-200 rounded-xl w-1/2 mb-4" />
                <div className="h-4 bg-ink-200 rounded-xl w-1/3 mb-2" />
                <div className="h-3 bg-ink-200 rounded-xl w-1/2" />
              </div>
            ))}
          </div>
        </section>
        {renderStatCards()}
      </>
    );
  }

  if (error) {
    return (
      <>
        {renderHeader()}
        <section className="mb-8">
          <h2 className="font-serif text-xl font-bold text-ink-900 mb-4">Your Upcoming Itineraries</h2>
          <div className="glass-card p-6 shadow-subtle text-center">
            <p className="text-ink-500 text-sm">Failed to load trips: {error}</p>
            <button
              type="button"
              onClick={retry}
              className="mt-3 inline-flex items-center gap-1 text-terracotta-500 font-medium hover:text-terracotta-600 transition-colors"
            >
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        </section>
        {renderStatCards()}
      </>
    );
  }

  if (trips.length === 0) {
    return <>{renderEmpty()}</>;
  }

  return (
    <>
      {renderList()}
      {isDeleteConfirmOpen && deleteTarget && (
        <div
          className="fixed inset-0 bg-ink-900/30 flex items-center justify-center z-[100] backdrop-blur-sm"
          onClick={() => setIsDeleteConfirmOpen(false)}
          aria-modal="true"
          role="dialog"
          aria-label="Confirm Delete"
        >
          <div
            className="glass-card p-6 w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-4">
              <AlertCircle size={24} className="text-terracotta-500" />
              <h3 className="font-serif font-bold text-lg text-ink-900">Delete Trip?</h3>
            </div>
            <p className="text-ink-500 mb-6">
              Are you sure you want to delete <strong className="text-ink-900">&quot;{deleteTarget.title}&quot;</strong>? This action cannot be undone.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(false)}
                className="border border-ink-200 text-ink-700 hover:bg-terracotta-50 hover:text-terracotta-600 rounded-xl px-4 py-2 font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsDeleteConfirmOpen(false);
                  onDelete(deleteTarget.id);
                }}
                className="bg-terracotta-500 text-white hover:bg-terracotta-600 rounded-xl px-4 py-2 font-bold transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}



