export interface ChatUser {
  id: string;
  name: string;
  color: string;
  avatar?: string;
}

export interface ChatEntity {
  type: 'plain' | 'mention' | string;
  text: string;
}

export interface ChatReaction {
  emoji: string;
  count: number;
}

export interface ChatMessage {
  id: number;
  type: 'msg' | 'service';
  from?: string;
  text?: string;
  ents?: ChatEntity[];
  fwd?: string;
  edited?: boolean;
  day: string;
  time?: string;
  replyTo?: number | null;
  photo?: string;
  reactions?: ChatReaction[];
  pinned?: boolean;
  mtype?: string;
  media?: string;
  mvid?: boolean;
}

export interface ChatArchiveState {
  title: string;
  subtitle?: string;
  theme?: string;
  users: ChatUser[];
  messages: ChatMessage[];
}

export interface ParsedChatArchive {
  app: string;
  version: number;
  title: string;
  subtitle: string;
  users: ChatUser[];
  usersById: Record<string, ChatUser>;
  messages: ChatMessage[];
  messagesById: Record<number, ChatMessage>;
}

export interface ChatDayGroup {
  day: string;
  label: string;
  messages: ChatMessage[];
}

export interface ChatDaySummary {
  day: string;
  label: string;
  shortLabel: string;
  count: number;
  firstMessageId: number;
}

export type ChatQuickFilter = 'all' | 'pinned' | 'media' | 'reactions' | 'bookmarked';

export interface ChatArchiveStats {
  totalMessages: number;
  userMessages: number;
  serviceMessages: number;
  memberCount: number;
  dayCount: number;
  firstDay: string;
  lastDay: string;
  photoCount: number;
  stickerCount: number;
  pinnedCount: number;
  reactionMessageCount: number;
  forwardedCount: number;
  editedCount: number;
  perUserCounts: Record<string, number>;
}
