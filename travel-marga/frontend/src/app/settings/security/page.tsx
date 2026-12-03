'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { UserSecuritySettings } from '@/types/profile-security';
import { MOCK_PROFILE_SECURITY } from '@/lib/mock-profile-security';
import {
  ShieldCheck,
  Smartphone,
  Command,
  Loader2,
  X,
  RefreshCw,
  Phone,
  AlertCircle,
  CheckCircle2,
  LogOut,
  User,
} from 'lucide-react';

export default function SecurityPage() {
  const security = MOCK_PROFILE_SECURITY.security;
  const [twoFactor, setTwoFactor] = useState(security.twoFactorEnabled);
  const [setupOpen, setSetupOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revealing, setRevealing] = useState<string | null>(null);
  const [qrGenerated, setQrGenerated] = useState(false);

  const backupCodes = ['8XJ2-M9PQ', '4WZ1-K7TL', 'B3V8-N2HR', '9MFP-5YGD', 'L6RQ-1WZ9'];

  const toggle2FA = useCallback(() => {
    setTwoFactor((prev) => {
      const next = !prev;
      if (next) setSetupOpen(true);
      return next;
    });
  }, []);

  const handleRevokeAll = useCallback(() => {
    setRevokeOpen(true);
  }, []);

  const confirmRevoke = useCallback(() => {
    setRevokeOpen(false);
  }, []);

  const toggleReveal = useCallback((sessionId: string) => {
    setRevealing((prev) => (prev === sessionId ? null : sessionId));
  }, []);

  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <header className="mb-8">
          <h1 className="font-serif text-3xl font-bold text-ink-900">Security & 2FA</h1>
          <p className="text-ink-500 mt-1">Protect your Travel Marga account, devices, and sessions.</p>
        </header>

        {/* Two-Factor Authentication */}
        <Card variant="elevated" className="mb-6 p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-lg font-serif font-bold text-ink-900 flex items-center gap-2">
                <ShieldCheck size={18} className="text-terracotta-500" /> Two-Factor Authentication
              </h2>
              <p className="text-sm text-ink-500 mt-1">Add a second layer of protection with an authenticator app.</p>
            </div>
            <Button
              size="sm"
              variant={twoFactor ? 'terracotta' : 'outline'}
              onClick={toggle2FA}
              className="gap-1.5"
            >
              {twoFactor ? 'Enabled' : 'Set Up 2FA'}
            </Button>
          </div>

          {twoFactor ? (
            <div className="grid md:grid-cols-2 gap-6">
              <div className="p-4 rounded-xl border border-ink-200 bg-white">
                <p className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold mb-3">Authenticator App</p>
                <div className="flex items-center gap-3 text-sm text-ink-700">
                  <Smartphone size={16} className="text-forest-500" />
                  <span>Google Authenticator · Authy · 1Password</span>
                </div>
                <p className="text-xs text-ink-500 mt-3">Codes refresh every 30 seconds.</p>
              </div>
              <div className="p-4 rounded-xl border border-ink-200 bg-white">
                <p className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold mb-3">Recovery Codes</p>
                <div className="flex flex-wrap gap-2 mb-3">
                  {backupCodes.map((code) => (
                    <span key={code} className="px-2.5 py-1 rounded bg-white border border-ink-200 text-xs font-mono text-ink-700">
                      {code}
                    </span>
                  ))}
                </div>
                <Button size="sm" variant="outline" onClick={() => setRecoveryOpen(true)}>
                  <RefreshCw size={14} className="mr-1.5" /> Regenerate Codes
                </Button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-ink-200 rounded-xl p-4">
              <p className="text-sm text-ink-500">Enable 2FA to require a one-time code from your authenticator app on each new device login.</p>
            </div>
          )}
        </Card>

        {/* Passkeys */}
        <Card variant="elevated" className="mb-6 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-serif font-bold text-ink-900 flex items-center gap-2">
              <Command size={18} className="text-ink-500" /> Passkeys & Biometrics
            </h2>
            <Badge variant="outline" size="sm">{security.passkeysCount} registered</Badge>
          </div>
          <p className="text-sm text-ink-500 mb-4">Register FaceID, TouchID, or Windows Hello for password-free sign-in.</p>
          <div className="grid md:grid-cols-2 gap-3">
            <Button size="sm" variant="outline" className="w-full justify-between gap-2">
              <span>Register FaceID / TouchID</span>
              <PlusIcon size={14} />
            </Button>
            <Button size="sm" variant="outline" className="w-full justify-between gap-2">
              <span>Register Windows Hello</span>
              <PlusIcon size={14} />
            </Button>
          </div>
        </Card>

        {/* Active Sessions */}
        <Card variant="elevated" className="mb-6 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-serif font-bold text-ink-900 flex items-center gap-2">
              <User size={18} className="text-ink-500" /> Active Sessions & Devices
            </h2>
            <Button size="sm" variant="outline" onClick={handleRevokeAll} className="gap-1.5 text-[11px]">
              <AlertCircle size={14} className="text-terracotta-500" /> Revoke All Others
            </Button>
          </div>
          <div className="space-y-3">
            {security.activeSessions.map((session) => (
              <div key={session.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-ink-200 bg-white hover:bg-sand-100 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-sand-100 flex items-center justify-center text-ink-600 font-medium">
                    {session.isCurrent ? '💻' : '📱'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink-800 truncate">{session.device}</p>
                    <p className="text-[11px] text-ink-500 truncate">{session.browser} · {session.ip}</p>
                  </div>
                  <span className="text-[10px] font-semibold text-ink-400">{session.location}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={session.isCurrent ? 'forest' : 'outline'}
                    size="sm"
                    className={`text-[10px] ${session.isCurrent ? 'bg-forest-50 text-forest-600 border-forest-100' : ''}`}
                  >
                    {session.isCurrent ? 'Current Device' : 'Inactive'}
                  </Badge>
                  <span className="text-[10px] text-ink-400">{session.lastActive}</span>
                  {!session.isCurrent && (
                    <button
                      onClick={() => toggleReveal(session.id)}
                      className="text-ink-400 hover:text-terracotta-600"
                      aria-label={`Revoke ${session.device}`}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Security Audit Feed */}
        <Card variant="elevated" className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-serif font-bold text-ink-900 flex items-center gap-2">
              <AlertCircle size={18} className="text-terracotta-500" /> Security Audit Feed
            </h2>
            <Link href="/profile" className="text-xs text-terracotta-500 hover:underline">
              Back to Profile →
            </Link>
          </div>
          <div className="space-y-3">
            {security.auditLogs.map((log) => {
              const statusStyle: Record<string, string> = {
                success: 'text-forest-600 bg-forest-50 border-forest-100',
                failed: 'text-terracotta-600 bg-terracotta-50 border-terracotta-100',
                warning: 'text-amber-600 bg-amber-50 border-amber-100',
              };
              return (
                <div key={log.id} className={`flex items-start justify-between gap-3 p-3 rounded-xl border transition-colors ${statusStyle[log.status] ?? ''}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink-800">{log.event}</p>
                    <p className="text-[11px] text-ink-500">{log.timestamp} · {log.ip}</p>
                  </div>
                  <Badge variant="outline" size="sm" className={`text-[10px] ${statusStyle[log.status] ?? ''}`}>
                    {log.status}
                  </Badge>
                </div>
              );
            })}
          </div>
        </Card>

        {/* 2FA Setup Modal */}
        {setupOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/60 backdrop-blur-sm" onClick={() => setSetupOpen(false)}>
            <div className="bg-white rounded-xl shadow-card w-full max-w-md mx-4 p-1 border border-ink-200 flex flex-col" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-6 py-4 border-b border-#ECE5D8">
                <h2 className="font-serif text-lg font-bold text-ink-900">Set Up Authenticator App</h2>
                <button onClick={() => setSetupOpen(false)} className="text-ink-400 hover:text-ink-900">
                  <X size={20} />
                </button>
              </div>
              <div className="p-6 space-y-5">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-32 h-32 bg-sand-100 border-2 border-dashed border-ink-200 rounded-xl flex items-center justify-center relative">
                    {!qrGenerated ? (
                      <div className="text-4xl">📱</div>
                    ) : (
                      <>
                        <div className="absolute inset-0 flex items-center justify-center">
                          <svg className="w-24 h-24" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <rect width="100" height="100" fill="#000" />
                            <rect x="20" y="20" width="20" height="20" fill="#fff" />
                            <rect x="60" y="20" width="20" height="20" fill="#fff" />
                            <rect x="20" y="60" width="20" height="20" fill="#fff" />
                            <rect x="45" y="45" width="10" height="10" fill="#fff" />
                          </svg>
                        </div>
                        <span className="text-[10px] text-ink-400 absolute -bottom-4">Scan with authenticator app</span>
                      </>
                    )}
                  </div>
                  {!qrGenerated ? (
                    <Button size="sm" variant="terracotta" onClick={() => setQrGenerated(true)}>
                      <Loader2 size={14} className="animate-spin mr-1.5" /> Generate QR Code
                    </Button>
                  ) : (
                    <div className="text-[11px] text-ink-500 text-center">
                      Scan the code, then enter the 6-digit code from your app to verify.
                    </div>
                  )}
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <Button size="sm" variant="outline" onClick={() => setSetupOpen(false)}>
                    Skip for Now
                  </Button>
                  <Button size="sm" variant="terracotta" disabled={!qrGenerated}>
                    Continue
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Recovery Codes Modal */}
        {recoveryOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/60 backdrop-blur-sm" onClick={() => setRecoveryOpen(false)}>
            <div className="bg-white rounded-xl shadow-card w-full max-w-md mx-4 p-1 border border-ink-200 flex flex-col" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-6 py-4 border-b border-#ECE5D8">
                <h2 className="font-serif text-lg font-bold text-ink-900">Backup Recovery Codes</h2>
                <button onClick={() => setRecoveryOpen(false)} className="text-ink-400 hover:text-ink-900">
                  <X size={20} />
                </button>
              </div>
              <div className="p-6">
                <p className="text-sm text-ink-500 mb-4">Store these somewhere safe. Each code can be used once if you lose access to your authenticator app.</p>
                <div className="grid grid-cols-2 gap-2 mb-4">
                  {backupCodes.map((code) => (
                    <div key={code} className="px-2.5 py-2 rounded bg-white border border-ink-200 text-sm font-mono text-ink-700 text-center">
                      {code}
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <Button size="sm" variant="terracotta" onClick={() => setRecoveryOpen(false)}>
                    I've Saved These
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Revoke Sessions Confirmation */}
        {revokeOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/60 backdrop-blur-sm" onClick={() => setRevokeOpen(false)}>
            <div className="bg-white rounded-xl shadow-card w-full max-w-md mx-4 p-1 border border-ink-200 flex flex-col" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-6 py-4 border-b border-#ECE5D8">
                <h2 className="font-serif text-lg font-bold text-ink-900">Revoke All Other Sessions</h2>
                <button onClick={() => setRevokeOpen(false)} className="text-ink-400 hover:text-ink-900">
                  <X size={20} />
                </button>
              </div>
              <div className="p-6">
                <p className="text-sm text-ink-500 mb-4">This will sign out every device except your current one. You'll need to re-authenticate on each.</p>
                <div className="flex justify-end gap-3">
                  <Button size="sm" variant="outline" onClick={() => setRevokeOpen(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" variant="terracotta" onClick={confirmRevoke}>
                    Revoke All Others
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PlusIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}



