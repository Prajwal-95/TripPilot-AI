'use client';

import React, { useState } from 'react';
import type { PostcardDesign } from '@/types/trip-extensions';
import type { TaggedPhoto } from '@/types/features';
import { MOCK_POSTCARD_DESIGN, MOCK_TAGGED_PHOTOS } from '@/lib/mock-data';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Image, Send, Download, X, RotateCcw, MapPin } from 'lucide-react';

interface PostcardCreatorProps {
  onClose?: () => void;
  photo?: TaggedPhoto;
}

const CARD_W = 320;
const CARD_H = 220;

export function PostcardCreator({ onClose, photo }: PostcardCreatorProps) {
  const [open, setOpen] = useState(true);
  const [flipped, setFlipped] = useState(false);
  const [design, setDesign] = useState<PostcardDesign>({
    ...MOCK_POSTCARD_DESIGN,
    photoUrl: photo?.url ?? MOCK_POSTCARD_DESIGN.photoUrl,
  });

  if (!open && onClose) return null;

  return (
    <Card className="fixed inset-0 z-50 bg-white overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
        <h2 className="font-editorial text-lg font-semibold text-ink-900">Send a postcard</h2>
        <button onClick={() => { setOpen(false); onClose?.(); }} className="text-ink-400 hover:text-ink-700">
          <X size={20} />
        </button>
      </div>

      <div className="flex-1 p-6 flex items-center justify-center">
        <div className="relative w-[320px] h-[220px] perspective-1000">
          {/* Front */}
          <div
            className={`absolute inset-0 bg-white border-4 border-terracotta-200 rounded-xl shadow-card backface-hidden transition-transform duration-700 ${
              flipped ? 'rotate-y-180' : ''
            }`}
            style={{ backfaceVisibility: 'hidden' }}
          >
            <img
              src={design.photoUrl}
              alt="Postcard photo"
              className="w-full h-full object-cover rounded-xl border-4 border-terracotta-100"
            />
            <div className="absolute bottom-4 left-4 right-4 p-3 bg-ink-900/30 text-white rounded-xl">
              <p className="text-sm font-semibold">{design.recipientName}</p>
              <p className="text-xs text-white/90">{design.recipientAddress.split(',')[0]}</p>
            </div>
            <div className="absolute top-4 right-4 p-2 bg-white/90 rounded-full text-terracotta-700 font-bold text-xs">
              ✓
            </div>
          </div>
          {/* Back */}
          <div
            className={`absolute inset-0 bg-white border-4 border-terracotta-200 rounded-xl shadow-card backface-hidden transition-transform duration-700 ${
              flipped ? '' : '-rotate-y-180'
            }`}
            style={{ backfaceVisibility: 'hidden' }}
          >
            <div className="h-full p-4 flex flex-col">
              <div className="flex gap-1 h-4 mb-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-0.5 flex-1 bg-terracotta-200" />
                ))}
              </div>
              <div className="flex-1 border-b border-ink-200 mb-2">
                <textarea
                  defaultValue={design.message}
                  className="w-full h-full resize-none bg-transparent text-sm text-ink-800 outline-none font-serif italic"
                  rows={6}
                />
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-ink-400 uppercase mb-1">To</p>
                  <p className="text-ink-800 font-medium">{design.recipientName}</p>
                  <p className="text-ink-500">{design.recipientAddress}</p>
                </div>
                <div className="flex flex-col items-end">
                  <p className="text-ink-400 uppercase mb-1">Stamp</p>
                  <span className="text-2xl">🌍</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-ink-200 bg-white p-3 flex items-center justify-between">
        <button
          onClick={() => setFlipped(!flipped)}
          className="flex items-center gap-1.5 text-sm text-terracotta-600 hover:text-terracotta-700"
        >
          <RotateCcw size={14} /> Flip card
        </button>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="h-8" onClick={() => window.print()}>
            <Download size={14} className="mr-1.5" /> Download printable
          </Button>
          <Button size="sm" variant="terracotta" className="h-8">
            <Send size={14} className="mr-1.5" /> Send digital
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function PostcardButton({ photo }: { photo?: TaggedPhoto }) {
  return (
    <Button size="sm" variant="outline" className="h-8 gap-1.5">
      <Image size={14} className="mr-1" /> Postcard
    </Button>
  );
}



