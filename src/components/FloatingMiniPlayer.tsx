import React from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Maximize2,
  Pause,
  Play,
} from 'lucide-react';
import type { ChatMessage, ParsedChatArchive } from '../types/chatArchive';
import { formatChatDayShortPersian } from '../utils/chatArchive';
import { toPersianDigits } from '../utils/blogLogic';

interface FloatingMiniPlayerProps {
  archive: ParsedChatArchive;
  activeMessage: ChatMessage | null;
  currentIndex: number;
  totalCount: number;
  progressPct: number;
  isPlaying: boolean;
  minimized: boolean;
  onToggleMinimize: () => void;
  onTogglePlay: () => void;
  onStep: (delta: number) => void;
  onOpenStudio: () => void;
}

export const FloatingMiniPlayer: React.FC<FloatingMiniPlayerProps> = ({
  archive,
  activeMessage,
  currentIndex,
  totalCount,
  progressPct,
  isPlaying,
  minimized,
  onToggleMinimize,
  onTogglePlay,
  onStep,
  onOpenStudio,
}) => {
  if (!activeMessage || totalCount === 0) return null;

  const sender = activeMessage.from ? archive.usersById[activeMessage.from] : undefined;
  const senderName =
    activeMessage.type === 'service'
      ? 'رویداد گروه'
      : sender?.name ?? activeMessage.from ?? 'پیام';
  const senderColor = sender?.color ?? '#3d8b59';

  if (minimized) {
    return (
      <div
        role="region"
        aria-label="مینی‌پلیر جمع‌شده"
        className="fixed bottom-[64px] left-3 lg:bottom-5 lg:left-6 z-20 flex items-center gap-1.5"
      >
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'توقف پخش استودیو' : 'پخش سریع استودیو'}
          className="pixel-btn-primary w-11 h-11 rounded-full shadow-lg flex items-center justify-center"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-label="باز کردن مینی‌پلیر"
          className="pixel-btn h-10 px-2.5 rounded-full shadow-lg inline-flex items-center gap-1 text-[11px] font-bold"
        >
          <Disc3 className={`w-3.5 h-3.5 text-[var(--app-accent)] ${isPlaying ? 'animate-spin' : ''}`} />
          <span className="tabular-nums">{toPersianDigits(currentIndex + 1)}</span>
          <Maximize2 className="w-3 h-3 opacity-70" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="مینی‌پلیر شناور"
      className="fixed bottom-[64px] left-2.5 right-2.5 lg:left-6 lg:right-auto lg:bottom-5 lg:w-[400px] z-20"
    >
      <div className="pixel-card px-2.5 py-1.5 shadow-xl bg-[var(--app-surface)]/95 backdrop-blur-md overflow-hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'توقف پخش' : 'پخش خودکار'}
              className="pixel-btn-primary w-9 h-9 flex items-center justify-center shrink-0"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onStep(-1)}
              disabled={currentIndex === 0}
              aria-label="پیام قبلی در مینی‌پلیر"
              className="pixel-btn w-8 h-8 flex items-center justify-center disabled:opacity-40"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onStep(1)}
              disabled={currentIndex >= totalCount - 1}
              aria-label="پیام بعدی در مینی‌پلیر"
              className="pixel-btn w-8 h-8 flex items-center justify-center disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenStudio}
            className="flex-1 min-w-0 text-right px-1 py-0.5 rounded-[4px] hover:bg-[var(--app-surface-muted)] transition-colors"
            aria-label="رفتن به صفحه پلیر استودیو"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: senderColor }}
                aria-hidden="true"
              />
              <span className="text-[11px] font-extrabold text-[var(--app-text)] truncate">
                <bdi>{senderName}</bdi>
              </span>
              <span className="text-[10px] text-[var(--app-text-muted)] whitespace-nowrap shrink-0">
                · {formatChatDayShortPersian(activeMessage.day)}
              </span>
            </div>
            <div className="text-[10px] text-[var(--app-text-subtle)] truncate">
              {activeMessage.text || (activeMessage.photo ? 'تصویر' : 'پیام')} ·{' '}
              <span className="font-mono-retro tabular-nums">
                {toPersianDigits(currentIndex + 1)}/{toPersianDigits(totalCount)}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={onToggleMinimize}
            aria-label="جمع کردن مینی‌پلیر"
            title="جمع کردن مینی‌پلیر"
            className="p-1.5 rounded-[4px] text-[var(--app-text-muted)] hover:text-[var(--app-text)] shrink-0"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-1.5 h-0.5 w-full rounded-full bg-[var(--app-border-soft)] overflow-hidden">
          <div
            className="h-full bg-[var(--app-accent)] transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
};
