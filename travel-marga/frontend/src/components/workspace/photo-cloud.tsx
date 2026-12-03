'use client';

import React, { useCallback, useState } from 'react';
import type { TaggedPhoto } from '@/types/features';
import { MOCK_TAGGED_PHOTOS } from '@/lib/mock-data';
import { uploadMedia } from '@/lib/services/upload-service';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Image, Upload, Star, X, Loader2 } from 'lucide-react';

interface PhotoCloudProps {
  tripId: string;
}

const ACTIVITY_FILTERS = ['All', 'Sea Link Drive', 'Gateway of India', 'Elephanta Caves', 'Museum'];

export function PhotoCloud({ tripId }: PhotoCloudProps) {
  const [filter, setFilter] = useState<string>('All');
  const [selected, setSelected] = useState<string | null>(null);
  const [uploading, setUploading] = useState<boolean>(false);
  const [userPhotos, setUserPhotos] = useState<TaggedPhoto[]>([]);

  const photos = MOCK_TAGGED_PHOTOS.filter(
    (p) => filter === 'All' || p.linkedActivityId === filter.toLowerCase().replace(/\s+/g, '_')
  );

  const allPhotos = [...photos, ...userPhotos];

  const openLightbox = (url: string) => {
    setSelected(url);
  };

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await uploadMedia(file);
      const newPhoto: TaggedPhoto = {
        id: `user_${Date.now()}`,
        linkedActivityId: 'all',
        url,
        caption: file.name,
        uploadedBy: 'You',
        likes: 0,
        timestamp: new Date().toISOString(),
      };
      setUserPhotos((prev) => [newPhoto, ...prev]);
    } catch (err) {
      console.error('Upload failed:', err);
      // uploadMedia falls back to a local Object URL internally, so this is a last resort
      const fallbackUrl = URL.createObjectURL(file);
      const newPhoto: TaggedPhoto = {
        id: `user_${Date.now()}`,
        linkedActivityId: 'all',
        url: fallbackUrl,
        caption: file.name,
        uploadedBy: 'You',
        likes: 0,
        timestamp: new Date().toISOString(),
      };
      setUserPhotos((prev) => [newPhoto, ...prev]);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }, []);

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-bold text-ink-900 flex items-center gap-2">
            <Image size={20} className="text-terracotta-500" /> Group Photo Cloud
          </h2>
          <p className="text-sm text-ink-600">{allPhotos.length} photos shared</p>
        </div>
        <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-ink-200 text-sm text-ink-600 hover:bg-sand-100 transition-colors cursor-pointer">
          {uploading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Upload size={16} />
          )}
          <span>{uploading ? 'Uploading…' : 'Upload'}</span>
          <input
            type="file"
            accept="image/*"
            onChange={handleUpload}
            className="hidden"
            disabled={uploading}
          />
        </label>
      </div>

      <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
        {ACTIVITY_FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              filter === f
                ? 'bg-terracotta-100 text-terracotta-700 border-terracotta-200'
                : 'bg-white text-ink-600 border-ink-100 hover:bg-sand-100'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
        {allPhotos.map((p) => (
          <div
            key={p.id}
            className="aspect-square relative overflow-hidden rounded-xl border border-ink-200 group cursor-pointer"
            onClick={() => openLightbox(p.url)}
          >
            <img
              src={p.url}
              alt={p.caption}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
            />
            <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-ink-900/90 to-transparent">
              <p className="text-sm text-white font-medium line-clamp-1">{p.caption}</p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-xs text-ink-200">{p.uploadedBy}</span>
                <span className="text-xs text-amber-200 flex items-center gap-1">
                  <Star size={10} className="fill-amber-400" /> {p.likes}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/90 backdrop-blur"
          onClick={() => setSelected(null)}
        >
          <div className="relative w-full max-w-2xl max-h-[80vh] flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setSelected(null)}
              className="absolute top-4 right-4 text-white text-2xl"
            >
              <X size={24} />
            </button>
            <img src={selected} alt="Full resolution" className="max-w-full max-h-[70vh] object-contain rounded-xl border border-white/20" />
          </div>
        </div>
      )}
    </Card>
  );
}




