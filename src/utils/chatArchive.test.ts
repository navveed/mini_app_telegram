import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  computeChatStats,
  computeMemberContributions,
  computeMessageDwellMs,
  computeTeleprompterPixelsPerSec,
  ensureSeededPost,
  evaluateHorizontalDaySwipe,
  evaluateVerticalDismissSwipe,
  extractArchiveDays,
  filterChatMessages,
  findDayJumpIndex,
  formatChatDayPersian,
  formatChatDayShortPersian,
  formatServiceMessagePersian,
  getInitials,
  getStudioMessages,
  groupMessagesByDay,
  isSafeImageDataUri,
  nextPlaybackSpeed,
  parseChatArchiveJson,
  sanitizeHexColor,
  splitHighlightSegments,
  toggleBookmarkId,
  wrapMatchCursor,
} from './chatArchive';
import { buildTelegramThemeVars } from './telegram';
import { resolveArchiveAssetUrl, WISECAST_ARCHIVE_URL } from '../data/seedData';
import type { BlogPost } from '../types/blog';

const fixture = {
  app: 'telegram-chat-studio',
  v: 1,
  state: {
    title: 'WiseCast - Test',
    subtitle: '2 عضو',
    users: [
      { id: 'u1', name: 'Nima Nima', color: '#c0394a' },
      { id: 'u2', name: 'S. T 🔴⚪️🟢', color: 'javascript:alert(1)' },
    ],
    messages: [
      {
        id: 100,
        type: 'msg',
        from: 'u1',
        text: 'سلام @test',
        ents: [
          { type: 'plain', text: 'سلام ' },
          { type: 'mention', text: '@test' },
        ],
        day: '2025-05-21',
        time: '10:00',
        pinned: true,
        reactions: [{ emoji: '👍', count: 2 }],
      },
      {
        id: 101,
        type: 'service',
        text: 'S. T 🔴⚪️🟢 invite members',
        day: '2025-05-21',
        time: '10:05',
      },
      {
        id: 102,
        type: 'msg',
        from: 'u2',
        text: 'پاسخ به پیام حذف‌شده',
        day: '2025-05-22',
        time: '11:00',
        replyTo: 99999,
        photo: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==',
        fwd: 'Safa A',
      },
      {
        id: 103,
        type: 'msg',
        from: 'u1',
        text: 'تست URI خطرناک',
        day: '2025-05-22',
        time: '11:05',
        photo: 'data:text/html;base64,PHNjcmlwdD4=',
      },
    ],
  },
};

