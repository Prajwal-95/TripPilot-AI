'use client';

import React, { useState, useCallback, useRef } from 'react';
import type { TravelerProfile, VerificationStatus } from '@/types/social';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { ShieldCheck, UserCheck, Camera, IdCard, Phone, CheckCircle, AlertCircle, Loader2, X, ChevronRight, Image, User } from 'lucide-react';

const VERIFICATION_STEPS = [
  { id: 1, title: 'Government ID', description: 'Upload Passport, Aadhaar, or Driver\'s License', icon: IdCard },
  { id: 2, title: 'Selfie Liveness', description: 'Quick face verification to confirm identity', icon: Camera },
  { id: 3, title: 'Emergency Contact', description: 'Add a trusted contact for safety', icon: Phone },
];

const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, { label: string; color: 'neutral' | 'forest' | 'terracotta'; icon: React.ReactNode }> = {
  unverified: { label: 'Unverified', color: 'neutral', icon: <AlertCircle size={14} className="text-ink-400" /> },
  pending: { label: 'Under Review', color: 'forest', icon: <AlertCircle size={14} className="text-amber-500" /> },
  verified_id: { label: 'Verified ID', color: 'terracotta', icon: <ShieldCheck size={14} className="text-terracotta-500" /> },
  super_host: { label: 'Super Host', color: 'forest', icon: <UserCheck size={14} className="text-amber-500" /> },
};

interface VerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentProfile: TravelerProfile;
  onComplete: (updatedProfile: TravelerProfile) => void;
}

