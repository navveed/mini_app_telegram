export type PostType = 'article' | 'audio' | 'media' | 'note';

export type FeedTab = 'all' | 'article' | 'audio' | 'media' | 'note';

export type AppView =
  | 'feed'
  | 'archive'
  | 'audio'
  | 'bookmarks'
  | 'bio'
  | 'settings'
  | 'admin'
  | 'post'
  | 'comments';

export type FontScaleKey = 'sm' | 'md' | 'lg' | 'xl';

export type PixelArtKey =
  | 'web3_group'
  | 'pixel_artist'
  | 'crt_setup'
  | 'ai_palette'
  | 'tutorial_pc'
  | 'retro_tv'
  | 'cassette_player'
  | 'punk_avatar'
  | 'bot_avatar';

export interface PostReaction {
  emoji: string;
  count: number;
  reacted: boolean;
}

export interface AudioTrackMeta {
  title: string;
  subtitle: string;
  durationSec: number;
  waveform: number[];
  audioUrl?: string;
}

export interface BlogPost {
  id: string;
  type: PostType;
  title: string;
  excerpt: string;
  content: string[];
  quote?: string;
  quoteAuthor?: string;
  authorHandle: string;
  authorName: string;
  createdAtLabel: string;
  createdAtIso: string;
  readTimeMinutes?: number;
  views: number;
  likes: number;
  likedByMe: boolean;
  bookmarked: boolean;
  pinned?: boolean;
  isDraft?: boolean;
  tags: string[];
  categories: string[];
  artKey?: PixelArtKey;
  coverDataUrl?: string;
  coverSvg?: string;
  coverAlt?: string;
  audio?: AudioTrackMeta;
  reactions?: PostReaction[];
  chatArchiveUrl?: string;
  chatArchiveMeta?: {
    chatTitle: string;
    memberCount: number;
    messageCount: number;
    dayCount: number;
    photoCount: number;
    stickerCount: number;
    pinnedCount: number;
    dateRangeLabel: string;
  };
  commentCountBase: number;
}

export interface BlogComment {
  id: string;
  postId: string;
  authorHandle: string;
  authorName: string;
  avatarVariant: 'scribe' | 'kid' | 'dev' | 'sam' | 'wanderer';
  text: string;
  createdAtLabel: string;
  likes: number;
  likedByMe: boolean;
  pinned?: boolean;
  replyToHandle?: string;
  replies?: BlogComment[];
}

export interface AppSettings {
  theme: 'light' | 'dark';
  fontSize: FontScaleKey;
  notifyNewPosts: boolean;
  notifyPodcasts: boolean;
  notifyNotes: boolean;
  notifySound: boolean;
  syncTelegramTheme: boolean;
}

export interface CategoryItem {
  id: string;
  label: string;
  icon: string;
  postTypeFilter?: PostType | 'all';
  tagFilter?: string;
}

export interface SvgLayerItem {
  id: string;
  label: string;
  visible: boolean;
  fillOverride?: string;
}

export interface SvgTextItem {
  index: number;
  value: string;
}

export interface WebSearchResult {
  answer: string;
  sources: Array<{ url: string; title: string }>;
}
