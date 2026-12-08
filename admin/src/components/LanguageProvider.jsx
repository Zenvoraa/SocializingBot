'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { normalizeLanguage, t as translate, translateText } from '@/lib/i18n';

const LanguageContext = createContext({ language: 'en', t: (key) => key, setLanguage: () => {} });

export function LanguageProvider({ initialLanguage = 'en', children }) {
  const [language, setLanguageState] = useState(normalizeLanguage(initialLanguage));

  useEffect(() => {
    const saved = normalizeLanguage(localStorage.getItem('nexora-language') || initialLanguage);
    setLanguageState(saved);
  }, [initialLanguage]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr';

    let originalDocumentTitle = null;

    const applyTranslations = () => {
      const elements = document.querySelectorAll('*');
      elements.forEach((element) => {
        for (const attribute of ['placeholder', 'title', 'aria-label']) {
          if (!element.hasAttribute(attribute)) continue;
          const current = element.getAttribute(attribute);
          if (language === 'fa') {
            if (!element[`nexoraOriginal${attribute}`]) element[`nexoraOriginal${attribute}`] = current;
            const translated = translateText(language, element[`nexoraOriginal${attribute}`]);
            if (current !== translated) element.setAttribute(attribute, translated);
          } else if (element[`nexoraOriginal${attribute}`]) {
            element.setAttribute(attribute, element[`nexoraOriginal${attribute}`]);
          }
        }

      });

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let textNode;
      while ((textNode = walker.nextNode())) {
        if (language === 'fa') {
          if (!textNode.nexoraOriginalText) textNode.nexoraOriginalText = textNode.nodeValue;
          const translated = translateText(language, textNode.nexoraOriginalText);
          if (textNode.nodeValue !== translated) textNode.nodeValue = translated;
        } else if (textNode.nexoraOriginalText) {
          textNode.nodeValue = textNode.nexoraOriginalText;
        }
      }

      if (language === 'fa') {
        if (originalDocumentTitle === null) originalDocumentTitle = document.title;
        document.title = translateText(language, originalDocumentTitle);
      } else if (originalDocumentTitle !== null) {
        document.title = originalDocumentTitle;
      }
    };

    applyTranslations();
    const observer = new MutationObserver(() => applyTranslations());
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    return () => observer.disconnect();
  }, [language]);

  function setLanguage(nextLanguage) {
    const next = normalizeLanguage(nextLanguage);
    setLanguageState(next);
    localStorage.setItem('nexora-language', next);
    document.cookie = `nexora-language=${next}; path=/; max-age=31536000; SameSite=Lax`;
  }

  const t = (key) => translate(language, key);
  return <LanguageContext.Provider value={{ language, setLanguage, t }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
