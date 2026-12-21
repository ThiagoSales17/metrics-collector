import { Globe } from "lucide-react";
import { useLandingLang } from "../landingLang";

export function LangToggle({ className = "wise-lang-btn" }: { className?: string }) {
  const { lang, setLang } = useLandingLang();
  const aria = lang === "pt" ? "Translate to English" : "Traduzir para português";
  return (
    <button
      type="button"
      className={className}
      onClick={() => setLang(lang === "pt" ? "en" : "pt")}
      aria-label={aria}
      title={aria}
    >
      <Globe size={14} />
      <span>{lang === "pt" ? "EN" : "PT"}</span>
    </button>
  );
}
