import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getLang, setCurrentLang, type Lang } from "./index.ts";

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: getLang(), setLang: () => {} });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLang);
  const setLang = useCallback((l: Lang) => {
    setCurrentLang(l);
    setLangState(l);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  // key={lang} re-renders every screen in the new language
  return (
    <LangContext.Provider value={{ lang, setLang }}>
      <div key={lang} className="contents">
        {children}
      </div>
    </LangContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLang() {
  return useContext(LangContext);
}
