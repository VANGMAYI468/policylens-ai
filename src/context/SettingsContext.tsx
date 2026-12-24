import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export interface WorkspaceSettings {
  topK: number;
  autoExpandCitations: boolean;
  showSimilarityScores: boolean;
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  topK: 8,
  autoExpandCitations: false,
  showSimilarityScores: true,
};

const LEGACY_SETTINGS_KEY = 'policylens.settings.v1';
const SETTINGS_STORAGE_KEY = 'policylens.settings.v2';

interface SettingsContextValue {
  settings: WorkspaceSettings;
  updateSettings: (patch: Partial<WorkspaceSettings>) => void;
  resetSettings: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function loadStoredSettings(): WorkspaceSettings {
  if (typeof window === 'undefined') return DEFAULT_WORKSPACE_SETTINGS;
  try {
    const rawV2 = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<WorkspaceSettings>;
      const topK =
        typeof parsed.topK === 'number' && parsed.topK >= 1 && parsed.topK <= 10
          ? Math.round(parsed.topK)
          : DEFAULT_WORKSPACE_SETTINGS.topK;
      return {
        topK,
        autoExpandCitations:
          typeof parsed.autoExpandCitations === 'boolean'
            ? parsed.autoExpandCitations
            : DEFAULT_WORKSPACE_SETTINGS.autoExpandCitations,
        showSimilarityScores:
          typeof parsed.showSimilarityScores === 'boolean'
            ? parsed.showSimilarityScores
            : DEFAULT_WORKSPACE_SETTINGS.showSimilarityScores,
      };
    }

    // One-time migration from Stage 3/4 v1 defaults (upgrading default Top-5 to provisional Stage 5 Top-8)
    const rawV1 = window.localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as Partial<WorkspaceSettings>;
      const migratedTopK =
        typeof parsedV1.topK === 'number' && parsedV1.topK >= 1 && parsedV1.topK <= 10
          ? parsedV1.topK === 5
            ? DEFAULT_WORKSPACE_SETTINGS.topK
            : Math.round(parsedV1.topK)
          : DEFAULT_WORKSPACE_SETTINGS.topK;
      return {
        topK: migratedTopK,
        autoExpandCitations:
          typeof parsedV1.autoExpandCitations === 'boolean'
            ? parsedV1.autoExpandCitations
            : DEFAULT_WORKSPACE_SETTINGS.autoExpandCitations,
        showSimilarityScores:
          typeof parsedV1.showSimilarityScores === 'boolean'
            ? parsedV1.showSimilarityScores
            : DEFAULT_WORKSPACE_SETTINGS.showSimilarityScores,
      };
    }

    return DEFAULT_WORKSPACE_SETTINGS;
  } catch {
    return DEFAULT_WORKSPACE_SETTINGS;
  }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<WorkspaceSettings>(loadStoredSettings);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage write errors
    }
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<WorkspaceSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_WORKSPACE_SETTINGS);
  }, []);

  const value = useMemo(
    () => ({ settings, updateSettings, resetSettings }),
    [settings, updateSettings, resetSettings],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used inside SettingsProvider');
  }
  return ctx;
}
