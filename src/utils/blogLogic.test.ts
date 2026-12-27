import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toPersianDigits,
  formatCompactPersian,
  formatDuration,
  filterPosts,
  sortPostsPinnedFirst,
  togglePostLike,
  togglePostBookmark,
  togglePostReaction,
  addCommentOrReply,
  toggleCommentLike,
  parseHashtags,
  validateNewPost,
  isSafeHttpUrl,
} from './blogLogic';
import type { BlogComment, BlogPost } from '../types/blog';

const samplePosts: BlogPost[] = [
  {
    id: 'p1',
    type: 'article',
    title: 'آینده وبلاگ‌نویسی وب ۳',
    excerpt: 'مقاله درباره وب ۳ و پیکسل‌آرت',
    content: ['پاراگراف اول درباره طراحی ۸ بیتی'],
    authorHandle: '@pixel_scribe',
    authorName: 'وقایع‌نگاری پانک',
    createdAtLabel: '۲ ساعت پیش',
    createdAtIso: '2026-12-20T10:00:00Z',
    views: 14800,
    likes: 1200,
    likedByMe: false,
    bookmarked: true,
    pinned: true,
    tags: ['وب۳', 'رترو'],
    categories: ['مقالات', 'وب۳ و کریپتو'],
    commentCountBase: 380,
  },
  {
    id: 'p2',
    type: 'audio',
    title: 'پادکست شماره ۲۴',
    excerpt: 'درباره صحبت کردن در فضای آنلاین',
    content: ['توضیحات پادکست'],
    authorHandle: '@pixel_scribe',
    authorName: 'وقایع‌نگاری پانک',
    createdAtLabel: 'دیروز',
    createdAtIso: '2026-12-23T10:00:00Z',
    views: 3200,
    likes: 820,
    likedByMe: false,
    bookmarked: false,
    tags: ['صوتی', 'پادکست'],
    categories: ['پادکست‌ها'],
    commentCountBase: 140,
  },
  {
    id: 'p3',
    type: 'note',
    title: '',
    excerpt: 'یادداشت کوتاه پیکسلی',
    content: ['طراحی رابط کاربری رترو آرامش‌بخش است.'],
    authorHandle: '@pixel_scribe',
    authorName: 'وقایع‌نگاری پانک',
    createdAtLabel: '۲۰ آبان',
    createdAtIso: '2026-12-24T10:00:00Z',
    views: 900,
    likes: 420,
    likedByMe: false,
    bookmarked: false,
    tags: ['رترو'],
    categories: ['یادداشت‌ها'],
    reactions: [
      { emoji: '👍', count: 420, reacted: false },
      { emoji: '🔥', count: 180, reacted: false },
    ],
    commentCountBase: 12,
  },
];

test('toPersianDigits converts ASCII digits to Persian digits', () => {
  assert.equal(toPersianDigits('2026 / 14:20'), '۲۰۲۶ / ۱۴:۲۰');
});

test('formatCompactPersian formats thousands nicely', () => {
  assert.equal(formatCompactPersian(420), '۴۲۰');
  assert.equal(formatCompactPersian(1200), '۱.۲ هزار');
  assert.equal(formatCompactPersian(12000), '۱۲ هزار');
});

test('formatDuration outputs mm:ss in Persian digits', () => {
  assert.equal(formatDuration(252), '۰۴:۱۲');
  assert.equal(formatDuration(860), '۱۴:۲۰');
  assert.equal(formatDuration(-5), '۰۰:۰۰');
});

test('filterPosts filters by tab, tag, bookmark, and search query', () => {
  assert.equal(filterPosts(samplePosts, { tab: 'audio' }).length, 1);
  assert.equal(filterPosts(samplePosts, { tag: '#رترو' }).length, 2);
  assert.equal(filterPosts(samplePosts, { bookmarkedOnly: true }).length, 1);
  assert.equal(filterPosts(samplePosts, { query: 'پادکست' }).length, 1);
  assert.equal(filterPosts(samplePosts, { category: 'وب۳ و کریپتو' }).length, 1);
});

test('sortPostsPinnedFirst keeps pinned post at the top regardless of date', () => {
  const sorted = sortPostsPinnedFirst(samplePosts);
  assert.equal(sorted[0].id, 'p1');
  assert.equal(sorted[1].id, 'p3');
});

test('togglePostLike, togglePostBookmark, and togglePostReaction update immutably', () => {
  const liked = togglePostLike(samplePosts, 'p2');
  assert.equal(liked[1].likes, 821);
  assert.equal(liked[1].likedByMe, true);
  assert.equal(samplePosts[1].likes, 820);

  const bookmarked = togglePostBookmark(samplePosts, 'p2');
  assert.equal(bookmarked[1].bookmarked, true);

  const reacted = togglePostReaction(samplePosts, 'p3', '🔥');
  assert.equal(reacted[2].reactions?.[1].count, 181);
  assert.equal(reacted[2].reactions?.[1].reacted, true);
});

test('addCommentOrReply adds top-level comments and nested replies', () => {
  const base: BlogComment[] = [
    {
      id: 'c1',
      postId: 'p1',
      authorHandle: '@crypto_kid_88',
      authorName: 'کریپتو کید',
      avatarVariant: 'kid',
      text: 'خیلی باحال بود!',
      createdAtLabel: '۱ ساعت پیش',
      likes: 18,
      likedByMe: false,
      replies: [],
    },
  ];

  const withRoot = addCommentOrReply(base, {
    postId: 'p1',
    text: 'ممنون از شما',
    authorHandle: '@me',
    authorName: 'من',
    id: 'c2',
  });
  assert.equal(withRoot.length, 2);
  assert.equal(withRoot[0].id, 'c2');

  const withReply = addCommentOrReply(withRoot, {
    postId: 'p1',
    parentCommentId: 'c1',
    replyToHandle: '@crypto_kid_88',
    text: 'دقیقاً!',
    authorHandle: '@retro_dev',
    authorName: 'رترو دو',
    id: 'c3',
  });
  assert.equal(withReply.find((c) => c.id === 'c1')?.replies?.length, 1);

  const likedReply = toggleCommentLike(withReply, 'c3');
  assert.equal(likedReply.find((c) => c.id === 'c1')?.replies?.[0].likes, 1);
});

test('parseHashtags deduplicates and strips # prefix', () => {
  assert.deepEqual(parseHashtags('#وب۳ #پیکسل_آرت، وب۳  رترو'), ['وب۳', 'پیکسل_آرت', 'رترو']);
});

test('validateNewPost enforces title for articles and content length for all', () => {
  assert.equal(validateNewPost({ title: '', content: 'سلام دنیا این یک متن تستی است', type: 'article' }).valid, false);
  assert.equal(validateNewPost({ title: '', content: 'یادداشت کوتاه تستی من', type: 'note' }).valid, true);
  assert.equal(validateNewPost({ title: 'کوتاه', content: 'کم', type: 'article' }).valid, false);
});

test('isSafeHttpUrl rejects dangerous URL schemes', () => {
  assert.equal(isSafeHttpUrl('https://telegram.org'), true);
  assert.equal(isSafeHttpUrl('http://example.com/a'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>'), false);
});
