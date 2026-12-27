import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  Disc3,
  Forward,
  Image as ImageIcon,
  List,
  MessageSquareText,
  Pause,
  Pin,
  Play,
  ScrollText,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ChatMessage, ParsedChatArchive } from '../types/chatArchive';
import {
  evaluateHorizontalDaySwipe,
  formatChatDayPersian,
  formatChatDayShortPersian,
  formatServiceMessagePersian,
  getInitials,
  groupMessagesByDay,
  type StudioFilterMode,
  type StudioScrollMode,
  type StudioSpeed,
} from '../utils/chatArchive';
import { isSafeHttpUrl, toPersianDigits } from '../utils/blogLogic';
import { triggerHaptic } from '../utils/telegram';

export interface StudioPlayerController {
  filterMode: StudioFilterMode;
  senderId: string | null;
  scrollMode: StudioScrollMode;
  speed: StudioSpeed;
  soundEnabled: boolean;
  currentIndex: number;
  isPlaying: boolean;
  studioMessages: ChatMessage[];
  messageIndexById: Map<number, number>;
  studioDays: Array<{
    day: string;
    label: string;
    shortLabel: string;
    count: number;
    firstMessageId: number;
  }>;
  activeMessage: ChatMessage | null;
  visibleLimit: number;
  progressPct: number;
  setFilterMode: (mode: StudioFilterMode) => void;
  setSenderId: (senderId: string | null) => void;
  togglePlay: () => void;
  step: (delta: number) => void;
  stepDay: (direction: 'prev' | 'next') => void;
  jumpToDay: (day: string) => void;
  cueIndex: (nextIdx: number, options?: { instant?: boolean; silent?: boolean }) => void;
  cycleSpeed: () => void;
  toggleScrollMode: () => void;
  toggleSound: () => void;
  loadMoreMessages: () => void;
}

interface ChatStudioPlayerViewProps {
  archive: ParsedChatArchive;
  player: StudioPlayerController;
  bookmarkedIds: number[];
  onToggleBookmark: (msgId: number) => void;
  lastVisitedDay: string | null;
  onJumpToMessage: (messageId: number) => void;
  onOpenLightbox: (payload: { src: string; alt: string; msgId?: number }) => void;
  onShowToast?: (msg: string) => void;
}

type StudioSubView = 'player' | 'images';

function formatSpeedLabel(speed: StudioSpeed): string {
  return `${toPersianDigits(String(speed))}×`;
}

