import { createContext, useContext } from "react";

export type LandingLang = "pt" | "en";

export const LandingLangContext = createContext<{
  lang: LandingLang;
  setLang: (lang: LandingLang) => void;
}>({ lang: "pt", setLang: () => {} });

export function useLandingLang() {
  return useContext(LandingLangContext);
}
