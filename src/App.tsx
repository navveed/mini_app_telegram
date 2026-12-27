import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Loader2,
  MessageSquareText,
  Moon,
  Pin,
  Play,
  RefreshCw,
  Settings,
  Share2,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { WISECAST_ARCHIVE_META, WISECAST_ARCHIVE_URL } from './data/seedData';
import type { ParsedChatArchive } from './types/chatArchive';
import {
  computeChatStats,
  evaluateVerticalDismissSwipe,
  getInitials,
  parseChatArchiveJson,
  toggleBookmarkId,
} from './utils/chatArchive';
import { fontScaleToMultiplier, toPersianDigits } from './utils/blogLogic';
import {
  initTelegramMiniApp,
  shareTextSafely,
  syncTelegramBackButton,
  syncTelegramColors,
  triggerHaptic,
} from './utils/telegram';
import { useStudioPlayer } from './hooks/useStudioPlayer';
import { ChatArchiveView } from './components/ChatArchiveView';
import { ChatStudioPlayerView } from './components/ChatStudioPlayerView';
import { FloatingMiniPlayer } from './components/FloatingMiniPlayer';
import {
  ArchiveStatsView,
  PinnedMessagesView,
  type DisplaySettings,
} from './components/ArchiveExtrasViews';

type ArchiveTab = 'chat' | 'pinned' | 'media' | 'stats';

const STORAGE_KEY_SETTINGS = 'wisecast_archive_settings_v1';
const STORAGE_KEY_REACTIONS = 'wisecast_archive_reactions_v1';
const STORAGE_KEY_BOOKMARKS = 'wisecast_archive_bookmarks_v1';
const STORAGE_KEY_LAST_DAY = 'wisecast_archive_last_day_v1';

interface LightboxPayload {
  src: string;
  alt: string;
  msgId?: number;
}

