'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    // Always start at the login experience so the intro animation plays and the
    // sign-in form is shown. Authenticated users get a "Go to Dashboard" shortcut
    // on the login screen instead of being bounced straight to the dashboard
    // (which previously cut the animation off mid-way).
    router.replace('/login');
  }, [router]);

  return null;
}

