"use client";

import { useCallback } from "react";
import { useLanguage } from "./LanguageProvider";
import { trPhrase } from "./phrases";

/** tr("Add Product") → the phrase in the shop's chosen language (English if not translated yet). */
export function useTr() {
  const { language } = useLanguage();
  return useCallback((text: string, vars?: Record<string, string | number>) => trPhrase(text, language, vars), [language]);
}
