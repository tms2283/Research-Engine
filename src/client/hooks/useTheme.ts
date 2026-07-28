import { useCallback, useEffect, useState } from "react";
import {
  applyThemePreference,
  getThemePreference,
  resolveTheme,
  setThemePreference,
  subscribeTheme,
  type ResolvedTheme,
  type ThemePreference
} from "../utils/theme";

export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => getThemePreference());
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolveTheme(getThemePreference()));

  useEffect(() => {
    return subscribeTheme(() => {
      const next = getThemePreference();
      setPreferenceState(next);
      setResolved(resolveTheme(next));
    });
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (getThemePreference() !== "system") return;
      applyThemePreference("system");
      setResolved(resolveTheme("system"));
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setThemePreference(next);
  }, []);

  return { preference, resolved, setPreference };
}