const DEFAULT_SETTINGS: DisplaySettings = {
  theme: 'light',
  fontSize: 'md',
  syncTelegramTheme: true,
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [archive, setArchive] = useState<ParsedChatArchive | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ArchiveTab>('chat');
  const [selectedSenderId, setSelectedSenderId] = useState<string | null>(null);
  const [focusMessageId, setFocusMessageId] = useState<number | null>(null);
  const [lightbox, setLightbox] = useState<LightboxPayload | null>(null);
  const [lightboxDragY, setLightboxDragY] = useState(0);
  const lightboxTouchRef = useRef<{ x: number; y: number } | null>(null);
  const [miniPlayerMinimized, setMiniPlayerMinimized] = useState(false);

  const [settings, setSettings] = useState<DisplaySettings>(() =>
    loadJson(STORAGE_KEY_SETTINGS, DEFAULT_SETTINGS)
  );
  const [toggledReactions, setToggledReactions] = useState<Record<string, boolean>>(() =>
    loadJson(STORAGE_KEY_REACTIONS, {})
  );
  const [bookmarkedIds, setBookmarkedIds] = useState<number[]>(() => {
    const loaded = loadJson<unknown>(STORAGE_KEY_BOOKMARKS, []);
    return Array.isArray(loaded)
      ? loaded.filter((id): id is number => typeof id === 'number' && Number.isFinite(id))
      : [];
  });
  const [lastVisitedDay, setLastVisitedDay] = useState<string | null>(() => {
    const loaded = loadJson<unknown>(STORAGE_KEY_LAST_DAY, null);
    return typeof loaded === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(loaded) ? loaded : null;
  });
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2200);
  };

  const player = useStudioPlayer({
    archive,
    isPlayerViewVisible: activeTab === 'media',
    onVisitDay: setLastVisitedDay,
  });

  const loadArchive = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(WISECAST_ARCHIVE_URL);
      if (!res.ok) {
        throw new Error(`خطا در بارگذاری آرشیو (${res.status})`);
      }
      const raw: unknown = await res.json();
      const parsed = parseChatArchiveJson(raw);
      if (!parsed) {
        throw new Error('ساختار فایل آرشیو گفتگو معتبر نیست.');
      }
      setArchive(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در خواندن داده‌های آرشیو.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadArchive();
  }, []);

  // Initialize Telegram Mini App SDK once
  useEffect(() => {
    const tg = initTelegramMiniApp();
    if (!tg) return;
    if (settings.syncTelegramTheme && (tg.colorScheme === 'dark' || tg.colorScheme === 'light')) {
      setSettings((prev) => ({ ...prev, theme: tg.colorScheme! }));
    }
    const handleThemeEvent = () => {
      if (tg.colorScheme === 'dark' || tg.colorScheme === 'light') {
        setSettings((prev) =>
          prev.syncTelegramTheme ? { ...prev, theme: tg.colorScheme! } : prev
        );
      } else {
        syncTelegramColors(settings.theme, settings.syncTelegramTheme);
      }
    };
    tg.onEvent?.('themeChanged', handleThemeEvent);
    return () => {
      tg.offEvent?.('themeChanged', handleThemeEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync theme & font scale on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', settings.theme === 'dark');
    root.style.setProperty('--app-font-scale', String(fontScaleToMultiplier(settings.fontSize)));
    syncTelegramColors(settings.theme, settings.syncTelegramTheme);
  }, [settings.theme, settings.fontSize, settings.syncTelegramTheme]);

  // Persist settings & reaction toggles
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_REACTIONS, JSON.stringify(toggledReactions));
    } catch {
      // Ignore quota errors
    }
  }, [toggledReactions]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_BOOKMARKS, JSON.stringify(bookmarkedIds));
    } catch {
      // Ignore quota errors
    }
  }, [bookmarkedIds]);

  useEffect(() => {
    try {
      if (lastVisitedDay) {
        window.localStorage.setItem(STORAGE_KEY_LAST_DAY, JSON.stringify(lastVisitedDay));
      } else {
        window.localStorage.removeItem(STORAGE_KEY_LAST_DAY);
      }
    } catch {
      // Ignore quota errors
    }
  }, [lastVisitedDay]);

  // Wire Telegram BackButton to close lightbox first, then sub-tabs before exiting app
  useEffect(() => {
    const shouldShowBack = Boolean(lightbox) || activeTab !== 'chat';
    return syncTelegramBackButton(shouldShowBack, () => {
      triggerHaptic('selection');
      if (lightbox) {
        setLightbox(null);
      } else if (activeTab !== 'chat') {
        setActiveTab('chat');
        window.scrollTo({ top: 0 });
      }
    });
  }, [lightbox, activeTab]);

  // Close lightbox with Escape key
  useEffect(() => {
    if (!lightbox) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightbox(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightbox]);

  const stats = useMemo(() => (archive ? computeChatStats(archive) : null), [archive]);

  const activeReactionCount = useMemo(
    () => Object.values(toggledReactions).filter(Boolean).length,
    [toggledReactions]
  );

  const handleToggleReaction = (msgId: number, emoji: string) => {
    triggerHaptic('light');
    const key = `${msgId}:${emoji}`;
    setToggledReactions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleBookmark = (msgId: number) => {
    triggerHaptic('selection');
    setBookmarkedIds((prev) => {
      const next = toggleBookmarkId(prev, msgId);
      const added = next.length > prev.length;
      showToast(added ? 'پیام به نشانک‌ها اضافه شد' : 'نشانک پیام برداشته شد');
      return next;
    });
  };

  const handleResetReactions = () => {
    triggerHaptic('selection');
    setToggledReactions({});
    showToast('واکنش‌های ثبت‌شده بازنشانی شدند');
  };

  const handleJumpToMessage = (messageId: number) => {
    triggerHaptic('selection');
    setSelectedSenderId(null);
    setActiveTab('chat');
    setFocusMessageId(messageId);
  };

  const handleFilterMember = (userId: string) => {
    triggerHaptic('selection');
    setSelectedSenderId((prev) => (prev === userId && activeTab === 'chat' ? null : userId));
    setActiveTab('chat');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSwitchTab = (tab: ArchiveTab) => {
    triggerHaptic('selection');
    setActiveTab(tab);
    window.scrollTo({ top: 0 });
  };

  const handleToggleTheme = () => {
    triggerHaptic('light');
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
      syncTelegramTheme: false,
    }));
  };

  const handleShare = async () => {
    triggerHaptic('success');
    const title = archive?.title ?? WISECAST_ARCHIVE_META.chatTitle;
    const summary = `آرشیو گفتگوی تلگرام ${title} (${toPersianDigits(
      stats?.totalMessages ?? WISECAST_ARCHIVE_META.messageCount
    )} پیام · ${toPersianDigits(stats?.memberCount ?? WISECAST_ARCHIVE_META.memberCount)} عضو)`;
    const ok = await shareTextSafely(title, summary);
    showToast(ok ? 'لینک آرشیو کپی شد' : 'آماده اشتراک‌گذاری');
  };

  const navItems: Array<{
    id: ArchiveTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'chat',
      label: 'گفتگو',
      icon: <MessageSquareText className="w-4 h-4" />,
      badge: stats?.totalMessages,
    },
    {
      id: 'pinned',
      label: 'سنجاق‌شده',
      icon: <Pin className="w-4 h-4" />,
      badge: stats?.pinnedCount,
    },
    {
      id: 'media',
      label: 'پلیر',
      icon: <Play className="w-4 h-4" />,
    },
    {
      id: 'stats',
      label: 'تنظیمات',
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  const renderBody = () => {
    if (loading) {
      return (
        <div className="pixel-card p-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--app-accent)]" />
          <p className="text-sm font-bold text-[var(--app-text-muted)]">
            در حال بارگذاری آرشیو WiseCast - BBBBBB...
          </p>
        </div>
      );
    }

    if (error || !archive || !stats) {
      return (
        <div className="pixel-card p-8 text-center space-y-3">
          <p className="text-sm font-bold text-[var(--app-coral)]">
            {error || 'امکان بارگذاری آرشیو گفتگو وجود ندارد.'}
          </p>
          <button
            type="button"
            onClick={() => void loadArchive()}
            className="pixel-btn-primary px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" />
            <span>تلاش مجدد</span>
          </button>
        </div>
      );
    }

    switch (activeTab) {
      case 'pinned':
        return (
          <PinnedMessagesView archive={archive} onJumpToMessage={handleJumpToMessage} />
        );
      case 'media':
        return (
          <ChatStudioPlayerView
            archive={archive}
            player={player}
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            lastVisitedDay={lastVisitedDay}
            onJumpToMessage={handleJumpToMessage}
            onOpenLightbox={(payload) => {
              setLightboxDragY(0);
              setLightbox(payload);
            }}
            onShowToast={showToast}
          />
        );
      case 'stats':
        return (
          <ArchiveStatsView
            settings={settings}
            reactionToggleCount={activeReactionCount}
            onUpdateSettings={(patch) =>
              setSettings((prev) => ({ ...prev, ...patch }))
            }
            onResetReactions={handleResetReactions}
          />
        );
      case 'chat':
      default:
        return (
          <ChatArchiveView
            archive={archive}
            stats={stats}
            toggledReactions={toggledReactions}
            onToggleReaction={handleToggleReaction}
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            lastVisitedDay={lastVisitedDay}
            onVisitDay={setLastVisitedDay}
            onOpenLightbox={(payload) => {
              setLightboxDragY(0);
              setLightbox(payload);
            }}
            focusMessageId={focusMessageId}
            onClearFocusMessage={() => setFocusMessageId(null)}
            selectedSenderId={selectedSenderId}
            onSelectSenderId={setSelectedSenderId}
            onShowToast={showToast}
          />
        );
    }
  };

  const displayTitle = archive?.title ?? WISECAST_ARCHIVE_META.chatTitle;

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-30 border-b-2 border-[var(--app-border)] bg-[var(--app-bg)]/95 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-3.5 h-12 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => handleSwitchTab('chat')}
            className="flex items-center gap-2 min-w-0 shrink-0"
          >
            <div className="w-8 h-8 rounded-[5px] border-2 border-[var(--app-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-strong)] flex items-center justify-center shrink-0">
              <MessageSquareText className="w-4 h-4" />
            </div>
            <div className="min-w-0 text-right leading-tight">
              <div className="flex items-center gap-1">
                <span className="text-sm font-extrabold text-[var(--app-text)] truncate">
                  <bdi>{displayTitle}</bdi>
                </span>
                <BadgeCheck className="w-4 h-4 text-[var(--app-accent)] shrink-0" />
              </div>
              <div className="text-[10px] text-[var(--app-text-muted)] tabular-nums hidden sm:block">
                {toPersianDigits(stats?.memberCount ?? WISECAST_ARCHIVE_META.memberCount)} عضو ·{' '}
                {toPersianDigits(stats?.totalMessages ?? WISECAST_ARCHIVE_META.messageCount)} پیام
              </div>
            </div>
          </button>

          {/* Desktop 1-line Nav */}
          <nav className="hidden lg:flex items-center gap-5 text-sm font-bold text-[var(--app-text-muted)]">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchTab(item.id)}
                className={`whitespace-nowrap shrink-0 pb-0.5 inline-flex items-center gap-1.5 transition-colors ${
                  activeTab === item.id
                    ? 'text-[var(--app-accent-strong)] border-b-2 border-[var(--app-accent)]'
                    : 'hover:text-[var(--app-text)]'
                }`}
              >
                <span>{item.label}</span>
                {typeof item.badge === 'number' && (
                  <span className="text-[11px] opacity-75 tabular-nums">
                    ({toPersianDigits(item.badge)})
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={settings.theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
              className="w-9 h-9 rounded-[5px] flex items-center justify-center text-[var(--app-text-muted)] hover:bg-[var(--app-surface)] hover:text-[var(--app-text)] transition-colors"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[var(--app-amber)]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="اشتراک‌گذاری آرشیو"
              className="w-9 h-9 rounded-[5px] flex items-center justify-center text-[var(--app-text-muted)] hover:bg-[var(--app-surface)] hover:text-[var(--app-text)] transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex-1 w-full max-w-5xl mx-auto px-3.5 pt-3.5 pb-[124px] lg:pb-16 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block lg:col-span-4 space-y-3.5 sticky top-[72px]">
          <div className="pixel-card p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-[6px] border-2 border-[var(--app-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-strong)] flex items-center justify-center shrink-0">
                <MessageSquareText className="w-6 h-6" />
              </div>
              <div className="min-w-0 text-right">
                <h1 className="text-base font-extrabold text-[var(--app-text)] truncate">
                  <bdi>{displayTitle}</bdi>
                </h1>
                <p className="text-xs text-[var(--app-text-muted)]">
                  آرشیو گفتگوی تلگرام
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-center pt-1">
              <div className="rounded-[4px] bg-[var(--app-surface-muted)] border border-[var(--app-border-soft)] py-1.5 px-1">
                <div className="text-sm font-extrabold text-[var(--app-text)] tabular-nums">
                  {toPersianDigits(stats?.totalMessages ?? WISECAST_ARCHIVE_META.messageCount)}
                </div>
                <div className="text-[10px] text-[var(--app-text-muted)]">پیام</div>
              </div>
              <div className="rounded-[4px] bg-[var(--app-surface-muted)] border border-[var(--app-border-soft)] py-1.5 px-1">
                <div className="text-sm font-extrabold text-[var(--app-text)] tabular-nums">
                  {toPersianDigits(stats?.memberCount ?? WISECAST_ARCHIVE_META.memberCount)}
                </div>
                <div className="text-[10px] text-[var(--app-text-muted)]">عضو</div>
              </div>
              <div className="rounded-[4px] bg-[var(--app-surface-muted)] border border-[var(--app-border-soft)] py-1.5 px-1">
                <div className="text-sm font-extrabold text-[var(--app-text)] tabular-nums">
                  {toPersianDigits(stats?.dayCount ?? WISECAST_ARCHIVE_META.dayCount)}
                </div>
                <div className="text-[10px] text-[var(--app-text-muted)]">روز فعال</div>
              </div>
            </div>

            <div className="text-[11px] text-[var(--app-text-muted)] text-center">
              {WISECAST_ARCHIVE_META.dateRangeLabel}
            </div>
          </div>

          {/* Quick Nav */}
          <div className="pixel-card p-2.5 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchTab(item.id)}
                className={`w-full px-3 py-2 rounded-[5px] text-xs font-bold flex items-center justify-between transition-colors ${
                  activeTab === item.id
                    ? 'bg-[var(--app-accent-soft)] text-[var(--app-accent-strong)]'
                    : 'text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && (
                  <span className="tabular-nums text-[11px] opacity-80">
                    {toPersianDigits(item.badge)}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Members Quick Filter */}
          {archive && stats && (
            <div className="pixel-card p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 px-1 pb-1">
                <span className="text-xs font-extrabold text-[var(--app-text)] inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[var(--app-accent)]" />
                  <span>اعضای گروه</span>
                </span>
                {selectedSenderId && (
                  <button
                    type="button"
                    onClick={() => setSelectedSenderId(null)}
                    className="text-[10px] font-bold text-[var(--app-coral)] hover:underline"
                  >
                    همه
                  </button>
                )}
              </div>

              {archive.users.map((user) => {
                const active = activeTab === 'chat' && selectedSenderId === user.id;
                const count = stats.perUserCounts[user.id] ?? 0;
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => handleFilterMember(user.id)}
                    className={`w-full px-2.5 py-1.5 rounded-[5px] text-xs flex items-center justify-between gap-2 transition-colors ${
                      active
                        ? 'bg-[var(--app-accent-soft)] text-[var(--app-accent-strong)] font-bold'
                        : 'text-[var(--app-text)] hover:bg-[var(--app-surface-muted)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[10px] font-extrabold text-white border border-black/15"
                        style={{ backgroundColor: user.color }}
                        aria-hidden="true"
                      >
                        {getInitials(user.name)}
                      </span>
                      <span className="truncate">
                        <bdi>{user.name}</bdi>
                      </span>
                    </span>
                    <span className="text-[11px] text-[var(--app-text-muted)] tabular-nums shrink-0">
                      {toPersianDigits(count)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Main Column */}
        <main className="lg:col-span-8 min-w-0">{renderBody()}</main>
      </div>

      {/* Cross-Tab Floating Mini-Player (visible across all other tabs) */}
      {archive && activeTab !== 'media' && (
        <FloatingMiniPlayer
          archive={archive}
          activeMessage={player.activeMessage}
          currentIndex={player.currentIndex}
          totalCount={player.studioMessages.length}
          progressPct={player.progressPct}
          isPlaying={player.isPlaying}
          minimized={miniPlayerMinimized}
          onToggleMinimize={() => {
            triggerHaptic('selection');
            setMiniPlayerMinimized((p) => !p);
          }}
          onTogglePlay={() => {
            player.togglePlay();
            if (miniPlayerMinimized) {
              setMiniPlayerMinimized(false);
            }
          }}
          onStep={player.step}
          onOpenStudio={() => handleSwitchTab('media')}
        />
      )}

      {/* Mobile Bottom Navigation (4 crisp tabs) */}
      <nav
        aria-label="منوی آرشیو گفتگو"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t-2 border-[var(--app-border)] bg-[var(--app-bg)]/95 backdrop-blur-sm pb-safe"
      >
        <div className="max-w-lg mx-auto px-2 py-1 grid grid-cols-4 gap-1.5">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchTab(item.id)}
                className={`${
                  active ? 'pixel-btn-active' : 'pixel-btn'
                } py-1 px-1 flex flex-col items-center justify-center gap-0.5 min-h-[42px]`}
              >
                {item.icon}
                <span className="text-[10px] font-bold whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Unified Media Lightbox with Touch Swipe-to-Dismiss */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="نمایش بزرگ تصویر"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => {
            setLightboxDragY(0);
            setLightbox(null);
          }}
        >
          <div
            className="pixel-card max-w-xl w-full p-3 space-y-2.5 transition-transform duration-150"
            style={{
              transform: lightboxDragY !== 0 ? `translateY(${lightboxDragY}px)` : undefined,
              opacity:
                lightboxDragY !== 0
                  ? Math.max(0.45, 1 - Math.abs(lightboxDragY) / 260)
                  : 1,
            }}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              if (e.touches.length !== 1) return;
              lightboxTouchRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            }}
            onTouchMove={(e) => {
              if (!lightboxTouchRef.current || e.touches.length !== 1) return;
              const dy = e.touches[0].clientY - lightboxTouchRef.current.y;
              const dx = e.touches[0].clientX - lightboxTouchRef.current.x;
              if (Math.abs(dy) > Math.abs(dx)) {
                setLightboxDragY(dy);
              }
            }}
            onTouchEnd={(e) => {
              if (!lightboxTouchRef.current || e.changedTouches.length !== 1) return;
              const dx = e.changedTouches[0].clientX - lightboxTouchRef.current.x;
              const dy = e.changedTouches[0].clientY - lightboxTouchRef.current.y;
              lightboxTouchRef.current = null;
              if (evaluateVerticalDismissSwipe(dx, dy)) {
                triggerHaptic('selection');
                setLightboxDragY(0);
                setLightbox(null);
              } else {
                setLightboxDragY(0);
              }
            }}
          >
            <div className="w-10 h-1 rounded-full bg-[var(--app-border)]/70 mx-auto sm:hidden" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--app-text)] truncate">
                {lightbox.alt}
              </span>
              <button
                type="button"
                onClick={() => {
                  setLightboxDragY(0);
                  setLightbox(null);
                }}
                aria-label="بستن تصویر"
                className="pixel-btn p-1.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-hidden rounded-[5px] bg-[var(--app-surface-muted)] flex items-center justify-center">
              <img
                src={lightbox.src}
                alt={lightbox.alt}
                className="max-h-[70vh] w-auto object-contain block"
              />
            </div>
            {typeof lightbox.msgId === 'number' && activeTab !== 'chat' && (
              <button
                type="button"
                onClick={() => {
                  const target = lightbox.msgId!;
                  setLightboxDragY(0);
                  setLightbox(null);
                  handleJumpToMessage(target);
                }}
                className="pixel-btn-primary w-full py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <span>پرش به پیام در گفتگو</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Lightweight Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[66px] left-1/2 -translate-x-1/2 z-50 pixel-card px-4 py-2 text-xs font-bold text-[var(--app-text)] shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
