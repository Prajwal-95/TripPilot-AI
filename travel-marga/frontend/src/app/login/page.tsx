'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/context/auth-context'
import { useSearchParams } from 'next/navigation'
import { LoginForm } from '@/components/login/LoginForm'

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="h-screen flex items-center justify-center bg-white">Loading...</div>}>
      <LoginPageContent />
    </Suspense>
  );
}

function LoginPageContent() {
  const { isAuthenticated, user } = useAuth();
  const searchParams = useSearchParams();
  const fromLogout = searchParams.get('from') === 'logout';
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stage, setStage] = useState<'video' | 'reveal'>('video');
  const [showImageBg, setShowImageBg] = useState(false);

  useEffect(() => {
    if (fromLogout) {
      setShowImageBg(true);
      setStage('reveal');
      return;
    }

    const timeouts: ReturnType<typeof setTimeout>[] = [];
    const showBg = () => setShowImageBg(true);
    const reveal = () => setStage((s) => (s === 'video' ? 'reveal' : s));

    const fallbackReveal = setTimeout(() => {
      showBg();
      timeouts.push(setTimeout(reveal, 500));
    }, 9500);
    timeouts.push(fallbackReveal);

    const video = videoRef.current;

    const scheduleFromDuration = () => {
      if (!video || !Number.isFinite(video.duration)) return;
      clearTimeout(fallbackReveal);
      const bgDelay = Math.max((video.duration - 2.5) * 1000, 0);
      const revealDelay = Math.max((video.duration - 2) * 1000, 0);
      timeouts.push(setTimeout(showBg, bgDelay));
      timeouts.push(setTimeout(reveal, revealDelay));
    };

    const checkTime = () => {
      if (!video || !Number.isFinite(video.duration)) return;
      const remaining = video.duration - video.currentTime;
      if (remaining <= 2.5) showBg();
      if (remaining <= 2) reveal();
    };

    const onError = () => {
      clearTimeout(fallbackReveal);
      showBg();
      timeouts.push(setTimeout(reveal, 500));
    };

    if (video) {
      video.addEventListener('timeupdate', checkTime);
      video.addEventListener('loadedmetadata', scheduleFromDuration);
      video.addEventListener('ended', reveal);
      video.addEventListener('error', onError);
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(onError);
      }
      if (video.readyState >= 1) scheduleFromDuration();
    }

    return () => {
      timeouts.forEach(clearTimeout);
      if (video) {
        video.removeEventListener('timeupdate', checkTime);
        video.removeEventListener('loadedmetadata', scheduleFromDuration);
        video.removeEventListener('ended', reveal);
        video.removeEventListener('error', onError);
      }
    };
  }, [fromLogout]);

  const isRevealing = stage === 'reveal';

  return (
    <main className="relative h-screen w-full overflow-hidden bg-[#FFFFFF]">
      {!fromLogout && (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          preload="auto"
          className="absolute inset-0 z-0 h-full w-full object-cover brightness-110"
        >
          <source src="/videos/final_dpre.mp4" type="video/mp4" />
        </video>
      )}

      <img
        src="/videos/image_62fcd155.jpg"
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 z-[5] h-full w-full object-cover transition-opacity duration-1000 ${
          showImageBg ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div className="absolute inset-0 z-10 bg-white/10" />

      <div
        className={`fixed inset-y-0 right-0 z-50 flex w-full items-center justify-center px-4 py-6 transition-all duration-1000 ease-out md:w-[46%] md:px-10 lg:px-16 ${
          isRevealing
            ? 'pointer-events-auto translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-12 opacity-0'
        }`}
      >
        <div className="w-full max-w-[420px] overflow-hidden rounded-xl border border-#ECE5D8 bg-white shadow-card">
          <div className="h-1.5 w-full bg-[#F3ECE0]" />
          {isAuthenticated && (
            <div className="flex items-center justify-between gap-2 border-b border-#ECE5D8 bg-sand-50 px-4 py-2.5 text-xs">
              <span className="truncate text-ink-600">
                Signed in as <span className="font-semibold text-ink-900">{user?.display_name || user?.email}</span>
              </span>
              <Link
                href="/dashboard"
                className="shrink-0 rounded-lg bg-forest-500 px-2.5 py-1 font-semibold text-white hover:bg-forest-600"
              >
                Go to Dashboard
              </Link>
            </div>
          )}
          <div className="p-6 md:p-7">
            <Suspense fallback={<div className="mx-auto h-8 w-8 animate-pulse rounded-full bg-terracotta-500" />}>
              <LoginForm />
            </Suspense>
          </div>
        </div>
      </div>
    </main>
  );
}
