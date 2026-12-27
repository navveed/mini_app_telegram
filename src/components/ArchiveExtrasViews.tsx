import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Moon,
  Palette,
  Pin,
  RotateCcw,
  Sun,
} from 'lucide-react';
import type { FontScaleKey } from '../types/blog';
import type { ParsedChatArchive } from '../types/chatArchive';
import {
  formatChatDayPersian,
  getInitials,
} from '../utils/chatArchive';
import { toPersianDigits } from '../utils/blogLogic';

export interface DisplaySettings {
  theme: 'light' | 'dark';
  fontSize: FontScaleKey;
  syncTelegramTheme: boolean;
}

const FONT_OPTIONS: Array<{ key: FontScaleKey; code: string; label: string }> = [
  { key: 'sm', code: 'A', label: 'کوچک' },
  { key: 'md', code: 'A+', label: 'متوسط' },
  { key: 'lg', code: 'A++', label: 'بزرگ' },
  { key: 'xl', code: 'A+++', label: 'خیلی بزرگ' },
];

/* -------------------------------------------------------------------------- */
/*                           Pinned Messages View                             */
/* -------------------------------------------------------------------------- */

interface PinnedMessagesViewProps {
  archive: ParsedChatArchive;
  onJumpToMessage: (messageId: number) => void;
}

export const PinnedMessagesView: React.FC<PinnedMessagesViewProps> = ({
  archive,
  onJumpToMessage,
}) => {
  const pinnedMessages = useMemo(
    () => archive.messages.filter((m) => m.pinned),
    [archive.messages]
  );

  return (
    <div className="space-y-3">
      <div className="pixel-card p-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Pin className="w-4 h-4 text-[var(--app-coral)] shrink-0" />
          <h2 className="text-sm font-extrabold text-[var(--app-text)]">پیام‌های سنجاق‌شده</h2>
        </div>
        <span className="text-xs font-bold text-[var(--app-text-muted)] tabular-nums">
          {toPersianDigits(pinnedMessages.length)} پیام
        </span>
      </div>

      {pinnedMessages.length === 0 ? (
        <div className="pixel-card p-6 text-center text-sm text-[var(--app-text-muted)]">
          هیچ پیام سنجاق‌شده‌ای در این آرشیو وجود ندارد.
        </div>
      ) : (
        <div className="space-y-2.5">
          {pinnedMessages.map((msg) => {
            const sender = msg.from ? archive.usersById[msg.from] : undefined;
            const senderName = sender?.name ?? msg.from ?? 'کاربر';
            const senderColor = sender?.color ?? '#1f6fc5';

            return (
              <article key={msg.id} className="pixel-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-[11px] font-extrabold text-white border border-black/15"
                      style={{ backgroundColor: senderColor }}
                      aria-hidden="true"
                    >
                      {getInitials(senderName)}
                    </div>
                    <div className="min-w-0">
                      <div
                        className="text-xs font-extrabold truncate sender-name-ink"
                        style={{ '--sender-color': senderColor } as React.CSSProperties}
                      >
                        <bdi>{senderName}</bdi>
                      </div>
                      <div className="text-[11px] text-[var(--app-text-muted)]">
                        {formatChatDayPersian(msg.day)}
                        {msg.time ? ` · ${toPersianDigits(msg.time)}` : ''}
                      </div>
                    </div>
                  </div>
                  <Pin className="w-3.5 h-3.5 text-[var(--app-coral)] shrink-0" />
                </div>

                {msg.text && (
                  <p className="text-[0.92rem] leading-[1.75] text-[var(--app-text)] whitespace-pre-wrap break-words">
                    {msg.text}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--app-border-soft)]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {msg.reactions?.map((r) => (
                      <span
                        key={r.emoji}
                        className="px-2 py-0.5 rounded-[4px] border border-[var(--app-border-soft)] bg-[var(--app-surface-muted)] text-[11px] font-bold tabular-nums inline-flex items-center gap-1"
                      >
                        <span aria-hidden="true">{r.emoji}</span>
                        <span>{toPersianDigits(r.count)}</span>
                      </span>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => onJumpToMessage(msg.id)}
                    className="pixel-btn px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 min-h-[34px]"
                  >
                    <span>مشاهده در گفتگو</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                             Display Settings View                          */
/* -------------------------------------------------------------------------- */

interface ArchiveStatsViewProps {
  settings: DisplaySettings;
  reactionToggleCount: number;
  onUpdateSettings: (patch: Partial<DisplaySettings>) => void;
  onResetReactions: () => void;
}

export const ArchiveStatsView: React.FC<ArchiveStatsViewProps> = ({
  settings,
  reactionToggleCount,
  onUpdateSettings,
  onResetReactions,
}) => {
  return (
    <div className="space-y-3.5">
      {/* Display Settings */}
      <section className="pixel-card p-4 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--app-text)]">
          <Palette className="w-4 h-4 text-[var(--app-coral)]" />
          <span>ظاهر و نمایش</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ theme: 'light', syncTelegramTheme: false })}
            className={`${
              settings.theme === 'light' ? 'pixel-btn-active' : 'pixel-btn'
            } py-2 text-xs font-bold flex items-center justify-center gap-1.5 min-h-[42px]`}
          >
            <Sun className="w-4 h-4 text-[var(--app-amber)]" />
            <span>روشن</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ theme: 'dark', syncTelegramTheme: false })}
            className={`${
              settings.theme === 'dark' ? 'pixel-btn-active' : 'pixel-btn'
            } py-2 text-xs font-bold flex items-center justify-center gap-1.5 min-h-[42px]`}
          >
            <Moon className="w-4 h-4" />
            <span>تاریک</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="اندازه فونت">
          {FONT_OPTIONS.map((opt) => {
            const active = settings.fontSize === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onUpdateSettings({ fontSize: opt.key })}
                className={`${
                  active ? 'pixel-btn-active' : 'pixel-btn'
                } py-2 px-1 flex flex-col items-center justify-center gap-0.5 min-h-[48px]`}
              >
                <span dir="ltr" className="font-mono-retro text-xs font-bold">{opt.code}</span>
                <span className="text-[10px] whitespace-nowrap">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--app-border-soft)]">
          <span className="text-xs font-bold text-[var(--app-text)]">
            همگام‌سازی خودکار با تم تلگرام
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.syncTelegramTheme}
            aria-label="همگام‌سازی خودکار با تم تلگرام"
            onClick={() =>
              onUpdateSettings({ syncTelegramTheme: !settings.syncTelegramTheme })
            }
            className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center shrink-0 border-2 ${
              settings.syncTelegramTheme
                ? 'bg-[var(--app-accent)] border-[var(--app-accent-strong)] justify-start'
                : 'bg-[var(--app-surface-muted)] border-[var(--app-border)] justify-end'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
          </button>
        </div>

        {reactionToggleCount > 0 && (
          <button
            type="button"
            onClick={onResetReactions}
            className="pixel-btn w-full py-2 text-xs font-bold flex items-center justify-center gap-1.5 text-[var(--app-coral)] min-h-[40px]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>بازنشانی واکنش‌های ثبت‌شده ({toPersianDigits(reactionToggleCount)})</span>
          </button>
        )}
      </section>
    </div>
  );
};
