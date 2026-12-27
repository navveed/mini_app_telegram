import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessage, ParsedChatArchive } from '../types/chatArchive';
import {
  computeMessageDwellMs,
  computeTeleprompterPixelsPerSec,
  extractArchiveDays,
  findDayJumpIndex,
  getStudioMessages,
  nextPlaybackSpeed,
  type StudioFilterMode,
  type StudioScrollMode,
  type StudioSpeed,
} from '../utils/chatArchive';
import { playStudioCue } from '../utils/playerAudio';
import { triggerHaptic } from '../utils/telegram';

const INITIAL_RENDER_WINDOW = 55;
const RENDER_STEP = 50;

const STORAGE_KEY_STUDIO_SPEED = 'wisecast_studio_speed_v1';
const STORAGE_KEY_STUDIO_MODE = 'wisecast_studio_mode_v1';
const STORAGE_KEY_STUDIO_SOUND = 'wisecast_studio_sound_v1';

function loadStudioSpeed(): StudioSpeed {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_STUDIO_SPEED);
    const parsed = raw ? Number(raw) : NaN;
    if (parsed === 0.5 || parsed === 1 || parsed === 1.5 || parsed === 2 || parsed === 3) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return 1;
}

function loadScrollMode(): StudioScrollMode {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_STUDIO_MODE);
    if (raw === 'teleprompter' || raw === 'step') return raw;
  } catch {
    // Ignore storage errors
  }
  return 'teleprompter';
}

function loadSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_STUDIO_SOUND);
    if (raw === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

interface UseStudioPlayerOptions {
  archive: ParsedChatArchive | null;
  isPlayerViewVisible: boolean;
  onVisitDay: (day: string) => void;
}

export function useStudioPlayer({
  archive,
  isPlayerViewVisible,
  onVisitDay,
}: UseStudioPlayerOptions) {
  const [filterMode, setFilterModeState] = useState<StudioFilterMode>('all');
  const [senderId, setSenderIdState] = useState<string | null>(null);
  const [scrollMode, setScrollMode] = useState<StudioScrollMode>(loadScrollMode);
  const [speed, setSpeed] = useState<StudioSpeed>(loadStudioSpeed);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(loadSoundEnabled);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [renderLimit, setRenderLimit] = useState(INITIAL_RENDER_WINDOW);

  const shouldScrollRef = useRef(false);
  const instantScrollRef = useRef(false);
  const prevDayRef = useRef<string | null>(null);

  const studioMessages: ChatMessage[] = useMemo(() => {
    if (!archive) return [];
    return getStudioMessages(archive.messages, filterMode, senderId);
  }, [archive, filterMode, senderId]);

  const messageIndexById = useMemo(() => {
    const map = new Map<number, number>();
    studioMessages.forEach((m, idx) => map.set(m.id, idx));
    return map;
  }, [studioMessages]);

  const studioDays = useMemo(() => extractArchiveDays(studioMessages), [studioMessages]);

  const safeIndex =
    studioMessages.length > 0 ? Math.min(currentIndex, studioMessages.length - 1) : 0;
  const activeMessage = studioMessages[safeIndex] ?? null;

  const visibleLimit = Math.min(
    studioMessages.length,
    Math.max(renderLimit, safeIndex + 25)
  );

  const progressPct =
    studioMessages.length > 1
      ? Math.round((safeIndex / (studioMessages.length - 1)) * 100)
      : studioMessages.length === 1
      ? 100
      : 0;

  // Persist user preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_STUDIO_SPEED, String(speed));
    } catch {
      // Ignore
    }
  }, [speed]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_STUDIO_MODE, scrollMode);
    } catch {
      // Ignore
    }
  }, [scrollMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_STUDIO_SOUND, String(soundEnabled));
    } catch {
      // Ignore
    }
  }, [soundEnabled]);

  const cueIndex = useCallback(
    (nextIdx: number, options?: { instant?: boolean; silent?: boolean }) => {
      if (studioMessages.length === 0) return;
      const clamped = Math.max(0, Math.min(studioMessages.length - 1, nextIdx));
      shouldScrollRef.current = true;
      instantScrollRef.current = Boolean(options?.instant);
      setCurrentIndex(clamped);
      if (!options?.silent) {
        const nextMsg = studioMessages[clamped];
        if (nextMsg && prevDayRef.current && nextMsg.day !== prevDayRef.current) {
          playStudioCue('day', soundEnabled);
        } else {
          playStudioCue('step', soundEnabled);
        }
      }
    },
    [studioMessages, soundEnabled]
  );

  const setFilterMode = useCallback((mode: StudioFilterMode) => {
    triggerHaptic('selection');
    setIsPlaying(false);
    setFilterModeState(mode);
    setCurrentIndex(0);
    setRenderLimit(INITIAL_RENDER_WINDOW);
    shouldScrollRef.current = false;
  }, []);

  const setSenderId = useCallback((nextSenderId: string | null) => {
    triggerHaptic('selection');
    setIsPlaying(false);
    setSenderIdState(nextSenderId);
    setCurrentIndex(0);
    setRenderLimit(INITIAL_RENDER_WINDOW);
    shouldScrollRef.current = false;
  }, []);

  const togglePlay = useCallback(() => {
    if (studioMessages.length === 0) return;
    triggerHaptic('light');
    playStudioCue('toggle', soundEnabled);
    if (!isPlaying && safeIndex >= studioMessages.length - 1) {
      shouldScrollRef.current = true;
      instantScrollRef.current = true;
      setCurrentIndex(0);
      setIsPlaying(true);
      return;
    }
    if (!isPlaying) {
      shouldScrollRef.current = true;
      instantScrollRef.current = false;
    }
    setIsPlaying((prev) => !prev);
  }, [studioMessages.length, soundEnabled, isPlaying, safeIndex]);

  const step = useCallback(
    (delta: number) => {
      triggerHaptic('selection');
      cueIndex(safeIndex + delta);
    },
    [cueIndex, safeIndex]
  );

  const stepDay = useCallback(
    (direction: 'prev' | 'next') => {
      triggerHaptic('selection');
      const target = findDayJumpIndex(studioMessages, safeIndex, direction);
      cueIndex(target);
    },
    [cueIndex, studioMessages, safeIndex]
  );

  const jumpToDay = useCallback(
    (day: string) => {
      const idx = studioMessages.findIndex((m) => m.day === day);
      if (idx === -1) return;
      triggerHaptic('selection');
      cueIndex(idx);
    },
    [cueIndex, studioMessages]
  );

  const cycleSpeed = useCallback(() => {
    triggerHaptic('selection');
    setSpeed((prev) => nextPlaybackSpeed(prev));
  }, []);

  const toggleScrollMode = useCallback(() => {
    triggerHaptic('selection');
    setScrollMode((prev) => (prev === 'teleprompter' ? 'step' : 'teleprompter'));
  }, []);

  const toggleSound = useCallback(() => {
    triggerHaptic('selection');
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) playStudioCue('toggle', true);
      return next;
    });
  }, []);

  const loadMoreMessages = useCallback(() => {
    setRenderLimit((prev) => prev + RENDER_STEP);
  }, []);

  // Step-mode timer (also drives mini-player advancement when browsing other tabs)
  useEffect(() => {
    const useStepTimer =
      isPlaying &&
      studioMessages.length > 0 &&
      (scrollMode === 'step' || !isPlayerViewVisible);

    if (!useStepTimer) return;
    if (safeIndex >= studioMessages.length - 1) {
      setIsPlaying(false);
      return;
    }

    const currentMsg = studioMessages[safeIndex];
    const dwellMs = computeMessageDwellMs(currentMsg, speed);
    const timer = window.setTimeout(() => {
      shouldScrollRef.current = true;
      instantScrollRef.current = false;
      setCurrentIndex((prev) => {
        const next = prev + 1;
        const prevMsg = studioMessages[prev];
        const nextMsg = studioMessages[next];
        if (nextMsg && prevMsg && nextMsg.day !== prevMsg.day) {
          playStudioCue('day', soundEnabled);
        } else {
          playStudioCue('step', soundEnabled);
        }
        if (next >= studioMessages.length - 1) {
          setIsPlaying(false);
          return studioMessages.length - 1;
        }
        return next;
      });
    }, dwellMs);

    return () => window.clearTimeout(timer);
  }, [isPlaying, scrollMode, isPlayerViewVisible, safeIndex, speed, studioMessages, soundEnabled]);

  // Teleprompter continuous smooth scroll when viewing the Studio Player
  useEffect(() => {
    if (!isPlaying || scrollMode !== 'teleprompter' || !isPlayerViewVisible) return;
    if (studioMessages.length === 0) return;

    let rafId = 0;
    let lastTs = performance.now();
    let carryPx = 0;
    let lastSyncTs = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const pxPerSec = computeTeleprompterPixelsPerSec(speed);
      carryPx += pxPerSec * dtSec;
      const wholePx = Math.floor(carryPx);
      if (wholePx >= 1) {
        carryPx -= wholePx;
        window.scrollBy(0, wholePx);
      }

      const docEl = document.documentElement;
      const nearBottom =
        docEl.scrollHeight - window.scrollY - window.innerHeight < 420;
      if (nearBottom) {
        setRenderLimit((prev) =>
          prev < studioMessages.length ? Math.min(studioMessages.length, prev + RENDER_STEP) : prev
        );
      }

      if (now - lastSyncTs >= 180) {
        lastSyncTs = now;
        const focalY = window.innerHeight * 0.42;
        const nodes = document.querySelectorAll<HTMLElement>('[data-studio-msg-idx]');
        let bestIdx = -1;
        let bestDist = Number.POSITIVE_INFINITY;
        nodes.forEach((node) => {
          const rect = node.getBoundingClientRect();
          const mid = rect.top + rect.height / 2;
          const dist = Math.abs(mid - focalY);
          if (dist < bestDist) {
            bestDist = dist;
            const rawIdx = Number(node.dataset.studioMsgIdx);
            if (Number.isFinite(rawIdx)) bestIdx = rawIdx;
          }
        });

        if (bestIdx !== -1) {
          setCurrentIndex((prev) => {
            if (prev === bestIdx) return prev;
            const prevMsg = studioMessages[prev];
            const nextMsg = studioMessages[bestIdx];
            if (nextMsg && prevMsg && nextMsg.day !== prevMsg.day) {
              playStudioCue('day', soundEnabled);
            }
            return bestIdx;
          });
        }

        const reachedEnd =
          docEl.scrollHeight - window.scrollY - window.innerHeight <= 4 &&
          visibleLimit >= studioMessages.length;
        if (reachedEnd) {
          setCurrentIndex(studioMessages.length - 1);
          setIsPlaying(false);
          return;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, scrollMode, isPlayerViewVisible, speed, studioMessages, visibleLimit, soundEnabled]);

  // Keep visited day synced & scroll active message into view when triggered manually or in step mode
  useEffect(() => {
    if (!activeMessage) return;
    prevDayRef.current = activeMessage.day;
    if (activeMessage.day && activeMessage.day !== 'unknown') {
      onVisitDay(activeMessage.day);
    }
    if (!isPlayerViewVisible || !shouldScrollRef.current) return;
    shouldScrollRef.current = false;

    const el = document.getElementById(`studio-msg-${activeMessage.id}`);
    if (el) {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: instantScrollRef.current || reducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [activeMessage, visibleLimit, isPlayerViewVisible, onVisitDay]);

  return {
    filterMode,
    senderId,
    scrollMode,
    speed,
    soundEnabled,
    currentIndex: safeIndex,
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
  };
}
