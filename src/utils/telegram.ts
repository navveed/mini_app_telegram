export interface TelegramWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

export interface TelegramThemeParams {
  bg_color?: string;
  secondary_bg_color?: string;
  section_bg_color?: string;
  header_bg_color?: string;
  text_color?: string;
  hint_color?: string;
  subtitle_text_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  destructive_text_color?: string;
}

export interface TelegramWebAppInstance {
  ready: () => void;
  expand: () => void;
  colorScheme?: 'light' | 'dark';
  themeParams?: TelegramThemeParams;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
  };
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
    selectionChanged: () => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  };
  isVersionAtLeast?: (version: string) => boolean;
  onEvent?: (eventType: string, callback: () => void) => void;
  offEvent?: (eventType: string, callback: () => void) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  BackButton?: {
    isVisible?: boolean;
    show: () => void;
    hide: () => void;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

function safeColor(value: unknown): string | undefined {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim()) ? value.trim() : undefined;
}

const MANAGED_TG_VARS = [
  '--tg-bg-color',
  '--tg-secondary-bg-color',
  '--tg-text-color',
  '--tg-hint-color',
  '--tg-button-color',
  '--app-bg',
  '--app-bg-deep',
  '--app-surface',
  '--app-surface-muted',
  '--app-surface-elevated',
  '--app-text',
  '--app-text-muted',
  '--app-text-subtle',
  '--app-accent',
  '--app-accent-strong',
  '--app-accent-soft',
  '--app-accent-border',
  '--app-coral',
  '--app-border',
  '--app-border-soft',
  '--app-shadow',
] as const;

export function buildTelegramThemeVars(
  params?: TelegramThemeParams | null
): Record<string, string> {
  if (!params) return {};
  const vars: Record<string, string> = {};

  const bg = safeColor(params.bg_color);
  const secondaryBg = safeColor(params.secondary_bg_color);
  const sectionBg = safeColor(params.section_bg_color);
  const text = safeColor(params.text_color);
  const hint = safeColor(params.hint_color);
  const subtitle = safeColor(params.subtitle_text_color);
  const link = safeColor(params.link_color);
  const button = safeColor(params.button_color);
  const destructive = safeColor(params.destructive_text_color);

  if (bg) {
    vars['--tg-bg-color'] = bg;
    vars['--app-bg'] = secondaryBg ?? bg;
    vars['--app-bg-deep'] = `color-mix(in srgb, ${secondaryBg ?? bg} 88%, #000000)`;
    vars['--app-surface'] = sectionBg ?? bg;
    vars['--app-surface-elevated'] = sectionBg ?? bg;
  } else if (secondaryBg) {
    vars['--tg-secondary-bg-color'] = secondaryBg;
    vars['--app-bg'] = secondaryBg;
  }

  if (secondaryBg) {
    vars['--tg-secondary-bg-color'] = secondaryBg;
    vars['--app-surface-muted'] = secondaryBg;
  }

  if (text) {
    vars['--tg-text-color'] = text;
    vars['--app-text'] = text;
  }

  if (subtitle || hint) {
    vars['--app-text-muted'] = subtitle ?? hint!;
  }

  if (hint) {
    vars['--tg-hint-color'] = hint;
    vars['--app-text-subtle'] = hint;
    vars['--app-border'] = `color-mix(in srgb, ${hint} 42%, transparent)`;
    vars['--app-border-soft'] = `color-mix(in srgb, ${hint} 24%, transparent)`;
    vars['--app-shadow'] = `color-mix(in srgb, ${hint} 26%, transparent)`;
  }

  const accent = button ?? link;
  if (accent) {
    vars['--tg-button-color'] = accent;
    vars['--app-accent'] = accent;
    vars['--app-accent-strong'] = accent;
    vars['--app-accent-border'] = accent;
    vars['--app-accent-soft'] = `color-mix(in srgb, ${accent} 14%, transparent)`;
  }

  if (destructive) {
    vars['--app-coral'] = destructive;
  }

  return vars;
}

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function initTelegramMiniApp(): TelegramWebAppInstance | null {
  const tg = getTelegramWebApp();
  if (!tg) return null;
  try {
    tg.ready();
    tg.expand();
  } catch {
    // Running outside Telegram client container
  }
  return tg;
}

export function syncTelegramColors(
  theme: 'light' | 'dark',
  syncThemeParams = true
): void {
  const root = document.documentElement;
  for (const key of MANAGED_TG_VARS) {
    root.style.removeProperty(key);
  }

  const tg = getTelegramWebApp();
  const hasParams = Boolean(tg?.themeParams && Object.keys(tg.themeParams).length > 0);
  const appliedVars = syncThemeParams && hasParams ? buildTelegramThemeVars(tg?.themeParams) : {};
  const appliedKeys = Object.keys(appliedVars);

  for (const key of appliedKeys) {
    root.style.setProperty(key, appliedVars[key]);
  }

  root.dataset.tgThemeSynced = appliedKeys.length > 0 ? 'true' : 'false';

  if (!tg) return;
  try {
    if (tg.isVersionAtLeast && !tg.isVersionAtLeast('6.1')) return;
    const defaultBg = theme === 'dark' ? '#171310' : '#f6ebd5';
    const bg =
      (syncThemeParams ? safeColor(tg.themeParams?.secondary_bg_color) : undefined) ||
      (syncThemeParams ? safeColor(tg.themeParams?.bg_color) : undefined) ||
      defaultBg;
    const headerBg =
      (syncThemeParams ? safeColor(tg.themeParams?.header_bg_color) : undefined) ||
      (syncThemeParams ? safeColor(tg.themeParams?.bg_color) : undefined) ||
      defaultBg;
    tg.setHeaderColor?.(headerBg);
    tg.setBackgroundColor?.(bg);
  } catch {
    // Ignore unsupported clients
  }
}

export function syncTelegramBackButton(
  visible: boolean,
  onBack: () => void
): () => void {
  const tg = getTelegramWebApp();
  if (!tg?.BackButton) return () => {};
  try {
    if (tg.isVersionAtLeast && !tg.isVersionAtLeast('6.1')) {
      return () => {};
    }
    if (visible) {
      tg.BackButton.onClick(onBack);
      tg.BackButton.show();
    } else {
      tg.BackButton.hide();
    }
    return () => {
      try {
        tg.BackButton?.offClick(onBack);
        if (!visible) return;
      } catch {
        // Ignore cleanup failures
      }
    };
  } catch {
    return () => {};
  }
}

export function triggerHaptic(kind: 'light' | 'selection' | 'success' = 'light'): void {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback || (tg.isVersionAtLeast && !tg.isVersionAtLeast('6.1'))) return;
  try {
    if (kind === 'selection') {
      tg.HapticFeedback.selectionChanged();
    } else if (kind === 'success') {
      tg.HapticFeedback.notificationOccurred('success');
    } else {
      tg.HapticFeedback.impactOccurred('light');
    }
  } catch {
    // No-op outside Telegram
  }
}

export async function shareTextSafely(title: string, text: string): Promise<boolean> {
  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
  const combined = `${title}\n${text}\n${shareUrl}`.trim();

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title, text, url: shareUrl });
      return true;
    } catch {
      // Fall back to clipboard
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(combined);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