export const ChatStudioPlayerView: React.FC<ChatStudioPlayerViewProps> = ({
  archive,
  player,
  bookmarkedIds,
  onToggleBookmark,
  lastVisitedDay,
  onJumpToMessage,
  onOpenLightbox,
  onShowToast,
}) => {
  const [subView, setSubView] = useState<StudioSubView>('player');
  const [showChapters, setShowChapters] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const bookmarkedSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

  const {
    filterMode,
    senderId,
    scrollMode,
    speed,
    soundEnabled,
    currentIndex,
    isPlaying,
    studioMessages,
    messageIndexById,
    studioDays,
    activeMessage,
    visibleLimit,
    progressPct,
    setFilterMode,
    setSenderId,
    togglePlay,
    step,
    stepDay,
    jumpToDay,
    cueIndex,
    cycleSpeed,
    toggleScrollMode,
    toggleSound,
    loadMoreMessages,
  } = player;

  const visibleMessages = useMemo(
    () => studioMessages.slice(0, visibleLimit),
    [studioMessages, visibleLimit]
  );

  const dayGroups = useMemo(() => groupMessagesByDay(visibleMessages), [visibleMessages]);

  const galleryMessages = useMemo(
    () =>
      archive.messages.filter((m) => {
        if (!m.photo && !m.media) return false;
        if (senderId && m.from !== senderId) return false;
        return true;
      }),
    [archive.messages, senderId]
  );

  // Keyboard shortcuts (Space: play/pause, Arrows: prev/next, Escape: close chapters)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showChapters) {
        setShowChapters(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (subView !== 'player') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        step(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        step(-1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showChapters, subView, togglePlay, step]);

  const handleTouchStartStream = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEndStream = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    const dir = evaluateHorizontalDaySwipe(dx, dy);
    if (!dir) return;
    stepDay(dir);
    onShowToast?.(dir === 'next' ? 'پرش به روز بعدی' : 'بازگشت به روز قبلی');
  };

  const renderMessageContent = (msg: ChatMessage) => {
    if (msg.ents && msg.ents.length > 0) {
      return (
        <p className="text-[0.9rem] leading-[1.75] text-[var(--app-text)] whitespace-pre-wrap break-words">
          {msg.ents.map((ent, i) => {
            if (ent.type === 'mention') {
              return (
                <span
                  key={i}
                  dir="ltr"
                  className="inline font-mono-retro text-[0.84rem] text-[var(--app-accent-strong)] font-semibold"
                >
                  {ent.text}
                </span>
              );
            }
            if (ent.type === 'hashtag') {
              return (
                <span
                  key={i}
                  className="inline text-[var(--app-accent-strong)] font-semibold"
                >
                  {ent.text}
                </span>
              );
            }
            if (ent.type === 'link' && isSafeHttpUrl(ent.text)) {
              return (
                <a
                  key={i}
                  href={ent.text}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir="ltr"
                  onClick={(e) => e.stopPropagation()}
                  className="inline font-mono-retro text-[0.82rem] text-[var(--app-accent-strong)] underline break-all"
                >
                  {ent.text}
                </a>
              );
            }
            return <React.Fragment key={i}>{ent.text}</React.Fragment>;
          })}
        </p>
      );
    }
    if (!msg.text) return null;
    return (
      <p className="text-[0.9rem] leading-[1.75] text-[var(--app-text)] whitespace-pre-wrap break-words">
        {msg.text}
      </p>
    );
  };

  const activeSender =
    activeMessage?.from ? archive.usersById[activeMessage.from] : undefined;
  const activeSenderName =
    activeMessage?.type === 'service'
      ? 'رویداد گروه'
      : activeSender?.name ?? activeMessage?.from ?? 'پیام';
  const activeSenderColor = activeSender?.color ?? '#3d8b59';

  const canResumeLastDay = Boolean(
    lastVisitedDay &&
      studioDays.some((d) => d.day === lastVisitedDay) &&
      activeMessage?.day !== lastVisitedDay
  );

  const filterButtons: Array<{ id: StudioFilterMode; label: string }> = [
    { id: 'all', label: 'همه پیام‌ها' },
    { id: 'media', label: 'رسانه‌دار' },
    { id: 'pinned', label: 'سنجاق‌شده' },
  ];

  return (
    <div className="space-y-3 pb-36 lg:pb-6">
      {/* Studio Header */}
      <div className="pixel-card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-[5px] border-2 border-[var(--app-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-strong)] flex items-center justify-center shrink-0">
              <Disc3 className={`w-4 h-4 ${isPlaying ? 'animate-spin' : ''}`} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[var(--app-text)] truncate">
                تلگرام آرشیو استودیو
              </h2>
              <p className="text-[11px] text-[var(--app-text-muted)] tabular-nums truncate">
                {scrollMode === 'teleprompter' ? 'تله‌پرامپتر پیوسته' : 'پخش گام‌به‌گام'} ·{' '}
                {toPersianDigits(studioMessages.length)} پیام · {toPersianDigits(studioDays.length)} روز
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleScrollMode}
              aria-pressed={scrollMode === 'teleprompter'}
              title={
                scrollMode === 'teleprompter'
                  ? 'حالت تله‌پرامپتر پیوسته فعال است'
                  : 'حالت گام‌به‌گام فعال است'
              }
              className={`${
                scrollMode === 'teleprompter' ? 'pixel-btn-active' : 'pixel-btn'
              } px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap min-h-[34px]`}
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span>{scrollMode === 'teleprompter' ? 'تله‌پرامپتر' : 'گام‌به‌گام'}</span>
            </button>

            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'خاموش کردن صدای افکت' : 'روشن کردن صدای افکت'}
              title={soundEnabled ? 'صدای افکت روشن' : 'صدای افکت خاموش'}
              className={`${
                soundEnabled ? 'pixel-btn-active' : 'pixel-btn'
              } w-9 h-[34px] flex items-center justify-center shrink-0`}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Section Switcher: Player Stream vs Separated Images Gallery */}
        <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label="نمای استودیو">
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'player'}
            onClick={() => {
              triggerHaptic('selection');
              setSubView('player');
            }}
            className={`${
              subView === 'player' ? 'pixel-btn-active' : 'pixel-btn'
            } py-1.5 px-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[38px]`}
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>پخش گفتگو</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'images'}
            onClick={() => {
              triggerHaptic('selection');
              setShowChapters(false);
              setSubView('images');
            }}
            className={`${
              subView === 'images' ? 'pixel-btn-active' : 'pixel-btn'
            } py-1.5 px-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[38px]`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>بخش تصاویر ({toPersianDigits(galleryMessages.length)})</span>
          </button>
        </div>

        {/* Member Filter Strip (shared across both Player & Images) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1">
          <button
            type="button"
            onClick={() => setSenderId(null)}
            className={`${
              senderId === null ? 'pixel-btn-active' : 'pixel-btn'
            } px-2.5 py-1 text-[11px] font-bold shrink-0 whitespace-nowrap min-h-[32px]`}
          >
            همه اعضا
          </button>
          {archive.users.map((u) => {
            const active = senderId === u.id;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => setSenderId(active ? null : u.id)}
                className={`${
                  active ? 'pixel-btn-active' : 'pixel-btn'
                } px-2.5 py-1 text-[11px] font-bold shrink-0 whitespace-nowrap min-h-[32px] inline-flex items-center gap-1.5`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                  style={{ backgroundColor: u.color }}
                  aria-hidden="true"
                />
                <bdi>{u.name}</bdi>
              </button>
            );
          })}
        </div>

        {subView === 'player' && (
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="grid grid-cols-3 gap-1.5 flex-1 min-w-[220px]" role="group" aria-label="فهرست پخش">
              {filterButtons.map((btn) => {
                const active = filterMode === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setFilterMode(btn.id)}
                    className={`${
                      active ? 'pixel-btn-active' : 'pixel-btn'
                    } py-1 px-2 text-[11px] font-bold whitespace-nowrap min-h-[32px]`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>

            {canResumeLastDay && lastVisitedDay && (
              <button
                type="button"
                onClick={() => {
                  setShowChapters(false);
                  jumpToDay(lastVisitedDay);
                }}
                className="pixel-btn px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap min-h-[32px]"
              >
                <Calendar className="w-3.5 h-3.5 text-[var(--app-accent)]" />
                <span>ادامه از {formatChatDayShortPersian(lastVisitedDay)}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Separated Images Section */}
      {subView === 'images' ? (
        galleryMessages.length === 0 ? (
          <div className="pixel-card p-6 text-center text-sm text-[var(--app-text-muted)]">
            تصویری برای این عضو ثبت نشده است.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {galleryMessages.map((msg) => {
              const sender = msg.from ? archive.usersById[msg.from] : undefined;
              const senderName = sender?.name ?? msg.from ?? 'کاربر';
              const senderColor = sender?.color ?? '#1f6fc5';
              const src = msg.photo || msg.media!;
              const isSticker = Boolean(msg.media && msg.mtype === 'sticker' && !msg.photo);

              return (
                <article key={msg.id} className="pixel-card overflow-hidden flex flex-col">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLightbox({
                        src,
                        alt: msg.text || (isSticker ? 'استیکر' : `تصویر ارسالی از ${senderName}`),
                        msgId: msg.id,
                      })
                    }
                    className="w-full h-48 bg-[var(--app-surface-muted)] flex items-center justify-center overflow-hidden border-b border-[var(--app-border-soft)] hover:opacity-95 transition-opacity"
                  >
                    <img
                      src={src}
                      alt={msg.text || (isSticker ? 'استیکر' : `تصویر ارسالی از ${senderName}`)}
                      loading="lazy"
                      className={
                        isSticker
                          ? 'w-32 h-32 object-contain block'
                          : 'w-full h-full object-cover block'
                      }
                    />
                  </button>

                  <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className="font-extrabold truncate sender-name-ink"
                          style={{ '--sender-color': senderColor } as React.CSSProperties}
                        >
                          <bdi>{senderName}</bdi>
                        </span>
                        <span className="text-[var(--app-text-subtle)] shrink-0">
                          {isSticker ? 'استیکر' : 'تصویر'} · {formatChatDayPersian(msg.day)}
                        </span>
                      </div>
                      {msg.text && (
                        <p className="text-xs leading-relaxed text-[var(--app-text)] line-clamp-2">
                          {msg.text}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const idx = messageIndexById.get(msg.id);
                          if (idx !== undefined) {
                            setSubView('player');
                            cueIndex(idx);
                          } else {
                            setFilterMode('all');
                            setSubView('player');
                          }
                        }}
                        className="pixel-btn-active py-1.5 text-[11px] font-bold inline-flex items-center justify-center gap-1 min-h-[34px]"
                      >
                        <Play className="w-3 h-3" />
                        <span>پخش از اینجا</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onJumpToMessage(msg.id)}
                        className="pixel-btn py-1.5 text-[11px] font-bold inline-flex items-center justify-center gap-1 min-h-[34px]"
                      >
                        <span>در گفتگو</span>
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : studioMessages.length === 0 ? (
        <div className="pixel-card p-6 text-center text-sm text-[var(--app-text-muted)]">
          پیامی برای پخش در این حالت وجود ندارد.
        </div>
      ) : (
        <div
          onTouchStart={handleTouchStartStream}
          onTouchEnd={handleTouchEndStream}
          className="pixel-card p-2.5 sm:p-3.5 space-y-4"
        >
          {dayGroups.map((group) => (
            <section
              key={group.day}
              data-studio-day={group.day}
              className="space-y-2"
            >
              <div className="flex justify-center py-1">
                <span className="px-3 py-1 text-[11px] font-bold rounded-[5px] bg-[var(--app-surface-muted)] border border-[var(--app-border-soft)] text-[var(--app-text-muted)]">
                  {group.label}
                </span>
              </div>

              <div className="space-y-2">
                {group.messages.map((msg) => {
                  const msgIdx = messageIndexById.get(msg.id) ?? -1;
                  const isActive = activeMessage?.id === msg.id;

                  if (msg.type === 'service') {
                    return (
                      <div
                        key={msg.id}
                        id={`studio-msg-${msg.id}`}
                        data-studio-msg-idx={msgIdx}
                        aria-current={isActive ? 'step' : undefined}
                        className="flex justify-center py-0.5 scroll-mt-24 scroll-mb-44"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (msgIdx !== -1) cueIndex(msgIdx);
                          }}
                          className={`px-3 py-1 text-[11px] font-medium rounded-[5px] text-center transition-colors ${
                            isActive
                              ? 'bg-[var(--app-accent-soft)] border border-[var(--app-accent-border)] text-[var(--app-accent-strong)] font-bold'
                              : 'bg-[var(--app-bg-deep)]/85 text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                          }`}
                        >
                          {formatServiceMessagePersian(msg.text ?? '')}
                        </button>
                      </div>
                    );
                  }

                  const sender = msg.from ? archive.usersById[msg.from] : undefined;
                  const senderName = sender?.name ?? msg.from ?? 'کاربر';
                  const senderColor = sender?.color ?? '#1f6fc5';
                  const replyTarget =
                    msg.replyTo != null ? archive.messagesById[msg.replyTo] : undefined;
                  const replySender = replyTarget?.from
                    ? archive.usersById[replyTarget.from]
                    : undefined;
                  const isStickerOnly = Boolean(msg.media && msg.mtype === 'sticker' && !msg.text);

                  return (
                    <article
                      key={msg.id}
                      id={`studio-msg-${msg.id}`}
                      data-studio-msg-idx={msgIdx}
                      aria-current={isActive ? 'step' : undefined}
                      className={`flex items-start gap-2 rounded-[8px] p-1.5 -mx-1 transition-[background-color,box-shadow,opacity,transform] duration-200 scroll-mt-24 scroll-mb-44 ${
                        isActive
                          ? 'bg-[var(--app-accent-soft)]/75 ring-2 ring-[var(--app-accent-border)] scale-[1.005]'
                          : 'ring-2 ring-transparent opacity-90 hover:opacity-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (msgIdx !== -1) cueIndex(msgIdx);
                        }}
                        aria-label={`پخش از پیام ${senderName}`}
                        className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-[11px] font-extrabold text-white border border-black/15 mt-0.5 cursor-pointer"
                        style={{ backgroundColor: senderColor }}
                      >
                        {getInitials(senderName)}
                      </button>

                      <div
                        className={`min-w-0 max-w-[88%] flex-1 rounded-[8px] ${
                          isStickerOnly
                            ? 'bg-transparent p-1 space-y-1'
                            : 'bg-[var(--app-surface-elevated)] border border-[var(--app-border-soft)] px-3 py-2 space-y-1.5 shadow-[0_1px_0_var(--app-shadow)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (msgIdx !== -1) cueIndex(msgIdx);
                            }}
                            className="text-xs font-extrabold truncate sender-name-ink text-right cursor-pointer hover:underline"
                            style={{ '--sender-color': senderColor } as React.CSSProperties}
                          >
                            <bdi>{senderName}</bdi>
                          </button>

                          <div className="flex items-center gap-1.5 text-[10px] text-[var(--app-text-subtle)] shrink-0">
                            {msg.pinned && (
                              <span
                                className="inline-flex items-center text-[var(--app-coral)]"
                                title="پیام سنجاق‌شده"
                              >
                                <Pin className="w-3 h-3" />
                              </span>
                            )}
                            {msg.time && (
                              <span className="font-mono-retro tabular-nums">
                                {toPersianDigits(msg.time)}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onToggleBookmark(msg.id)}
                              aria-label={
                                bookmarkedSet.has(msg.id)
                                  ? `حذف نشانک پیام ${msg.id}`
                                  : `نشانک‌گذاری پیام ${msg.id}`
                              }
                              aria-pressed={bookmarkedSet.has(msg.id)}
                              className={`p-1 rounded-[4px] transition-colors ${
                                bookmarkedSet.has(msg.id)
                                  ? 'text-[var(--app-amber)] bg-[var(--app-surface-muted)]'
                                  : 'text-[var(--app-text-subtle)] hover:text-[var(--app-text)]'
                              }`}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 ${
                                  bookmarkedSet.has(msg.id) ? 'fill-current' : ''
                                }`}
                              />
                            </button>
                          </div>
                        </div>

                        {msg.fwd && (
                          <div className="flex items-center gap-1 text-[11px] text-[var(--app-accent-strong)] font-medium">
                            <Forward className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              بازارسال از <bdi>{msg.fwd}</bdi>
                            </span>
                          </div>
                        )}

                        {msg.replyTo != null &&
                          (replyTarget ? (
                            <div className="rounded-[4px] bg-[var(--app-surface-muted)] border-r-2 border-[var(--app-accent)] px-2 py-1 space-y-0.5">
                              <div className="flex items-center gap-1 text-[10px] font-bold text-[var(--app-accent-strong)]">
                                <CornerUpLeft className="w-3 h-3 shrink-0" />
                                <bdi>{replySender?.name ?? 'کاربر'}</bdi>
                              </div>
                              <div className="text-[11px] text-[var(--app-text-muted)] line-clamp-1">
                                {replyTarget.text ||
                                  (replyTarget.photo
                                    ? 'تصویر'
                                    : replyTarget.media
                                    ? 'استیکر'
                                    : 'پیام')}
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-[4px] bg-[var(--app-surface-muted)] border-r-2 border-[var(--app-border)] px-2 py-1 text-[11px] text-[var(--app-text-subtle)] italic flex items-center gap-1">
                              <CornerUpLeft className="w-3 h-3 shrink-0" />
                              <span>پاسخ به پیام حذف‌شده</span>
                            </div>
                          ))}

                        {msg.photo && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenLightbox({
                                src: msg.photo!,
                                alt: msg.text || `تصویر ارسالی از ${senderName}`,
                                msgId: msg.id,
                              })
                            }
                            className="block w-full max-w-[300px] overflow-hidden rounded-[6px] border border-[var(--app-border)] bg-[var(--app-surface-muted)] hover:border-[var(--app-accent-border)] transition-colors"
                          >
                            <img
                              src={msg.photo}
                              alt={msg.text || `تصویر ارسالی از ${senderName}`}
                              loading="lazy"
                              className="w-full max-h-[240px] object-cover block"
                            />
                          </button>
                        )}

                        {msg.media && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenLightbox({
                                src: msg.media!,
                                alt: msg.mtype === 'sticker' ? 'استیکر' : 'رسانه',
                                msgId: msg.id,
                              })
                            }
                            className="block"
                          >
                            <img
                              src={msg.media}
                              alt={msg.mtype === 'sticker' ? 'استیکر' : 'رسانه'}
                              loading="lazy"
                              className="w-28 h-28 object-contain block"
                            />
                          </button>
                        )}

                        {renderMessageContent(msg)}

                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {msg.reactions.map((r) => (
                              <span
                                key={r.emoji}
                                className="px-2 py-0.5 rounded-[4px] border border-[var(--app-border-soft)] bg-[var(--app-surface-muted)] text-[11px] font-bold tabular-nums inline-flex items-center gap-1"
                              >
                                <span aria-hidden="true">{r.emoji}</span>
                                <span>{toPersianDigits(r.count)}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}

          {visibleLimit < studioMessages.length && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={loadMoreMessages}
                className="pixel-btn px-3.5 py-2 text-xs font-bold min-h-[40px]"
              >
                بارگذاری پیام‌های بعدی (
                {toPersianDigits(Math.min(50, studioMessages.length - visibleLimit))})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Floating Media-Player Dock */}
      {subView === 'player' && studioMessages.length > 0 && activeMessage && (
        <div
          role="region"
          aria-label="منوی شناور پلیر تلگرام آرشیو استودیو"
          className="fixed bottom-[64px] left-2.5 right-2.5 lg:sticky lg:bottom-4 lg:left-auto lg:right-auto z-20 max-w-2xl mx-auto"
        >
          {/* Expandable Day Chapters Drawer */}
          {showChapters && (
            <div className="pixel-card mb-2 px-2.5 pb-2.5 pt-0 shadow-xl bg-[var(--app-surface)]/95 backdrop-blur-md space-y-2 max-h-52 overflow-y-auto">
              <div className="sticky top-0 z-10 bg-[var(--app-surface)] pt-2.5 pb-1.5 border-b border-[var(--app-border-soft)] flex items-center justify-between gap-2 px-1">
                <span className="text-xs font-extrabold text-[var(--app-text)]">
                  فهرست روزهای گفتگو ({toPersianDigits(studioDays.length)})
                </span>
                <button
                  type="button"
                  onClick={() => setShowChapters(false)}
                  aria-label="بستن منوی روزها"
                  className="p-1 rounded-[4px] text-[var(--app-text-muted)] hover:text-[var(--app-text)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {studioDays.map((d) => {
                  const isCurrentDay = activeMessage.day === d.day;
                  return (
                    <button
                      key={d.day}
                      type="button"
                      onClick={() => {
                        setShowChapters(false);
                        jumpToDay(d.day);
                      }}
                      className={`${
                        isCurrentDay ? 'pixel-btn-active' : 'pixel-btn'
                      } px-2.5 py-1.5 text-[11px] font-bold flex items-center justify-between gap-1 min-h-[34px]`}
                    >
                      <span className="truncate">{d.shortLabel}</span>
                      <span className="text-[10px] opacity-75 tabular-nums shrink-0">
                        {toPersianDigits(d.count)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Floating Player Capsule */}
          <div className="pixel-card px-3 py-2 shadow-xl bg-[var(--app-surface)]/95 backdrop-blur-md space-y-1.5">
            {/* Top Metadata & Position Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                  style={{ backgroundColor: activeSenderColor }}
                  aria-hidden="true"
                />
                <span className="text-xs font-extrabold text-[var(--app-text)] truncate">
                  <bdi>{activeSenderName}</bdi>
                </span>
                <span className="text-[11px] text-[var(--app-text-muted)] whitespace-nowrap shrink-0">
                  · {formatChatDayShortPersian(activeMessage.day)}
                  {activeMessage.time ? ` ${toPersianDigits(activeMessage.time)}` : ''}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono-retro text-[11px] font-bold text-[var(--app-text-muted)] tabular-nums whitespace-nowrap">
                  {toPersianDigits(currentIndex + 1)} / {toPersianDigits(studioMessages.length)}
                </span>
                <button
                  type="button"
                  onClick={() => onJumpToMessage(activeMessage.id)}
                  aria-label="مشاهده این پیام در تب گفتگو"
                  title="مشاهده در گفتگو"
                  className="pixel-btn px-2 py-1 text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap min-h-[28px]"
                >
                  <span>گفتگو</span>
                  <ArrowLeft className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Interactive Timeline Scrubber */}
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={Math.max(0, studioMessages.length - 1)}
                value={currentIndex}
                aria-label="خط زمان اسکرول گفتگو"
                onChange={(e) => {
                  const next = Number(e.target.value);
                  cueIndex(next, { instant: true, silent: true });
                }}
                style={{
                  background: `linear-gradient(to left, var(--app-accent) ${progressPct}%, var(--app-border-soft) ${progressPct}%)`,
                }}
                className="studio-scrubber w-full h-1.5 rounded-full appearance-none cursor-pointer"
              />
            </div>

            {/* Media Player Transport Controls */}
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setShowChapters((p) => !p);
                }}
                aria-expanded={showChapters}
                aria-label="فهرست روزها"
                title="فهرست روزها"
                className={`${
                  showChapters ? 'pixel-btn-active' : 'pixel-btn'
                } min-w-[38px] sm:min-w-[42px] h-[40px] px-2 flex items-center justify-center`}
              >
                <List className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => stepDay('prev')}
                disabled={currentIndex === 0}
                aria-label="روز قبلی"
                title="روز قبلی"
                className="pixel-btn min-w-[38px] sm:min-w-[42px] h-[40px] px-2 flex items-center justify-center disabled:opacity-40"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => step(-1)}
                disabled={currentIndex === 0}
                aria-label="پیام قبلی"
                title="پیام قبلی"
                className="pixel-btn min-w-[38px] sm:min-w-[42px] h-[40px] px-2 flex items-center justify-center disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'توقف پخش' : 'پخش خودکار گفتگو'}
                title={isPlaying ? 'توقف پخش' : 'پخش خودکار'}
                className="pixel-btn-primary w-[48px] h-[42px] flex items-center justify-center shrink-0"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={() => step(1)}
                disabled={currentIndex >= studioMessages.length - 1}
                aria-label="پیام بعدی"
                title="پیام بعدی"
                className="pixel-btn min-w-[38px] sm:min-w-[42px] h-[40px] px-2 flex items-center justify-center disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => stepDay('next')}
                disabled={currentIndex >= studioMessages.length - 1}
                aria-label="روز بعدی"
                title="روز بعدی"
                className="pixel-btn min-w-[38px] sm:min-w-[42px] h-[40px] px-2 flex items-center justify-center disabled:opacity-40"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={cycleSpeed}
                aria-label={`سرعت پخش ${formatSpeedLabel(speed)}`}
                title="تغییر سرعت پخش"
                className="pixel-btn min-w-[42px] h-[40px] px-2 font-mono-retro text-xs font-extrabold tabular-nums flex items-center justify-center whitespace-nowrap"
              >
                {formatSpeedLabel(speed)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
