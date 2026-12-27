import type { BlogPost } from '../types/blog';
import type {
  ChatArchiveStats,
  ChatDayGroup,
  ChatDaySummary,
  ChatMessage,
  ChatQuickFilter,
  ChatReaction,
  ChatUser,
  ParsedChatArchive,
} from '../types/chatArchive';
import { toPersianDigits } from './blogLogic';

const SAFE_IMAGE_DATA_URI_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

export function isSafeImageDataUri(value: unknown): value is string {
  return typeof value === 'string' && SAFE_IMAGE_DATA_URI_RE.test(value.trim());
}

export function sanitizeHexColor(value: unknown, fallback = '#1f6fc5'): string {
  return typeof value === 'string' && SAFE_HEX_COLOR_RE.test(value.trim())
    ? value.trim()
    : fallback;
}

export function getInitials(name: string): string {
  const cleaned = name.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '؟';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function parseChatArchiveJson(raw: unknown): ParsedChatArchive | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const stateRaw =
    root.state && typeof root.state === 'object' ? (root.state as Record<string, unknown>) : null;
  if (!stateRaw) return null;

  const usersRaw = Array.isArray(stateRaw.users) ? stateRaw.users : [];
  const messagesRaw = Array.isArray(stateRaw.messages) ? stateRaw.messages : [];

  const users: ChatUser[] = [];
  const usersById: Record<string, ChatUser> = {};

  for (const item of usersRaw) {
    if (!item || typeof item !== 'object') continue;
    const u = item as Record<string, unknown>;
    const id = typeof u.id === 'string' ? u.id.trim() : '';
    if (!id) continue;
    const user: ChatUser = {
      id,
      name: typeof u.name === 'string' && u.name.trim() ? u.name.trim() : id,
      color: sanitizeHexColor(u.color),
      avatar: isSafeImageDataUri(u.avatar) ? u.avatar : undefined,
    };
    users.push(user);
    usersById[id] = user;
  }

  const messages: ChatMessage[] = [];
  const messagesById: Record<number, ChatMessage> = {};

  for (const item of messagesRaw) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    if (m.hidden === true) continue;
    const id = typeof m.id === 'number' && Number.isFinite(m.id) ? m.id : null;
    if (id === null) continue;

    const reactions: ChatReaction[] = Array.isArray(m.reactions)
      ? m.reactions
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .map((r) => ({
            emoji: typeof r.emoji === 'string' ? r.emoji : '',
            count: typeof r.count === 'number' && Number.isFinite(r.count) ? Math.max(0, Math.round(r.count)) : 0,
          }))
          .filter((r) => r.emoji.length > 0 && r.count > 0)
      : [];

    const ents = Array.isArray(m.ents)
      ? m.ents
          .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
          .map((e) => ({
            type: typeof e.type === 'string' ? e.type : 'plain',
            text: typeof e.text === 'string' ? e.text : '',
          }))
          .filter((e) => e.text.length > 0)
      : undefined;

    const message: ChatMessage = {
      id,
      type: m.type === 'service' ? 'service' : 'msg',
      from: typeof m.from === 'string' ? m.from : undefined,
      text: typeof m.text === 'string' ? m.text : '',
      ents: ents && ents.length > 0 ? ents : undefined,
      fwd: typeof m.fwd === 'string' && m.fwd.trim() ? m.fwd.trim() : undefined,
      edited: Boolean(m.edited),
      day: typeof m.day === 'string' && m.day.trim() ? m.day.trim() : 'unknown',
      time: typeof m.time === 'string' ? m.time : undefined,
      replyTo: typeof m.replyTo === 'number' && Number.isFinite(m.replyTo) ? m.replyTo : null,
      photo: isSafeImageDataUri(m.photo) ? m.photo : undefined,
      reactions: reactions.length > 0 ? reactions : undefined,
      pinned: Boolean(m.pinned),
      mtype: typeof m.mtype === 'string' ? m.mtype : undefined,
      media: isSafeImageDataUri(m.media) ? m.media : undefined,
      mvid: Boolean(m.mvid),
    };

    messages.push(message);
    messagesById[id] = message;
  }

  return {
    app: typeof root.app === 'string' ? root.app : 'telegram-chat-studio',
    version: typeof root.v === 'number' ? root.v : 1,
    title:
      typeof stateRaw.title === 'string' && stateRaw.title.trim()
        ? stateRaw.title.trim()
        : 'گفتگوی آرشیوشده',
    subtitle:
      typeof stateRaw.subtitle === 'string' && stateRaw.subtitle.trim()
        ? stateRaw.subtitle.trim()
        : `${toPersianDigits(users.length)} عضو`,
    users,
    usersById,
    messages,
    messagesById,
  };
}