test('isSafeImageDataUri accepts only base64 image data URIs', () => {
  assert.equal(isSafeImageDataUri('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(isSafeImageDataUri('data:image/webp;base64,UklGRupx'), true);
  assert.equal(isSafeImageDataUri('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeImageDataUri('https://evil.example/a.jpg'), false);
});

test('sanitizeHexColor rejects unsafe color values', () => {
  assert.equal(sanitizeHexColor('#c0394a'), '#c0394a');
  assert.equal(sanitizeHexColor('javascript:alert(1)', '#1f6fc5'), '#1f6fc5');
});

test('getInitials strips emojis and handles 1-2 word names', () => {
  assert.equal(getInitials('Nima Nima'), 'NN');
  assert.equal(getInitials('Barfa'), 'BA');
  assert.equal(getInitials('S. T 🔴⚪️🟢'), 'ST');
});

test('parseChatArchiveJson normalizes users, messages, and strips unsafe URIs', () => {
  const parsed = parseChatArchiveJson(fixture);
  assert.ok(parsed);
  assert.equal(parsed.title, 'WiseCast - Test');
  assert.equal(parsed.users.length, 2);
  assert.equal(parsed.usersById.u2.color, '#1f6fc5');
  assert.equal(parsed.messages.length, 4);
  assert.ok(parsed.messagesById[102].photo);
  assert.equal(parsed.messagesById[103].photo, undefined);
  assert.equal(parsed.messagesById[102].replyTo, 99999);
  assert.equal(parsed.messagesById[99999], undefined);
});

test('filterChatMessages filters by sender, quick filter, and query', () => {
  const parsed = parseChatArchiveJson(fixture)!;
  assert.equal(filterChatMessages(parsed.messages, parsed.usersById, { senderId: 'u1' }).length, 2);
  assert.equal(
    filterChatMessages(parsed.messages, parsed.usersById, { quickFilter: 'pinned' }).length,
    1
  );
  assert.equal(
    filterChatMessages(parsed.messages, parsed.usersById, { quickFilter: 'media' }).length,
    1
  );
  assert.equal(
    filterChatMessages(parsed.messages, parsed.usersById, { quickFilter: 'reactions' }).length,
    1
  );
  assert.equal(filterChatMessages(parsed.messages, parsed.usersById, { query: 'Safa' }).length, 1);
});

test('groupMessagesByDay groups consecutive messages and formats Persian dates', () => {
  const parsed = parseChatArchiveJson(fixture)!;
  const groups = groupMessagesByDay(parsed.messages);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].day, '2025-05-21');
  assert.equal(groups[0].messages.length, 2);
  assert.equal(groups[1].messages.length, 2);
  assert.ok(formatChatDayPersian('2025-05-21').length > 4);
});

test('formatServiceMessagePersian translates known service events cleanly', () => {
  assert.equal(formatServiceMessagePersian('S. T pin message'), 'S. T پیامی را سنجاق کرد');
  assert.equal(
    formatServiceMessagePersian('S. T invite members'),
    'S. T اعضای جدید را دعوت کرد'
  );
  assert.equal(
    formatServiceMessagePersian('S. T migrate to supergroup'),
    'S. T گروه را به سوپرگروه ارتقا داد'
  );
});

test('ensureSeededPost inserts missing post and preserves user engagement on existing post', () => {
  const seeded: BlogPost = {
    id: 'wisecast-archive',
    type: 'media',
    title: 'WiseCast',
    excerpt: 'excerpt',
    content: ['content'],
    authorHandle: '@wisecast',
    authorName: 'WiseCast',
    createdAtLabel: 'همین الان',
    createdAtIso: '2026-12-24T16:30:00Z',
    views: 1,
    likes: 0,
    likedByMe: false,
    bookmarked: false,
    pinned: true,
    tags: ['چت'],
    categories: ['رسانه'],
    commentCountBase: 0,
  };

  const inserted = ensureSeededPost([], seeded);
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].id, 'wisecast-archive');

  const updated = ensureSeededPost(
    [{ ...seeded, likes: 12, likedByMe: true, bookmarked: true, views: 55 }],
    { ...seeded, title: 'WiseCast - Updated' }
  );
  assert.equal(updated.length, 1);
  assert.equal(updated[0].title, 'WiseCast - Updated');
  assert.equal(updated[0].likes, 12);
  assert.equal(updated[0].likedByMe, true);
  assert.equal(updated[0].bookmarked, true);
  assert.equal(updated[0].views, 55);
});

test('parses the real attached WiseCast JSON asset accurately', () => {
  const raw = JSON.parse(
    fs.readFileSync('public/assets/aistudio/WiseCast_-_______________________.tcs_52e9df72.json', 'utf8')
  );
  const parsed = parseChatArchiveJson(raw);
  assert.ok(parsed);
  const stats = computeChatStats(parsed);
  assert.equal(stats.totalMessages, 589);
  assert.equal(stats.userMessages, 585);
  assert.equal(stats.serviceMessages, 4);
  assert.equal(stats.memberCount, 5);
  assert.equal(stats.dayCount, 25);
  assert.equal(stats.photoCount, 5);
  assert.equal(stats.stickerCount, 1);
  assert.equal(stats.pinnedCount, 4);

  const contrib = computeMemberContributions(parsed, stats);
  assert.equal(contrib.length, 5);
  assert.equal(contrib[0].user.name, 'Barfa');
  assert.equal(contrib[0].count, 207);
  assert.equal(contrib[contrib.length - 1].user.name, 'Naveed');
  assert.equal(contrib[contrib.length - 1].count, 17);
  const sum = contrib.reduce((acc, item) => acc + item.count, 0);
  assert.equal(sum, stats.userMessages);
});

test('parseChatArchiveJson omits messages marked with hidden: true', () => {
  const withHidden = {
    ...fixture,
    state: {
      ...fixture.state,
      messages: [
        ...fixture.state.messages,
        {
          id: 999,
          type: 'msg',
          from: 'u1',
          text: 'پیام مخفی‌شده',
          day: '2025-05-22',
          time: '12:00',
          hidden: true,
        },
      ],
    },
  };
  const parsed = parseChatArchiveJson(withHidden);
  assert.ok(parsed);
  assert.equal(parsed.messages.length, 4);
  assert.equal(parsed.messagesById[999], undefined);
});

