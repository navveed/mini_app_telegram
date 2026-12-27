import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Calendar,
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  Forward,
  Image as ImageIcon,
  MessageSquareText,
  Pin,
  Search,
  SlidersHorizontal,
  SmilePlus,
  X,
} from 'lucide-react';
import type {
  ChatArchiveStats,
  ChatMessage,
  ChatQuickFilter,
  ParsedChatArchive,
} from '../types/chatArchive';
import {
  evaluateHorizontalDaySwipe,
  extractArchiveDays,
  filterChatMessages,
  formatChatDayPersian,
  formatServiceMessagePersian,
  getInitials,
  groupMessagesByDay,
  splitHighlightSegments,
  wrapMatchCursor,
} from '../utils/chatArchive';
import { isSafeHttpUrl, toPersianDigits } from '../utils/blogLogic';
import { triggerHaptic } from '../utils/telegram';

interface ChatArchiveViewProps {
  archive: ParsedChatArchive;
  stats: ChatArchiveStats;
  toggledReactions: Record<string, boolean>;
  onToggleReaction: (msgId: number, emoji: string) => void;
  bookmarkedIds: number[];
  onToggleBookmark: (msgId: number) => void;
  lastVisitedDay: string | null;
  onVisitDay: (day: string) => void;
  onOpenLightbox: (payload: { src: string; alt: string; msgId?: number }) => void;
  focusMessageId?: number | null;
  onClearFocusMessage?: () => void;
  selectedSenderId?: string | null;
  onSelectSenderId?: (senderId: string | null) => void;
  onShowToast?: (msg: string) => void;
}

const PAGE_SIZE = 60;

