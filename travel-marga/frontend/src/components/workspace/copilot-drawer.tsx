'use client';

import React, { useState } from 'react';
import type { CopilotReply } from '@/types/api';
import { Button } from '../ui/button';
import { Sparkles, X, Loader2, CheckCircle } from 'lucide-react';

interface CopilotDrawerProps {
  open: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  onSend: (prompt: string) => Promise<CopilotReply | null>;
  onApplyAction?: (action: { label?: string; action?: string; action_type?: string; payload?: Record<string, any> }) => void;
  suggestions?: string[];
  isOptimizing?: boolean;
}

export const CopilotDrawer: React.FC<CopilotDrawerProps> = ({
  open,
  onClose,
  onOpenChange,
  onSend,
  onApplyAction,
  isOptimizing = false,
  suggestions = [
    'Swap day 2 and day 3 because of heavy rain forecast',
    'Optimize the route for day 2 to minimize walking distance',
    'Add a food stop near the museum',
    'Check weather for the second half of the trip',
  ],
}) => {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<CopilotReply | null>(null);

  const handleSend = async () => {
    const text = prompt.trim();
    if (!text || loading) return;
    setLoading(true);
    setReply(null);
    try {
      const r = await onSend(text);
      setReply(r);
    } finally {
      setLoading(false);
    }
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <aside
      className={`fixed top-0 right-0 h-full w-full max-w-md bg-white border-l border-ink-200 shadow-card z-40 transform transition-transform duration-300 ease-out flex flex-col ${
        open ? 'translate-x-0' : 'translate-x-full'
      }`}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-ink-200 bg-white">
        <div className="inline-flex items-center gap-2">
          <Sparkles size={18} className="text-terracotta-500" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Trip Copilot</h2>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-md text-ink-400 hover:bg-sand-100 hover:text-ink-700"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="rounded-xl border border-ink-200 bg-white shadow-subtle p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold mb-2">
            Suggested prompts
          </p>
          <div className="flex flex-col gap-1.5">
            {suggestions.map((s, i) => (
              <button
                key={i}
                onClick={() => setPrompt(s)}
                className="text-left text-[13px] text-ink-700 hover:text-terracotta-700 hover:bg-sand-100 rounded-md px-2.5 py-1.5 transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl border border-ink-200 bg-white shadow-subtle p-6 flex flex-col items-center text-center gap-2">
            <Loader2 size={22} className="text-terracotta-500 animate-spin" />
            <p className="text-sm text-ink-600">Copilot is thinking…</p>
          </div>
        ) : reply ? (
          <div className="rounded-xl border border-ink-200 bg-white shadow-subtle p-3.5 space-y-3">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-forest-600 bg-forest-50 border border-forest-100 rounded-full px-2 py-0.5">
              <CheckCircle size={12} /> Copilot response
            </div>
            {reply.error ? (
              <p className="text-sm text-terracotta-700">Error: {reply.error}</p>
            ) : (
              <p className="text-sm text-ink-700 leading-relaxed">{reply.summary}</p>
            )}
            {(reply.suggested_actions ?? []).length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">
                  Suggested actions
                </p>
                {reply.suggested_actions.map((a, i) => (
                  <div key={i} className="flex items-center justify-between gap-2">
                    <p className="text-sm text-ink-700">{a.label || a.action}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onApplyAction?.(a)}
                    >
                      Apply
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>

      <div className="border-t border-ink-200 p-3 bg-white">
        <div className="flex items-end gap-2">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Ask Copilot to optimize, swap days, or check weather…"
            rows={2}
            className="flex-1 resize-none rounded-md border border-ink-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest-500"
          />
          <Button size="sm" variant="terracotta" onClick={handleSend} disabled={!prompt.trim() || loading}>
            <Sparkles size={14} />
            Send
          </Button>
        </div>
      </div>
    </aside>
  );
};