test('parses the newly attached WiseCast hidden-filtered JSON asset accurately', () => {
  const raw = JSON.parse(
    fs.readFileSync(
      'public/assets/aistudio/WiseCast_-_________________________________.tcs_38f84837.json',
      'utf8'
    )
  );
  const parsed = parseChatArchiveJson(raw);
  assert.ok(parsed);
  assert.equal(parsed.subtitle, '4 عضو');
  const stats = computeChatStats(parsed);
  assert.equal(stats.totalMessages, 1068);
  assert.equal(stats.userMessages, 1064);
  assert.equal(stats.serviceMessages, 4);
  assert.equal(stats.memberCount, 4);
  assert.equal(stats.dayCount, 28);
  assert.equal(stats.photoCount, 80);
  assert.equal(stats.stickerCount, 1);
  assert.equal(stats.pinnedCount, 4);
  assert.equal(stats.reactionMessageCount, 131);
  assert.equal(stats.forwardedCount, 53);
  assert.equal(stats.editedCount, 149);

  const contrib = computeMemberContributions(parsed, stats);
  assert.equal(contrib.length, 4);
  const countsByName = Object.fromEntries(contrib.map((c) => [c.user.name, c.count]));
  assert.equal(countsByName['Barfa'], 429);
  assert.equal(countsByName['Gil'], 254);
  assert.equal(countsByName['Nima Nima'], 252);
  assert.equal(countsByName['S. T 🔴⚪️🟢'], 129);
  assert.equal(countsByName['Naveed'], undefined);
  assert.equal(
    contrib.reduce((acc, item) => acc + item.count, 0),
    stats.userMessages
  );
});

test('buildTelegramThemeVars maps valid hex themeParams and ignores unsafe values', () => {
  assert.deepEqual(buildTelegramThemeVars(undefined), {});
  assert.deepEqual(buildTelegramThemeVars(null), {});
  assert.deepEqual(buildTelegramThemeVars({}), {});

  const vars = buildTelegramThemeVars({
    bg_color: '#17212b',
    secondary_bg_color: '#0e1621',
    section_bg_color: '#1f2b38',
    text_color: '#f5f5f5',
    hint_color: '#708499',
    button_color: '#2b5278',
    destructive_text_color: 'javascript:alert(1)',
  });

  assert.equal(vars['--app-bg'], '#0e1621');
  assert.equal(vars['--app-surface'], '#1f2b38');
  assert.equal(vars['--app-text'], '#f5f5f5');
  assert.equal(vars['--app-text-subtle'], '#708499');
  assert.equal(vars['--app-accent'], '#2b5278');
  assert.equal(vars['--app-coral'], undefined);
});

test('extractArchiveDays summarizes active days with short Persian labels', () => {
  const parsed = parseChatArchiveJson(fixture)!;
  const days = extractArchiveDays(parsed.messages);
  assert.equal(days.length, 2);
  assert.equal(days[0].day, '2025-05-21');
  assert.equal(days[0].count, 2);
  assert.equal(days[0].firstMessageId, 100);
  assert.equal(days[0].shortLabel, formatChatDayShortPersian('2025-05-21'));
  assert.equal(days[1].day, '2025-05-22');
  assert.equal(days[1].count, 2);
  assert.equal(days[1].firstMessageId, 102);
});

