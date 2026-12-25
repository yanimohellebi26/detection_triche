import { createContext, useContext, useEffect, useState } from 'react';
import { TEXTS } from './texts';

// Chaque langue a sa page (index.html et en/index.html), avec son titre et son aperçu de partage.
const PATHS = { fr: import.meta.env.BASE_URL, en: `${import.meta.env.BASE_URL}en/` };

const fromAddress = () =>
  `${window.location.pathname}/`.startsWith(PATHS.en) ? 'en' : 'fr';

const LanguageContext = createContext({ t: TEXTS.fr });

export const useLanguage = () => useContext(LanguageContext);

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(fromAddress);
  const t = TEXTS[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.pageTitle;
  }, [lang, t]);

  useEffect(() => {
    const follow = () => setLang(fromAddress());
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);

  const change = (next) => {
    window.history.pushState(null, '', PATHS[next]);
    setLang(next);
  };

  return <LanguageContext value={{ lang, t, change }}>{children}</LanguageContext>;
}

/** Un vrai lien, mais suivi sur place : la vidéo ouverte et son analyse sont conservées. */
export function LanguageLink() {
  const { lang, t, change } = useLanguage();
  const other = lang === 'fr' ? 'en' : 'fr';
  return (
    <a
      className="language"
      href={PATHS[other]}
      lang={other}
      hrefLang={other}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        change(other);
      }}
    >
      {t.otherLanguage}
    </a>
  );
}
