'use client';

interface ToastProps {
  toast: string;
}

export function Toast({ toast }: ToastProps) {
  if (!toast) return null;
  return (
    <div className="fixed bottom-6 right-6 bg-forest-500 text-white px-4 py-3 rounded-xl shadow-card max-w-sm">
      {toast}
    </div>
  );
}

