import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type LandingLang = "pt" | "en";

const LANG_STORAGE_KEY = "emc-landing-lang";

export const LandingLangContext = createContext<{
  lang: LandingLang;
  setLang: (lang: LandingLang) => void;
}>({ lang: "pt", setLang: () => {} });

export function useLandingLang() {
  return useContext(LandingLangContext);
}

export function LandingLangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<LandingLang>(() => {
    try {
      return window.localStorage.getItem(LANG_STORAGE_KEY) === "en" ? "en" : "pt";
    } catch {
      return "pt";
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {}
    document.documentElement.lang = lang === "en" ? "en" : "pt-BR";
  }, [lang]);

  return (
    <LandingLangContext.Provider value={{ lang, setLang }}>
      {children}
    </LandingLangContext.Provider>
  );
}