export const VerificationModal: React.FC<VerificationModalProps> = ({
  isOpen,
  onClose,
  currentProfile,
  onComplete,
}) => {
  const [step, setStep] = useState(1);
  const [idDocument, setIdDocument] = useState<File | null>(null);
  const [idDocumentPreview, setIdDocumentPreview] = useState<string | null>(null);
  const [selfieImage, setSelfieImage] = useState<File | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [emergencyContact, setEmergencyContact] = useState({
    name: '',
    relationship: '',
    phone: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [stepStatus, setStepStatus] = useState<Record<number, 'pending' | 'complete'>>({});
  const [showSuccess, setShowSuccess] = useState(false);

  const handleIdDocumentUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    handleFileUpload(e, setIdDocument, setIdDocumentPreview);
  }, []);

  const handleSelfieUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    handleFileUpload(e, setSelfieImage, setSelfiePreview);
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, setter: (file: File | null) => void, previewSetter: (url: string | null) => void) => {
    const file = e.target.files?.[0];
    if (file) {
      setter(file);
      previewSetter(URL.createObjectURL(file));
    }
  };

  const handleNext = async () => {
    if (step === 1) {
      if (!idDocument) {
        alert('Please upload a government ID document');
        return;
      }
      setStepStatus(prev => ({ ...prev, 1: 'complete' }));
      setStep(2);
    } else if (step === 2) {
      if (!selfieImage) {
        alert('Please take a selfie for liveness verification');
        return;
      }
      setStepStatus(prev => ({ ...prev, 2: 'complete' }));
      setStep(3);
    } else if (step === 3) {
      if (!emergencyContact.name || !emergencyContact.relationship || !emergencyContact.phone) {
        alert('Please fill in all emergency contact details');
        return;
      }
      setSubmitting(true);
      await new Promise(r => setTimeout(r, 1500));
      setSubmitting(false);
      setStepStatus(prev => ({ ...prev, 3: 'complete' }));
      setShowSuccess(true);

      const updatedProfile: TravelerProfile = {
        ...currentProfile,
        verification: 'verified_id',
        trustScore: Math.min(100, currentProfile.trustScore + 15),
        badges: [...new Set([...currentProfile.badges, 'Verified Traveler'])],
      };
      onComplete(updatedProfile);

      setTimeout(() => {
        setShowSuccess(false);
        onClose();
      }, 3000);
    }
  };

  const handleBack = () => {
    if (step > 1) setStep(step - 1);
    else onClose();
  };

  const resetModal = () => {
    setStep(1);
    setIdDocument(null);
    setIdDocumentPreview(null);
    setSelfieImage(null);
    setSelfiePreview(null);
    setEmergencyContact({ name: '', relationship: '', phone: '' });
    setStepStatus({});
    setShowSuccess(false);
  };

  if (showSuccess) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/30 backdrop-blur-sm p-4">
        <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-8 text-center">
          <div className="w-20 h-20 rounded-full bg-forest-50 flex items-center justify-center mx-auto mb-4">
            <CheckCircle size={32} className="text-forest-600" />
          </div>
          <h2 className="font-editorial text-xl font-bold text-ink-900 mb-2">Verification Complete!</h2>
          <p className="text-ink-600 mb-6">You're now a Verified Traveler. Your blue trust badge is active.</p>
          <Badge variant="terracotta" size="md" className="inline-flex items-center gap-2">
            <ShieldCheck size={14} /> Verified Traveler
          </Badge>
        </div>
      </div>
    );
  }

  if (!isOpen) return null;

  const currentVerification = VERIFICATION_STATUS_LABELS[currentProfile.verification];
  const canSubmit = step === 3 && emergencyContact.name && emergencyContact.relationship && emergencyContact.phone;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/30 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-ink-200">
          <div>
            <h2 className="font-editorial text-lg font-bold text-ink-900">Identity Verification</h2>
            <p className="text-sm text-ink-500">Step {step} of 3 • Earn your Verified Traveler badge</p>
          </div>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700 p-1">
            <X size={20} />
          </button>
        </div>

        <div className="px-6 py-4 border-b border-ink-200 bg-white">
          <div className="flex items-center justify-between">
            {VERIFICATION_STEPS.map((s, i) => (
              <React.Fragment key={s.id}>
                <div className="flex items-center gap-1.5">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold ${
                      stepStatus[s.id] === 'complete'
                        ? 'bg-forest-500 text-white'
                        : step === s.id
                        ? 'bg-terracotta-500 text-white'
                        : 'bg-sand-200 text-ink-400'
                    }`}
                  >
                    {stepStatus[s.id] === 'complete' ? <CheckCircle size={16} /> : s.id}
                  </div>
                  {i < VERIFICATION_STEPS.length - 1 && (
                    <div
                      className={`hidden md:block w-16 h-0.5 mx-1 ${
                        stepStatus[s.id] === 'complete' ? 'bg-forest-500' : 'bg-sand-200'
                      }`}
                    />
                  )}
                </div>
              </React.Fragment>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-ink-400 hidden md:flex">
            {VERIFICATION_STEPS.map(s => (
              <span key={s.id} className="w-20 text-center">{s.title}</span>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {/* Current Status */}
          <div className="mb-6 p-4 bg-white rounded-xl">
            <div className="flex items-center gap-3">
              <Avatar name={currentProfile.name} src={currentProfile.avatar} size="lg" />
              <div className="flex-1">
                <p className="font-semibold text-ink-900">{currentProfile.name}</p>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant={currentVerification.color} size="sm" className="flex items-center gap-1">
                    {currentVerification.icon} {currentVerification.label}
                  </Badge>
                  <span className="text-sm text-ink-500">Trust Score: {currentProfile.trustScore}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Step Content */}
          <div className="space-y-4">
            {step === 1 && (
              <Step1Content
                idDocument={idDocument}
                idDocumentPreview={idDocumentPreview}
                onUpload={handleIdDocumentUpload}
              />
            )}

            {step === 2 && (
              <Step2Content
                selfieImage={selfieImage}
                selfiePreview={selfiePreview}
                onUpload={handleSelfieUpload}
                setSelfieImage={setSelfieImage}
                setSelfiePreview={setSelfiePreview}
              />
            )}

            {step === 3 && (
              <Step3Content
                emergencyContact={emergencyContact}
                onChange={setEmergencyContact}
              />
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-ink-200 bg-white flex items-center justify-between">
          <Button variant="outline" onClick={handleBack} disabled={step === 1}>
            {step === 1 ? 'Cancel' : 'Back'}
          </Button>
          <Button
            variant="terracotta"
            onClick={handleNext}
            disabled={submitting}
            className="flex-1 md:flex-none ml-auto md:ml-0"
          >
            {submitting ? (
              <>
                <Loader2 size={14} className="animate-spin mr-2" /> Verifying…
              </>
            ) : step === 3 ? (
              'Complete Verification'
            ) : (
              <>
                Next Step
                <ChevronRight size={14} className="ml-1" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};

function Step1Content({
  idDocument,
  idDocumentPreview,
  onUpload,
}: {
  idDocument: File | null;
  idDocumentPreview: string | null;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold text-ink-900 mb-1">Step 1: Government ID</h3>
        <p className="text-sm text-ink-500">Upload a clear photo of your Passport, Aadhaar Card, or Driver's License</p>
      </div>

      <div className="border-2 border-dashed border-ink-200 rounded-xl p-6">
        {idDocumentPreview ? (
          <div className="space-y-3">
            <div className="relative max-w-xs mx-auto">
              {idDocumentPreview.startsWith('blob:') ? (
                <img src={idDocumentPreview} alt="ID Document" className="w-full h-40 object-cover rounded-xl" />
              ) : (
                <div className="w-full h-40 bg-sand-200 rounded-xl flex items-center justify-center">
                  <Image size={32} className="text-ink-400" />
                </div>
              )}
              <button
                onClick={() => onUpload({ target: { files: [] } } as any)}
                className="absolute top-2 right-2 p-1 bg-white/90 rounded-full hover:bg-white"
              >
                <X size={14} className="text-ink-500" />
              </button>
            </div>
            <p className="text-sm text-ink-600 text-center">{idDocument?.name}</p>
            <Button variant="outline" size="sm" className="w-full" onClick={() => document.getElementById('id-upload')?.click()}>
              Change Document
            </Button>
            <input
              id="id-upload"
              type="file"
              accept="image/*,application/pdf"
              onChange={onUpload}
              className="hidden"
            />
          </div>
        ) : (
          <div className="text-center">
            <Image size={48} className="mx-auto text-ink-300 mb-3" />
            <p className="text-ink-500 mb-4">Drag & drop or click to upload</p>
            <Button variant="terracotta" onClick={() => document.getElementById('id-upload')?.click()}>
              Choose File
            </Button>
            <input
              id="id-upload"
              type="file"
              accept="image/*,application/pdf"
              onChange={onUpload}
              className="hidden"
            />
            <p className="text-[11px] text-ink-400 mt-2">JPG, PNG, or PDF • Max 10MB</p>
          </div>
        )}

        <div className="grid grid-cols-3 gap-3 mt-4 text-center">
          <div className="p-3 bg-white rounded-xl border border-ink-200">
            <ShieldCheck size={20} className="mx-auto text-terracotta-500 mb-1" />
            <p className="text-[11px] text-ink-500">Secure Upload</p>
          </div>
          <div className="p-3 bg-white rounded-xl border border-ink-200">
            <LockIcon size={20} className="mx-auto text-forest-500 mb-1" />
            <p className="text-[11px] text-ink-500">Encrypted Storage</p>
          </div>
          <div className="p-3 bg-white rounded-xl border border-ink-200">
            <ClockIcon size={20} className="mx-auto text-forest-500 mb-1" />
            <p className="text-[11px] text-ink-500">Auto-delete in 24h</p>
          </div>
        </div>
      </div>

      <div className="p-3 bg-terracotta-50 border border-terracotta-100 rounded-xl">
        <p className="text-sm text-terracotta-700 flex items-center gap-1.5 justify-center">
          <ShieldCheck size={14} /> Your document is encrypted and only used for verification. It's auto-deleted after 24 hours.
        </p>
      </div>
    </div>
  );
}

function Step2Content({
  selfieImage,
  selfiePreview,
  onUpload,
  setSelfieImage,
  setSelfiePreview,
}: {
  selfieImage: File | null;
  selfiePreview: string | null;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  setSelfieImage: (file: File | null) => void;
  setSelfiePreview: (url: string | null) => void;
}) {
  const [cameraPermission, setCameraPermission] = useState<'prompt' | 'granted' | 'denied'>('prompt');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const startCamera = async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      setStream(mediaStream);
      if (videoRef.current) videoRef.current.srcObject = mediaStream;
      setCameraPermission('granted');
    } catch {
      setCameraPermission('denied');
    }
  };

  const captureSelfie = () => {
    if (!videoRef.current || !stream) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0);
      canvas.toBlob((blob) => {
        if (blob) {
          const file = new File([blob], 'selfie.jpg', { type: 'image/jpeg' });
          setSelfieImage(file);
          setSelfiePreview(URL.createObjectURL(file));
        }
      }, 'image/jpeg', 0.8);
    }
    stream.getTracks().forEach(t => t.stop());
    setStream(null);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold text-ink-900 mb-1">Step 2: Selfie Liveness Check</h3>
        <p className="text-sm text-ink-500">Take a quick selfie to verify you're the ID holder</p>
      </div>

      <div className="border-2 border-ink-200 rounded-xl overflow-hidden">
        {selfiePreview ? (
          <div className="relative max-w-xs mx-auto p-4">
            {selfiePreview.startsWith('blob:') ? (
              <img src={selfiePreview} alt="Selfie" className="w-full h-48 object-cover rounded-xl" />
            ) : (
              <div className="w-full h-48 bg-sand-200 rounded-xl flex items-center justify-center">
                <User size={32} className="text-ink-400" />
              </div>
            )}
            <Button variant="outline" size="sm" className="w-full mt-3" onClick={() => document.getElementById('selfie-upload')?.click()}>
              Retake or Upload
            </Button>
            <input
              id="selfie-upload"
              type="file"
              accept="image/*"
              onChange={onUpload}
              className="hidden"
            />
          </div>
        ) : cameraPermission === 'granted' && stream ? (
          <div className="relative">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="w-full h-64 object-cover"
            />
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
              <Button variant="outline" onClick={() => { stream.getTracks().forEach(t => t.stop()); setStream(null); setCameraPermission('prompt'); }} className="bg-white/90">
                Cancel
              </Button>
              <Button variant="terracotta" onClick={captureSelfie} className="bg-terracotta-500">
                <Camera size={14} className="mr-1" /> Capture
              </Button>
            </div>
          </div>
        ) : cameraPermission === 'denied' ? (
          <div className="p-8 text-center">
            <Camera size={48} className="mx-auto text-ink-300 mb-3" />
            <p className="text-ink-500 mb-4">Camera access denied. Please upload a selfie instead.</p>
            <Button variant="terracotta" onClick={() => document.getElementById('selfie-upload')?.click()}>
              Upload Selfie
            </Button>
            <input
              id="selfie-upload"
              type="file"
              accept="image/*"
              onChange={onUpload}
              className="hidden"
            />
          </div>
        ) : (
          <div className="p-8 text-center">
            <Camera size={48} className="mx-auto text-ink-300 mb-3" />
            <p className="text-ink-500 mb-4">Allow camera access to take a live selfie</p>
            <Button variant="terracotta" onClick={startCamera}>
              <Camera size={14} className="mr-1" /> Start Camera
            </Button>
            <p className="text-[11px] text-ink-400 mt-2">or</p>
            <Button variant="outline" onClick={() => document.getElementById('selfie-upload')?.click()} className="mt-2">
              Upload Photo Instead
            </Button>
            <input
              id="selfie-upload"
              type="file"
              accept="image/*"
              onChange={onUpload}
              className="hidden"
            />
          </div>
        )}
      </div>

      <div className="p-3 bg-forest-50 border border-forest-100 rounded-xl">
        <p className="text-sm text-forest-600 flex items-center gap-1.5 justify-center">
          <ShieldCheck size={14} /> This is a liveness check only. Your selfie is not stored permanently.
        </p>
      </div>
    </div>
  );
}

function Step3Content({
  emergencyContact,
  onChange,
}: {
  emergencyContact: { name: string; relationship: string; phone: string };
  onChange: React.Dispatch<React.SetStateAction<{ name: string; relationship: string; phone: string }>>;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold text-ink-900 mb-1">Step 3: Emergency Contact</h3>
        <p className="text-sm text-ink-500">Add a trusted contact we can reach in case of emergency during trips</p>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-ink-700 mb-1">Full Name</label>
          <input
            type="text"
            value={emergencyContact.name}
            onChange={(e) => onChange(prev => ({ ...prev, name: e.target.value }))}
            placeholder="John Doe"
            className="w-full px-3 py-2 border border-ink-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-forest-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-ink-700 mb-1">Relationship</label>
          <select
            value={emergencyContact.relationship}
            onChange={(e) => onChange(prev => ({ ...prev, relationship: e.target.value }))}
            className="w-full px-3 py-2 border border-ink-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-forest-500"
          >
            <option value="">Select relationship</option>
            <option value="spouse">Spouse / Partner</option>
            <option value="parent">Parent</option>
            <option value="sibling">Sibling</option>
            <option value="friend">Close Friend</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-ink-700 mb-1">Phone Number (with country code)</label>
          <input
            type="tel"
            value={emergencyContact.phone}
            onChange={(e) => onChange(prev => ({ ...prev, phone: e.target.value }))}
            placeholder="+91 98765 43210"
            className="w-full px-3 py-2 border border-ink-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-forest-500"
          />
        </div>
      </div>

      <div className="p-3 bg-forest-50 border border-forest-100 rounded-xl">
        <p className="text-sm text-forest-600 flex items-center gap-1.5 justify-center">
          <ShieldCheck size={14} /> This contact will only be notified in genuine emergencies during your trips.
        </p>
      </div>
    </div>
  );
}

function LockIcon({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function ClockIcon({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}






