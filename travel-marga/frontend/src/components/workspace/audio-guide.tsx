'use client';

interface AudioGuideProps {
  activityName: string;
  transcript: string;
  open: boolean;
  onClose: () => void;
}

const DEFAULT_TRANSCRIPT =
  "Welcome to this historic site. This landmark has stood for centuries, witnessing the evolution of the city around it. As you explore, notice the intricate details in the architecture that tell stories of a bygone era. Take your time to soak in the atmosphere and imagine what life was like here generations ago.";

export function AudioGuide({ activityName, transcript = DEFAULT_TRANSCRIPT, open, onClose }: AudioGuideProps) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [showTranscript, setShowTranscript] = useState(false);

  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  const [utterance, setUtterance] = useState<SpeechSynthesisUtterance | null>(null);

  const togglePlay = () => {
    if (!synth) return;
    if (playing) {
      synth.cancel();
      setPlaying(false);
    } else {
      const u = new SpeechSynthesisUtterance(transcript);
      u.rate = speed;
      u.onend = () => setPlaying(false);
      synth.speak(u);
      setUtterance(u);
      setPlaying(true);
    }
  };

  const rewind = () => {
    if (synth) synth.cancel();
    setCurrentTime(0);
    if (playing) togglePlay();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Audio Pocket Guide"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-ink-900/60 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
      <div className="bg-white rounded-xl border border-ink-200 p-6 shadow-card w-full max-w-md transform transition-all">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-ink-900 flex items-center gap-2">
            <Headphones size={20} className="text-terracotta-500" /> Audio Guide
          </h2>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
            <X size={20} />
          </button>
        </div>

        <p className="text-sm text-ink-600 mb-4">{activityName}</p>

        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white rounded-xl p-4 border border-ink-100">
            <div className="flex items-center gap-3">
              <button
                onClick={rewind}
                className="p-2 rounded-full hover:bg-ink-100 text-ink-600"
              >
                <RotateCcw size={20} className="text-terracotta-500" /> 15s
              </button>
              <button
                onClick={togglePlay}
                className="p-3 rounded-full bg-terracotta-500 text-white hover:bg-terracotta-600 transition-colors"
              >
                {playing ? (
                  <Pause size={24} className="text-white" />
                ) : (
                  <Play size={24} className="text-white" />
                )}
              </button>
            </div>
            <div className="flex items-center gap-2 text-sm text-ink-600">
              <span>Speed</span>
              <select
                value={speed}
                onChange={(e) => setSpeed(parseFloat(e.target.value))}
                className="text-xs border rounded px-2 py-1 bg-white"
              >
                <option value={1}>1x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
              </select>
            </div>
          </div>

          <button
            onClick={() => setShowTranscript(!showTranscript)}
            className="w-full py-3 rounded-xl border border-ink-200 text-ink-600 font-medium hover:bg-sand-100 transition-colors flex items-center justify-center gap-2"
          >
            {showTranscript ? 'Hide' : 'Show'} Transcript
            <ChevronDown size={16} />
          </button>

          {showTranscript && (
            <div className="bg-white rounded-xl p-4 border border-ink-100 max-h-64 overflow-y-auto text-sm text-ink-700 leading-relaxed">
              {transcript}
            </div>
          )}
        </div>

        <div className="mt-4 text-xs text-ink-400 text-center">
          Powered by browser Web Speech API · Works offline after first load
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { X, Headphones, Play, Pause, RotateCcw, ChevronDown } from 'lucide-react';



