import type { BlogComment, BlogPost, FeedTab, FontScaleKey, PostType } from '../types/blog';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function formatCompactPersian(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '۰';
  if (value >= 1000) {
    const k = Math.round((value / 1000) * 10) / 10;
    const formatted = Number.isInteger(k) ? String(k) : k.toFixed(1);
    return `${toPersianDigits(formatted)} هزار`;
  }
  return toPersianDigits(Math.round(value));
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${toPersianDigits(String(mins).padStart(2, '0'))}:${toPersianDigits(String(secs).padStart(2, '0'))}`;
}

export function fontScaleToMultiplier(scale: FontScaleKey): number {
  switch (scale) {
    case 'sm':
      return 0.9;
    case 'md':
      return 1;
    case 'lg':
      return 1.12;
    case 'xl':
      return 1.24;
  }
}

export function filterPosts(
  posts: BlogPost[],
  options: {
    tab?: FeedTab;
    query?: string;
    tag?: string | null;
    category?: string | null;
    bookmarkedOnly?: boolean;
    includeDrafts?: boolean;
  }
): BlogPost[] {
  const {
    tab = 'all',
    query = '',
    tag = null,
    category = null,
    bookmarkedOnly = false,
    includeDrafts = false,
  } = options;

  const q = query.trim().toLowerCase();
  const normalizedTag = tag ? tag.replace(/^#/, '').trim().toLowerCase() : null;

  return posts.filter((post) => {
    if (!includeDrafts && post.isDraft) return false;
    if (bookmarkedOnly && !post.bookmarked) return false;
    if (tab !== 'all' && post.type !== tab) return false;
    if (category && category !== 'همه' && !post.categories.includes(category)) return false;
    if (
      normalizedTag &&
      !post.tags.some((t) => t.replace(/^#/, '').trim().toLowerCase() === normalizedTag)
    ) {
      return false;
    }
    if (q) {
      const haystack = [
        post.title,
        post.excerpt,
        post.content.join(' '),
        post.tags.join(' '),
        post.categories.join(' '),
        post.authorHandle,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function sortPostsPinnedFirst(posts: BlogPost[]): BlogPost[] {
  return [...posts].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) {
      return a.pinned ? -1 : 1;
    }
    return b.createdAtIso.localeCompare(a.createdAtIso);
  });
}

export function togglePostLike(posts: BlogPost[], postId: string): BlogPost[] {
  return posts.map((post) => {
    if (post.id !== postId) return post;
    const likedByMe = !post.likedByMe;
    return {
      ...post,
      likedByMe,
      likes: Math.max(0, post.likes + (likedByMe ? 1 : -1)),
    };
  });
}

export function togglePostBookmark(posts: BlogPost[], postId: string): BlogPost[] {
  return posts.map((post) =>
    post.id === postId ? { ...post, bookmarked: !post.bookmarked } : post
  );
}

export function togglePostReaction(posts: BlogPost[], postId: string, emoji: string): BlogPost[] {
  return posts.map((post) => {
    if (post.id !== postId || !post.reactions) return post;
    return {
      ...post,
      reactions: post.reactions.map((r) => {
        if (r.emoji !== emoji) return r;
        const reacted = !r.reacted;
        return { ...r, reacted, count: Math.max(0, r.count + (reacted ? 1 : -1)) };
      }),
    };
  });
}

export function countCommentsForPost(comments: BlogComment[], postId: string): number {
  let total = 0;
  for (const comment of comments) {
    if (comment.postId !== postId) continue;
    total += 1 + (comment.replies?.length ?? 0);
  }
  return total;
}

export function addCommentOrReply(
  comments: BlogComment[],
  payload: {
    postId: string;
    text: string;
    authorHandle: string;
    authorName: string;
    parentCommentId?: string | null;
    replyToHandle?: string;
    id?: string;
  }
): BlogComment[] {
  const trimmed = payload.text.trim();
  if (!trimmed) return comments;

  const newComment: BlogComment = {
    id: payload.id ?? `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    postId: payload.postId,
    authorHandle: payload.authorHandle,
    authorName: payload.authorName,
    avatarVariant: 'scribe',
    text: trimmed,
    createdAtLabel: 'همین الان',
    likes: 0,
    likedByMe: false,
    replyToHandle: payload.replyToHandle,
    replies: [],
  };

  if (!payload.parentCommentId) {
    return [newComment, ...comments];
  }

  return comments.map((comment) => {
    if (comment.id !== payload.parentCommentId) return comment;
    return {
      ...comment,
      replies: [...(comment.replies ?? []), newComment],
    };
  });
}

export function toggleCommentLike(comments: BlogComment[], commentId: string): BlogComment[] {
  return comments.map((c) => {
    if (c.id === commentId) {
      const likedByMe = !c.likedByMe;
      return { ...c, likedByMe, likes: Math.max(0, c.likes + (likedByMe ? 1 : -1)) };
    }
    if (c.replies && c.replies.length > 0) {
      return {
        ...c,
        replies: c.replies.map((r) => {
          if (r.id !== commentId) return r;
          const likedByMe = !r.likedByMe;
          return { ...r, likedByMe, likes: Math.max(0, r.likes + (likedByMe ? 1 : -1)) };
        }),
      };
    }
    return c;
  });
}

export function parseHashtags(raw: string): string[] {
  if (!raw.trim()) return [];
  const parts = raw
    .split(/[\s,،#]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(parts)).slice(0, 8);
}

export function validateNewPost(input: {
  title: string;
  content: string;
  type: PostType;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (input.type !== 'note' && input.title.trim().length < 3) {
    errors.title = 'عنوان مطلب باید حداقل ۳ کاراکتر باشد.';
  }
  if (input.content.trim().length < 8) {
    errors.content = 'متن مطلب باید حداقل ۸ کاراکتر باشد.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getPostTypeLabel(type: PostType): string {
  switch (type) {
    case 'article':
      return 'مقاله';
    case 'audio':
      return 'پست صوتی';
    case 'media':
      return 'رسانه';
    case 'note':
      return 'یادداشت کوتاه';
  }
}

export function computeTotalLikes(posts: BlogPost[]): number {
  return posts.reduce((acc, p) => acc + p.likes, 0);
}