export const ChatArchiveView: React.FC<ChatArchiveViewProps> = ({
  archive,
  stats,
  toggledReactions,
  onToggleReaction,
  bookmarkedIds,
  onToggleBookmark,
  lastVisitedDay,
  onVisitDay,
  onOpenLightbox,
  focusMessageId = null,
  onClearFocusMessage,
  selectedSenderId = null,
  onSelectSenderId,
  onShowToast,
}) => {
  const [query, setQuery] = useState('');
  const [internalSenderId, setInternalSenderId] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState<ChatQuickFilter>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const [resumeDismissed, setResumeDismissed] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showDaysBar, setShowDaysBar] = useState(false);
  const [matchCursor, setMatchCursor] = useState(0);

  const pendingScrollIdRef = useRef<number | null>(null);
  const pendingScrollDayRef = useRef<string | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const bookmarkedSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

  const senderId = onSelectSenderId ? selectedSenderId : internalSenderId;
  const setSenderId = (next: string | null) => {
    if (onSelectSenderId) {
      onSelectSenderId(next);
    } else {
      setInternalSenderId(next);
    }
  };

  const filteredMessages = useMemo(() => {
    return filterChatMessages(archive.messages, archive.usersById, {
      query,
      senderId,
      quickFilter,
      bookmarkedIds: bookmarkedSet,
    });
  }, [archive, query, senderId, quickFilter, bookmarkedSet]);

  const archiveDays = useMemo(() => extractArchiveDays(filteredMessages), [filteredMessages]);

  const visibleMessages = useMemo(
    () => filteredMessages.slice(0, visibleCount),
    [filteredMessages, visibleCount]
  );

  const dayGroups = useMemo(() => groupMessagesByDay(visibleMessages), [visibleMessages]);

  // Reset pagination & search match cursor when filters change
  useEffect(() => {
    setMatchCursor(0);
    if (pendingScrollIdRef.current === null && pendingScrollDayRef.current === null) {
      setVisibleCount(PAGE_SIZE);
    }
  }, [query, senderId, quickFilter]);

  // Handle jump-to-message triggered from parent tabs (Pinned / Player / Lightbox)
  useEffect(() => {
    if (focusMessageId === null) return;
    handleJumpToMessage(focusMessageId);
    onClearFocusMessage?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMessageId]);

  // Scroll to target message once expanded into view
  useEffect(() => {
    const targetId = pendingScrollIdRef.current;
    if (targetId === null) return;
    const el = document.getElementById(`chat-msg-${targetId}`);
    if (el) {
      pendingScrollIdRef.current = null;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(targetId);
      window.setTimeout(() => {
        setHighlightedId((curr) => (curr === targetId ? null : curr));
      }, 1900);
    }
  }, [visibleCount, filteredMessages]);

  // Scroll to target day once expanded into view
  useEffect(() => {
    const targetDay = pendingScrollDayRef.current;
    if (targetDay === null) return;
    const el = document.getElementById(`chat-day-${targetDay}`);
    if (el) {
      pendingScrollDayRef.current = null;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [visibleCount, filteredMessages]);

  // Track active visited day as the user scrolls down through day sections
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || dayGroups.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (window.scrollY < 160) return;
        const visibleEntry = entries.find((entry) => entry.isIntersecting);
        const day = visibleEntry?.target.getAttribute('data-chat-day');
        if (day) {
          onVisitDay(day);
        }
      },
      { rootMargin: '-80px 0px -65% 0px', threshold: 0.01 }
    );

    const sections = document.querySelectorAll('[data-chat-day]');
    sections.forEach((sec) => observer.observe(sec));
    return () => observer.disconnect();
  }, [dayGroups, onVisitDay]);

  const handleJumpToMessage = (targetId: number) => {
    const idx = filteredMessages.findIndex((m) => m.id === targetId);
    if (idx === -1) {
      setQuery('');
      setSenderId(null);
      setQuickFilter('all');
      const rawIdx = archive.messages.findIndex((m) => m.id === targetId);
      if (rawIdx !== -1) {
        pendingScrollIdRef.current = targetId;
        setVisibleCount((prev) => Math.max(prev, rawIdx + 10));
      }
      return;
    }
    if (idx >= visibleCount) {
      pendingScrollIdRef.current = targetId;
      setVisibleCount(idx + 10);
      return;
    }
    const el = document.getElementById(`chat-msg-${targetId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(targetId);
      window.setTimeout(() => {
        setHighlightedId((curr) => (curr === targetId ? null : curr));
      }, 1900);
    } else {
      pendingScrollIdRef.current = targetId;
      setVisibleCount((prev) => prev + 1);
    }
  };

  const handleJumpToDay = (targetDay: string) => {
    const idx = filteredMessages.findIndex((m) => m.day === targetDay);
    if (idx === -1) return;
    setResumeDismissed(true);
    onVisitDay(targetDay);
    if (idx >= visibleCount) {
      pendingScrollDayRef.current = targetDay;
      setVisibleCount(idx + PAGE_SIZE);
      return;
    }
    const el = document.getElementById(`chat-day-${targetDay}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      pendingScrollDayRef.current = targetDay;
      setVisibleCount((prev) => Math.max(prev, idx + PAGE_SIZE));
    }
  };

  const handleStepSearchMatch = (delta: number) => {
    if (filteredMessages.length === 0) return;
    triggerHaptic('selection');
    const nextIdx = wrapMatchCursor(matchCursor, delta, filteredMessages.length);
    setMatchCursor(nextIdx);
    const target = filteredMessages[nextIdx];
    if (target) {
      handleJumpToMessage(target.id);
    }
  };

  const handleTouchStartStream = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEndStream = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || e.changedTouches.length !== 1 || archiveDays.length <= 1) return;
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    const dir = evaluateHorizontalDaySwipe(dx, dy);
    if (!dir) return;

    const currentDayIdx = lastVisitedDay
      ? archiveDays.findIndex((d) => d.day === lastVisitedDay)
      : 0;
    const baseIdx = currentDayIdx === -1 ? 0 : currentDayIdx;
    const targetIdx =
      dir === 'next'
        ? Math.min(archiveDays.length - 1, baseIdx + 1)
        : Math.max(0, baseIdx - 1);
    const targetDay = archiveDays[targetIdx];
    if (targetDay && targetDay.day !== archiveDays[baseIdx]?.day) {
      triggerHaptic('selection');
      handleJumpToDay(targetDay.day);
      onShowToast?.(targetDay.label);
    }
  };

  const renderHighlightedText = (text: string) => {
    const segments = splitHighlightSegments(text, query);
    if (segments.length <= 1 && !segments[0]?.match) {
      return text;
    }
    return segments.map((seg, idx) =>
      seg.match ? (
        <mark
          key={idx}
          className="bg-[var(--app-amber)]/35 text-[var(--app-text)] rounded-[3px] px-0.5 font-semibold"
        >
          {seg.text}
        </mark>
      ) : (
        <React.Fragment key={idx}>{seg.text}</React.Fragment>
      )
    );
  };

  const renderMessageContent = (msg: ChatMessage) => {
    if (msg.ents && msg.ents.length > 0) {
      return (
        <p className="text-[0.92rem] leading-[1.78] text-[var(--app-text)] whitespace-pre-wrap break-words">
          {msg.ents.map((ent, i) => {
            if (ent.type === 'mention') {
              return (
                <button
                  key={i}
                  type="button"
                  dir="ltr"
                  className="inline font-mono-retro text-[0.84rem] text-[var(--app-accent-strong)] font-semibold hover:underline cursor-pointer"
                  onClick={() => setQuery(ent.text)}
                >
                  {renderHighlightedText(ent.text)}
                </button>
              );
            }
            if (ent.type === 'hashtag') {
              return (
                <button
                  key={i}
                  type="button"
                  className="inline text-[var(--app-accent-strong)] font-semibold hover:underline cursor-pointer"
                  onClick={() => setQuery(ent.text)}
                >
                  {renderHighlightedText(ent.text)}
                </button>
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
                  className="inline font-mono-retro text-[0.82rem] text-[var(--app-accent-strong)] underline break-all"
                >
                  {renderHighlightedText(ent.text)}
                </a>
              );
            }
            return <React.Fragment key={i}>{renderHighlightedText(ent.text)}</React.Fragment>;
          })}
        </p>
      );
    }

    if (!msg.text) return null;
    return (
      <p className="text-[0.92rem] leading-[1.78] text-[var(--app-text)] whitespace-pre-wrap break-words">
        {renderHighlightedText(msg.text)}
      </p>
    );
  };

  const quickFilters: Array<{
    id: ChatQuickFilter;
    label: string;
    count: number;
    icon: React.ReactNode;
    spanFullMobile?: boolean;
  }> = [
    {
      id: 'all',
      label: 'همه',
      count: stats.totalMessages,
      icon: <MessageSquareText className="w-3.5 h-3.5" />,
    },
    {
      id: 'pinned',
      label: 'سنجاق‌شده',
      count: stats.pinnedCount,
      icon: <Pin className="w-3.5 h-3.5" />,
    },
    {
      id: 'media',
      label: 'رسانه',
      count: stats.photoCount + stats.stickerCount,
      icon: <ImageIcon className="w-3.5 h-3.5" />,
    },
    {
      id: 'reactions',
      label: 'واکنش‌دار',
      count: stats.reactionMessageCount,
      icon: <SmilePlus className="w-3.5 h-3.5" />,
    },
    {
      id: 'bookmarked',
      label: 'نشانک‌ها',
      count: bookmarkedIds.length,
      icon: <Bookmark className="w-3.5 h-3.5" />,
      spanFullMobile: true,
    },
  ];

  const hasActiveFilters = Boolean(query.trim() || senderId || quickFilter !== 'all');
  const activeFilterCount =
    (senderId ? 1 : 0) + (quickFilter !== 'all' ? 1 : 0);

  const canShowResumeBanner = Boolean(
    !resumeDismissed &&
      lastVisitedDay &&
      archiveDays.length > 1 &&
      archiveDays.some((d) => d.day === lastVisitedDay) &&
      lastVisitedDay !== archiveDays[0]?.day
  );

  return (
    <div className="space-y-2.5 pb-16 lg:pb-6">
      {/* Streamlined Compact Search & Collapsible Toolbar */}
      <div className="pixel-card p-2.5 space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--app-text-subtle)] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجو در پیام‌ها، فرستنده یا منبع..."
              className="pixel-input w-full pr-8 pl-7 py-1.5 text-xs min-h-[38px]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="پاک کردن جستجو"
                className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--app-text-subtle)] hover:text-[var(--app-text)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setShowFilters((p) => !p);
            }}
            aria-expanded={showFilters}
            aria-label="فیلتر پیام‌ها"
            className={`${
              showFilters || activeFilterCount > 0 ? 'pixel-btn-active' : 'pixel-btn'
            } px-2.5 h-[38px] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">فیلتر</span>
            {activeFilterCount > 0 && (
              <span className="tabular-nums text-[10px]">
                ({toPersianDigits(activeFilterCount)})
              </span>
            )}
          </button>

          {archiveDays.length > 1 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setShowDaysBar((p) => !p);
              }}
              aria-expanded={showDaysBar}
              aria-label="پرش به روزهای فعال"
              className={`${
                showDaysBar ? 'pixel-btn-active' : 'pixel-btn'
              } px-2.5 h-[38px] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">روزها</span>
            </button>
          )}
        </div>

        {/* Search Match Step Navigator */}
        {query.trim().length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--app-border-soft)] text-[11px]">
            <span className="text-[var(--app-text-muted)] font-bold tabular-nums">
              {filteredMessages.length > 0
                ? `نتیجه ${toPersianDigits(matchCursor + 1)} از ${toPersianDigits(
                    filteredMessages.length
                  )}`
                : 'نتیجه‌ای یافت نشد'}
            </span>
            {filteredMessages.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleStepSearchMatch(-1)}
                  aria-label="نتیجه قبلی"
                  className="pixel-btn px-2 py-1 text-[11px] font-bold inline-flex items-center gap-0.5 min-h-[28px]"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>قبلی</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStepSearchMatch(1)}
                  aria-label="نتیجه بعدی"
                  className="pixel-btn px-2 py-1 text-[11px] font-bold inline-flex items-center gap-0.5 min-h-[28px]"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>بعدی</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Collapsible Filters Panel */}
        {showFilters && (
          <div className="pt-2 border-t border-[var(--app-border-soft)] space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--app-text-muted)]">
              <span>{toPersianDigits(archive.subtitle)} · {toPersianDigits(stats.totalMessages)} پیام</span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSenderId(null);
                    setQuickFilter('all');
                  }}
                  className="font-bold text-[var(--app-coral)] inline-flex items-center gap-1 hover:underline"
                >
                  <X className="w-3 h-3" />
                  <span>پاک کردن فیلتر</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {quickFilters.map((f) => {
                const active = quickFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setQuickFilter(f.id)}
                    className={`${
                      active ? 'pixel-btn-active' : 'pixel-btn'
                    } ${
                      f.spanFullMobile ? 'col-span-2 sm:col-span-1' : ''
                    } px-2 py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 min-h-[34px] whitespace-nowrap`}
                  >
                    {f.icon}
                    <span>{f.label}</span>
                    <span className="tabular-nums opacity-75">({toPersianDigits(f.count)})</span>
                  </button>
                );
              })}
            </div>

            {/* Member Filter Strip (mobile/tablet; desktop also has sidebar) */}
            <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1">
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
                const count = stats.perUserCounts[u.id] ?? 0;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSenderId(senderId === u.id ? null : u.id)}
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
                    <span className="tabular-nums opacity-70">({toPersianDigits(count)})</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Collapsible Quick Day Jump Bar */}
        {showDaysBar && archiveDays.length > 1 && (
          <nav
            aria-label="نوار پرش سریع بین روزهای فعال"
            className="pt-2 border-t border-[var(--app-border-soft)] flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            {archiveDays.map((d) => {
              const isLast = lastVisitedDay === d.day;
              return (
                <button
                  key={d.day}
                  type="button"
                  onClick={() => handleJumpToDay(d.day)}
                  aria-current={isLast ? 'date' : undefined}
                  title={d.label}
                  className={`${
                    isLast ? 'pixel-btn-active' : 'pixel-btn'
                  } px-2.5 py-1 text-[11px] font-bold shrink-0 whitespace-nowrap min-h-[32px] inline-flex items-center gap-1`}
                >
                  <span>{d.shortLabel}</span>
                  <span className="text-[10px] opacity-70 tabular-nums">
                    ({toPersianDigits(d.count)})
                  </span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Last Visited Day Resume Chip */}
      {canShowResumeBanner && lastVisitedDay && (
        <div className="pixel-panel-soft px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0 text-[var(--app-text)]">
            <Calendar className="w-3.5 h-3.5 text-[var(--app-accent)] shrink-0" />
            <span className="truncate">
              آخرین روز:{' '}
              <strong className="font-extrabold">{formatChatDayPersian(lastVisitedDay)}</strong>
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleJumpToDay(lastVisitedDay)}
              className="pixel-btn-active px-2.5 py-1 text-[11px] font-bold min-h-[28px]"
            >
              ادامه مطالعه
            </button>
            <button
              type="button"
              onClick={() => setResumeDismissed(true)}
              aria-label="بستن یادآور آخرین روز"
              className="p-1 text-[var(--app-text-muted)] hover:text-[var(--app-text)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Results count */}
      <div className="flex items-center justify-between text-[11px] text-[var(--app-text-muted)] px-1">
        <span className="tabular-nums">
          نمایش {toPersianDigits(visibleMessages.length)} از {toPersianDigits(filteredMessages.length)}{' '}
          پیام
        </span>
        {filteredMessages.length > 0 && (
          <span>{toPersianDigits(dayGroups.length)} روز</span>
        )}
      </div>

      {/* Message Stream (supports horizontal swipe between days) */}
      {filteredMessages.length === 0 ? (
        <div className="pixel-card p-6 text-center space-y-2.5">
          <p className="text-sm font-bold text-[var(--app-text-muted)]">
            پیامی با این فیلتر پیدا نشد.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSenderId(null);
              setQuickFilter('all');
            }}
            className="pixel-btn px-3.5 py-2 text-xs font-bold"
          >
            نمایش همه پیام‌ها
          </button>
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
              id={`chat-day-${group.day}`}
              data-chat-day={group.day}
              className="space-y-2.5 scroll-mt-16"
            >
              <div className="flex justify-center py-1">
                <span className="px-3 py-1 text-[11px] font-bold rounded-[5px] bg-[var(--app-surface-muted)] border border-[var(--app-border-soft)] text-[var(--app-text-muted)]">
                  {group.label}
                </span>
              </div>

              <div className="space-y-2.5">
                {group.messages.map((msg) => {
                  if (msg.type === 'service') {
                    return (
                      <div key={msg.id} id={`chat-msg-${msg.id}`} className="flex justify-center py-0.5">
                        <span className="px-3 py-1 text-[11px] font-medium rounded-[5px] bg-[var(--app-bg-deep)]/85 text-[var(--app-text-muted)] text-center">
                          {formatServiceMessagePersian(msg.text ?? '')}
                        </span>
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
                  const isHighlighted = highlightedId === msg.id;
                  const isStickerOnly = Boolean(msg.media && msg.mtype === 'sticker' && !msg.text);

                  return (
                    <article
                      key={msg.id}
                      id={`chat-msg-${msg.id}`}
                      className={`flex items-start gap-2 transition-colors rounded-[6px] ${
                        isHighlighted
                          ? 'bg-[var(--app-accent-soft)] ring-2 ring-[var(--app-accent-border)] p-1.5 -m-1.5'
                          : ''
                      }`}
                    >
                      <div
                        className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-[11px] font-extrabold text-white border border-black/15 mt-0.5"
                        style={{ backgroundColor: senderColor }}
                        aria-hidden="true"
                      >
                        {getInitials(senderName)}
                      </div>

                      <div
                        className={`min-w-0 max-w-[88%] flex-1 rounded-[8px] ${
                          isStickerOnly
                            ? 'bg-transparent p-1 space-y-1'
                            : 'bg-[var(--app-surface-elevated)] border border-[var(--app-border-soft)] px-3 py-2 space-y-1.5 shadow-[0_1px_0_var(--app-shadow)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                          <span
                            className="text-xs font-extrabold truncate sender-name-ink"
                            style={{ '--sender-color': senderColor } as React.CSSProperties}
                          >
                            <bdi>{senderName}</bdi>
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px] text-[var(--app-text-subtle)] shrink-0">
                            {msg.pinned && (
                              <span
                                className="inline-flex items-center text-[var(--app-coral)]"
                                title="پیام سنجاق‌شده"
                              >
                                <Pin className="w-3 h-3" />
                              </span>
                            )}
                            {msg.edited && <span>ویرایش‌شده</span>}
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
                              بازارسال از <bdi>{renderHighlightedText(msg.fwd)}</bdi>
                            </span>
                          </div>
                        )}

                        {msg.replyTo != null &&
                          (replyTarget ? (
                            <button
                              type="button"
                              onClick={() => handleJumpToMessage(replyTarget.id)}
                              className="w-full text-right rounded-[4px] bg-[var(--app-surface-muted)] border-r-2 border-[var(--app-accent)] px-2 py-1 space-y-0.5 hover:bg-[var(--app-accent-soft)] transition-colors"
                            >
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
                            </button>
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
                            className="block w-full max-w-[320px] overflow-hidden rounded-[6px] border border-[var(--app-border)] bg-[var(--app-surface-muted)] hover:border-[var(--app-accent-border)] transition-colors"
                          >
                            <img
                              src={msg.photo}
                              alt={msg.text || `تصویر ارسالی از ${senderName}`}
                              loading="lazy"
                              className="w-full max-h-[260px] object-cover block"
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
                              className="w-32 h-32 object-contain block"
                            />
                          </button>
                        )}

                        {renderMessageContent(msg)}

                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {msg.reactions.map((r) => {
                              const key = `${msg.id}:${r.emoji}`;
                              const active = Boolean(toggledReactions[key]);
                              return (
                                <button
                                  key={r.emoji}
                                  type="button"
                                  onClick={() => onToggleReaction(msg.id, r.emoji)}
                                  aria-pressed={active}
                                  className={`px-2 py-0.5 rounded-[4px] border text-[11px] font-bold tabular-nums inline-flex items-center gap-1 min-h-[28px] transition-colors ${
                                    active
                                      ? 'bg-[var(--app-accent-soft)] border-[var(--app-accent-border)] text-[var(--app-accent-strong)]'
                                      : 'bg-[var(--app-surface-muted)] border-[var(--app-border-soft)] text-[var(--app-text)] hover:border-[var(--app-border)]'
                                  }`}
                                >
                                  <span aria-hidden="true">{r.emoji}</span>
                                  <span>{toPersianDigits(r.count + (active ? 1 : 0))}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}

          {visibleCount < filteredMessages.length && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="pixel-btn-primary px-4 py-2 text-xs font-bold min-h-[40px]"
              >
                نمایش {toPersianDigits(Math.min(PAGE_SIZE, filteredMessages.length - visibleCount))}{' '}
                پیام بعدی
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filteredMessages.length)}
                className="pixel-btn px-3 py-2 text-xs font-bold min-h-[40px]"
              >
                نمایش همه ({toPersianDigits(filteredMessages.length)})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
