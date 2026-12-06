'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/auth-context'
import { supabaseApi } from '@/lib/supabase-api'
import type { Trip } from '@/types/api'
import { TripFormModal } from './components/TripFormModal'
import { DashboardLayout } from './components/DashboardLayout'
import { TripsTab } from './components/tabs/TripsTab'
import { DashboardTrustSections } from '@/components/dashboard/DashboardTrustSections'

export default function DashboardPage() {
  const router = useRouter()
  const { isAuthenticated, isReady, isLoading } = useAuth()

  const [activeTripId, setActiveTripId] = useState<string>('')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [editTrip, setEditTrip] = useState<Trip | null>(null)
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Trip | null>(null)
  const [trips, setTrips] = useState<Trip[]>([])
  const [tripsLoading, setTripsLoading] = useState(true)
  const [tripsError, setTripsError] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    if (isReady && !isAuthenticated && !isLoading) {
      router.replace('/login')
    }
  }, [isReady, isAuthenticated, isLoading, router])

  const loadUserTrips = async () => {
    setTripsLoading(true)
    setTripsError(null)
    try {
      const result = await supabaseApi.supabaseListTrips()
      const items = result.items || []
      setTrips(items)
      setActiveTripId((prev) => prev || items[0]?.id || '')
    } catch (err) {
      setTripsError(err instanceof Error ? err.message : 'Failed to load trips')
    } finally {
      setTripsLoading(false)
    }
  }

  useEffect(() => {
    loadUserTrips()
  }, [])

  if (!isReady || isLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <p className="text-xs text-ink-500 uppercase tracking-wider">Loading</p>
      </div>
    )
  }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 4000)
  }

  const handleCreate = (created: Trip) => {
    setTrips((t) => [created, ...t])
    setActiveTripId(created.id || '')
  }

  const handleUpdate = (updated: Trip) => {
    setTrips((t) => t.map((t) => (t.id === updated.id ? updated : t)))
    if (activeTripId === updated.id) setActiveTripId(updated.id)
  }

  const handleDelete = async (tripId: string) => {
    const target = trips.find((t) => t.id === tripId)
    if (!target) return
    const remaining = trips.filter((t) => t.id !== tripId)
    setTrips(remaining)
    if (activeTripId === tripId) setActiveTripId(remaining[0]?.id || '')
    try {
      await supabaseApi.supabaseDeleteTrip(tripId)
      showToast('Trip deleted successfully.')
    } catch (err: any) {
      setTrips((t) => [target, ...remaining])
      const status = err?.status ? ` (HTTP ${err.status})` : ''
      showToast(`Failed to delete trip${status}: ${err?.message || 'Request failed'}`)
    }
  }

  return (
    <>
      <DashboardLayout
        activeTab="trips"
        setActiveTab={() => {}}
        name=""
        settingsOpen={settingsOpen}
        setSettingsOpen={setSettingsOpen}
        toast={toast}
      >
        <TripsTab
          name=""
          trips={trips}
          loading={tripsLoading}
          error={tripsError}
          retry={loadUserTrips}
          isCreateModalOpen={isCreateModalOpen}
          setIsCreateModalOpen={setIsCreateModalOpen}
          isEditModalOpen={isEditModalOpen}
          setIsEditModalOpen={setIsEditModalOpen}
          editTrip={editTrip}
          onEditTrip={(t) => {
            setEditTrip(t)
            router.push(`/trips/new?edit=${t.id}`)
          }}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
          onDelete={handleDelete}
          isDeleteConfirmOpen={isDeleteConfirmOpen}
          setIsDeleteConfirmOpen={setIsDeleteConfirmOpen}
          deleteTarget={deleteTarget}
          setDeleteTarget={setDeleteTarget}
          onToast={showToast}
        />
        <DashboardTrustSections />
      </DashboardLayout>

      <TripFormModal
        open={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        mode="create"
        onSave={handleCreate}
        onToast={showToast}
      />
    </>
  )
}