export function formatChatDayPersian(isoDay: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) return isoDay;
  const [y, m, d] = isoDay.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(date.getTime())) return isoDay;
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return toPersianDigits(isoDay);
  }
}

export function formatChatDayShortPersian(isoDay: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) return isoDay;
  const [y, m, d] = isoDay.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(date.getTime())) return isoDay;
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return toPersianDigits(isoDay);
  }
}

export function formatServiceMessagePersian(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return 'رویداد گروه';
  if (trimmed.endsWith(' invite members')) {
    const actor = trimmed.slice(0, -' invite members'.length).trim();
    return `${actor} اعضای جدید را دعوت کرد`;
  }
  if (trimmed.endsWith(' pin message')) {
    const actor = trimmed.slice(0, -' pin message'.length).trim();
    return `${actor} پیامی را سنجاق کرد`;
  }
  if (trimmed.endsWith(' migrate to supergroup')) {
    const actor = trimmed.slice(0, -' migrate to supergroup'.length).trim();
    return `${actor} گروه را به سوپرگروه ارتقا داد`;
  }
  return trimmed;
}

export function computeChatStats(archive: ParsedChatArchive): ChatArchiveStats {
  const days = new Set<string>();
  const perUserCounts: Record<string, number> = {};
  let userMessages = 0;
  let serviceMessages = 0;
  let photoCount = 0;
  let stickerCount = 0;
  let pinnedCount = 0;
  let reactionMessageCount = 0;
  let forwardedCount = 0;
  let editedCount = 0;

  for (const m of archive.messages) {
    if (m.day && m.day !== 'unknown') days.add(m.day);
    if (m.type === 'service') {
      serviceMessages += 1;
      continue;
    }
    userMessages += 1;
    if (m.from) {
      perUserCounts[m.from] = (perUserCounts[m.from] ?? 0) + 1;
    }
    if (m.photo) photoCount += 1;
    if (m.media) stickerCount += 1;
    if (m.pinned) pinnedCount += 1;
    if (m.reactions && m.reactions.length > 0) reactionMessageCount += 1;
    if (m.fwd) forwardedCount += 1;
    if (m.edited) editedCount += 1;
  }

  const sortedDays = Array.from(days).sort();

  return {
    totalMessages: archive.messages.length,
    userMessages,
    serviceMessages,
    memberCount: archive.users.length,
    dayCount: sortedDays.length,
    firstDay: sortedDays[0] ?? '',
    lastDay: sortedDays[sortedDays.length - 1] ?? '',
    photoCount,
    stickerCount,
    pinnedCount,
    reactionMessageCount,
    forwardedCount,
    editedCount,
    perUserCounts,
  };
}

