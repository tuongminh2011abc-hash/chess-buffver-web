export interface AppSettings {
  soundEnabled: boolean;
  premoveEnabled: boolean;
  simplifiedMode: boolean;
  showEvalBar: boolean;
  showBestMoveArrow: boolean;
}

const STORAGE_KEY = 'chessbuff_app_settings_v1';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  soundEnabled: true,
  premoveEnabled: true,
  simplifiedMode: false,
  showEvalBar: true,
  showBestMoveArrow: true,
};

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_APP_SETTINGS.soundEnabled,
      premoveEnabled: typeof parsed.premoveEnabled === 'boolean' ? parsed.premoveEnabled : DEFAULT_APP_SETTINGS.premoveEnabled,
      simplifiedMode: typeof parsed.simplifiedMode === 'boolean' ? parsed.simplifiedMode : DEFAULT_APP_SETTINGS.simplifiedMode,
      showEvalBar: typeof parsed.showEvalBar === 'boolean' ? parsed.showEvalBar : DEFAULT_APP_SETTINGS.showEvalBar,
      showBestMoveArrow: typeof parsed.showBestMoveArrow === 'boolean' ? parsed.showBestMoveArrow : DEFAULT_APP_SETTINGS.showBestMoveArrow,
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota / private mode errors
  }
}