test('toggleBookmarkId and bookmarked quick filter work cleanly', () => {
  let bookmarks: number[] = [];
  bookmarks = toggleBookmarkId(bookmarks, 100);
  assert.deepEqual(bookmarks, [100]);
  bookmarks = toggleBookmarkId(bookmarks, 102);
  assert.deepEqual(bookmarks, [100, 102]);
  bookmarks = toggleBookmarkId(bookmarks, 100);
  assert.deepEqual(bookmarks, [102]);

  const parsed = parseChatArchiveJson(fixture)!;
  const filtered = filterChatMessages(parsed.messages, parsed.usersById, {
    quickFilter: 'bookmarked',
    bookmarkedIds: bookmarks,
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 102);
});

test('splitHighlightSegments splits matches case-insensitively without mutating text', () => {
  assert.deepEqual(splitHighlightSegments('سلام دنیا', ''), [{ text: 'سلام دنیا', match: false }]);
  assert.deepEqual(splitHighlightSegments('Hello @Nima and nima!', 'nima'), [
    { text: 'Hello @', match: false },
    { text: 'Nima', match: true },
    { text: ' and ', match: false },
    { text: 'nima', match: true },
    { text: '!', match: false },
  ]);
  assert.deepEqual(splitHighlightSegments('بدون تطابق', 'xyz'), [
    { text: 'بدون تطابق', match: false },
  ]);
});

test('studio player helpers handle speed cycling, dwell timing, filtering, and day jumps', () => {
  assert.equal(nextPlaybackSpeed(0.5), 1);
  assert.equal(nextPlaybackSpeed(1), 1.5);
  assert.equal(nextPlaybackSpeed(3), 0.5);

  const parsed = parseChatArchiveJson(fixture)!;
  assert.equal(getStudioMessages(parsed.messages, 'all').length, 4);
  assert.equal(getStudioMessages(parsed.messages, 'media').length, 1);
  assert.equal(getStudioMessages(parsed.messages, 'pinned').length, 1);

  const shortDwell = computeMessageDwellMs(parsed.messages[0], 1);
  const photoDwell = computeMessageDwellMs(parsed.messages[2], 1);
  assert.ok(photoDwell > shortDwell);
  assert.ok(computeMessageDwellMs(parsed.messages[2], 2) < photoDwell);

  // Fixture has day1=[0,1] (2025-05-21) and day2=[2,3] (2025-05-22)
  assert.equal(findDayJumpIndex(parsed.messages, 0, 'next'), 2);
  assert.equal(findDayJumpIndex(parsed.messages, 2, 'next'), 3);
  assert.equal(findDayJumpIndex(parsed.messages, 3, 'prev'), 2);
  assert.equal(findDayJumpIndex(parsed.messages, 2, 'prev'), 0);
  assert.equal(findDayJumpIndex(parsed.messages, 0, 'prev'), 0);

  // Member filter inside Studio Player
  assert.equal(getStudioMessages(parsed.messages, 'all', 'u1').length, 2);
  assert.equal(getStudioMessages(parsed.messages, 'media', 'u2').length, 1);
  assert.equal(getStudioMessages(parsed.messages, 'media', 'u1').length, 0);

  // Teleprompter speed scaling
  assert.ok(computeTeleprompterPixelsPerSec(2) > computeTeleprompterPixelsPerSec(1));

  // Search match wrapping
  assert.equal(wrapMatchCursor(0, -1, 5), 4);
  assert.equal(wrapMatchCursor(4, 1, 5), 0);
  assert.equal(wrapMatchCursor(0, 1, 0), 0);

  // Touch swipe evaluators
  assert.equal(evaluateVerticalDismissSwipe(10, 90), true);
  assert.equal(evaluateVerticalDismissSwipe(80, 90), false);
  assert.equal(evaluateVerticalDismissSwipe(0, 30), false);
  assert.equal(evaluateHorizontalDaySwipe(90, 15), 'next');
  assert.equal(evaluateHorizontalDaySwipe(-90, 15), 'prev');
  assert.equal(evaluateHorizontalDaySwipe(90, 80), null);
  assert.equal(evaluateHorizontalDaySwipe(30, 0), null);
});

test('resolveArchiveAssetUrl supports relative and subpath bases for GitHub Pages', () => {
  assert.equal(
    WISECAST_ARCHIVE_URL,
    './assets/aistudio/WiseCast_-_________________________________.tcs_38f84837.json'
  );
  assert.equal(
    resolveArchiveAssetUrl('./'),
    './assets/aistudio/WiseCast_-_________________________________.tcs_38f84837.json'
  );
  assert.equal(
    resolveArchiveAssetUrl('/wisecast-miniapp'),
    '/wisecast-miniapp/assets/aistudio/WiseCast_-_________________________________.tcs_38f84837.json'
  );
  assert.equal(
    resolveArchiveAssetUrl('/wisecast-miniapp/'),
    '/wisecast-miniapp/assets/aistudio/WiseCast_-_________________________________.tcs_38f84837.json'
  );
});