export function filterChatMessages(
  messages: ChatMessage[],
  usersById: Record<string, ChatUser>,
  options: {
    query?: string;
    senderId?: string | null;
    quickFilter?: ChatQuickFilter;
    bookmarkedIds?: Set<number> | number[];
  }
): ChatMessage[] {
  const query = (options.query ?? '').trim().toLowerCase();
  const senderId = options.senderId ?? null;
  const quickFilter = options.quickFilter ?? 'all';
  const bookmarkSet =
    options.bookmarkedIds instanceof Set
      ? options.bookmarkedIds
      : Array.isArray(options.bookmarkedIds)
      ? new Set(options.bookmarkedIds)
      : null;

  return messages.filter((m) => {
    if (senderId) {
      if (m.type === 'service' || m.from !== senderId) return false;
    }

    if (quickFilter === 'pinned' && !m.pinned) return false;
    if (quickFilter === 'media' && !m.photo && !m.media) return false;
    if (quickFilter === 'reactions' && (!m.reactions || m.reactions.length === 0)) return false;
    if (quickFilter === 'bookmarked' && !bookmarkSet?.has(m.id)) return false;

    if (query) {
      const senderName = m.from ? usersById[m.from]?.name ?? m.from : '';
      const haystack = `${m.text ?? ''} ${senderName} ${m.fwd ?? ''}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

export function groupMessagesByDay(messages: ChatMessage[]): ChatDayGroup[] {
  const groups: ChatDayGroup[] = [];
  for (const m of messages) {
    const last = groups[groups.length - 1];
    if (last && last.day === m.day) {
      last.messages.push(m);
    } else {
      groups.push({
        day: m.day,
        label: formatChatDayPersian(m.day),
        messages: [m],
      });
    }
  }
  return groups;
}

export function extractArchiveDays(messages: ChatMessage[]): ChatDaySummary[] {
  const days: ChatDaySummary[] = [];
  const indexByDay = new Map<string, number>();

  for (const m of messages) {
    if (!m.day || m.day === 'unknown') continue;
    const existingIdx = indexByDay.get(m.day);
    if (existingIdx !== undefined) {
      days[existingIdx].count += 1;
    } else {
      indexByDay.set(m.day, days.length);
      days.push({
        day: m.day,
        label: formatChatDayPersian(m.day),
        shortLabel: formatChatDayShortPersian(m.day),
        count: 1,
        firstMessageId: m.id,
      });
    }
  }

  return days;
}

export function toggleBookmarkId(ids: number[], messageId: number): number[] {
  if (ids.includes(messageId)) {
    return ids.filter((id) => id !== messageId);
  }
  return [...ids, messageId];
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

export function splitHighlightSegments(text: string, query: string): HighlightSegment[] {
  const needle = query.trim();
  if (!needle || !text) {
    return text ? [{ text, match: false }] : [];
  }

  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const segments: HighlightSegment[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const idx = lowerText.indexOf(lowerNeedle, cursor);
    if (idx === -1) {
      segments.push({ text: text.slice(cursor), match: false });
      break;
    }
    if (idx > cursor) {
      segments.push({ text: text.slice(cursor, idx), match: false });
    }
    segments.push({ text: text.slice(idx, idx + needle.length), match: true });
    cursor = idx + needle.length;
  }

  return segments;
}

export interface MemberContribution {
  user: ChatUser;
  count: number;
  percent: number;
}

export function computeMemberContributions(
  archive: ParsedChatArchive,
  stats: ChatArchiveStats
): MemberContribution[] {
  const total = Math.max(1, stats.userMessages);
  return archive.users
    .map((user) => {
      const count = stats.perUserCounts[user.id] ?? 0;
      return {
        user,
        count,
        percent: Math.round((count / total) * 1000) / 10,
      };
    })
    .sort((a, b) => b.count - a.count);
}

export function ensureSeededPost(posts: BlogPost[], seededPost: BlogPost): BlogPost[] {
  const existingIndex = posts.findIndex((p) => p.id === seededPost.id);
  if (existingIndex === -1) {
    return [seededPost, ...posts];
  }
  const existing = posts[existingIndex];
  const merged: BlogPost = {
    ...seededPost,
    likes: existing.likes,
    likedByMe: existing.likedByMe,
    bookmarked: existing.bookmarked,
    views: existing.views,
    reactions: existing.reactions ?? seededPost.reactions,
  };
  const next = [...posts];
  next[existingIndex] = merged;
  return next;
}

export type StudioFilterMode = 'all' | 'media' | 'pinned';
export type StudioScrollMode = 'step' | 'teleprompter';

export const STUDIO_SPEED_OPTIONS = [0.5, 1, 1.5, 2, 3] as const;
export type StudioSpeed = (typeof STUDIO_SPEED_OPTIONS)[number];

export function nextPlaybackSpeed(current: StudioSpeed): StudioSpeed {
  const idx = STUDIO_SPEED_OPTIONS.indexOf(current);
  if (idx === -1) return 1;
  return STUDIO_SPEED_OPTIONS[(idx + 1) % STUDIO_SPEED_OPTIONS.length];
}

export function getStudioMessages(
  messages: ChatMessage[],
  mode: StudioFilterMode,
  senderId?: string | null
): ChatMessage[] {
  return messages.filter((m) => {
    if (senderId) {
      if (m.type === 'service' || m.from !== senderId) return false;
    }
    if (mode === 'media') {
      return Boolean(m.photo || m.media);
    }
    if (mode === 'pinned') {
      return Boolean(m.pinned);
    }
    return true;
  });
}

export function computeTeleprompterPixelsPerSec(speed: number): number {
  const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1;
  return Math.round(54 * safeSpeed);
}

export function computeMessageDwellMs(message: ChatMessage, speed: number): number {
  const safeSpeed = Number.isFinite(speed) && speed > 0 ? speed : 1;
  if (message.type === 'service') {
    return Math.round(1100 / safeSpeed);
  }
  const textLen = (message.text ?? '').trim().length;
  const mediaBonus = message.photo ? 900 : message.media ? 550 : 0;
  const baseMs = 1150 + Math.min(2600, Math.round(textLen * 16)) + mediaBonus;
  return Math.max(420, Math.round(baseMs / safeSpeed));
}

export function findDayJumpIndex(
  messages: ChatMessage[],
  currentIndex: number,
  direction: 'prev' | 'next'
): number {
  if (messages.length === 0) return 0;
  const clamped = Math.max(0, Math.min(messages.length - 1, currentIndex));
  const currentDay = messages[clamped].day;

  if (direction === 'next') {
    for (let i = clamped + 1; i < messages.length; i++) {
      if (messages[i].day !== currentDay) {
        return i;
      }
    }
    return messages.length - 1;
  }

  let currentDayStart = clamped;
  while (currentDayStart > 0 && messages[currentDayStart - 1].day === currentDay) {
    currentDayStart -= 1;
  }
  if (clamped > currentDayStart) {
    return currentDayStart;
  }
  if (currentDayStart === 0) {
    return 0;
  }
  const prevDay = messages[currentDayStart - 1].day;
  let prevDayStart = currentDayStart - 1;
  while (prevDayStart > 0 && messages[prevDayStart - 1].day === prevDay) {
    prevDayStart -= 1;
  }
  return prevDayStart;
}

export function wrapMatchCursor(currentIdx: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  const mod = (currentIdx + delta) % total;
  return mod < 0 ? mod + total : mod;
}

export function evaluateVerticalDismissSwipe(
  dx: number,
  dy: number,
  threshold = 72
): boolean {
  return Math.abs(dy) >= threshold && Math.abs(dy) > Math.abs(dx) * 1.25;
}

export function evaluateHorizontalDaySwipe(
  dx: number,
  dy: number,
  threshold = 68
): 'prev' | 'next' | null {
  if (Math.abs(dx) < threshold) return null;
  if (Math.abs(dy) > Math.abs(dx) * 0.7) return null;
  // In RTL layout: swiping finger left-to-right (dx > 0) moves forward to next day;
  // swiping right-to-left (dx < 0) moves back to previous day.
  return dx > 0 ? 'next' : 'prev';
}


