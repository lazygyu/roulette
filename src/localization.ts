import { type TranslatedLanguages, type TranslationKey, Translations } from './data/languages';

export const localeChangeEvent = 'roulette:localechange';

type LanguagePreference = TranslatedLanguages | 'auto';
const preferenceKey = 'mbr_language';
const defaultLocale: TranslatedLanguages = 'en';
const supportedLocales = new Set(Object.keys(Translations));
const translationKeys = new Set(Object.keys(Translations.en));
let locale: TranslatedLanguages = defaultLocale;

function isLocale(value: string | null): value is TranslatedLanguages {
  return value !== null && supportedLocales.has(value);
}

function getBrowserLocale(): TranslatedLanguages {
  const language = navigator.language.toLowerCase().split('-')[0];
  return isLocale(language) ? language : defaultLocale;
}

function loadPreference(): LanguagePreference {
  try {
    const saved = localStorage.getItem(preferenceKey);
    return isLocale(saved) ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

function isTranslationKey(key: string): key is TranslationKey {
  return translationKeys.has(key);
}

function translateElement(element: Element) {
  const attribute = element.getAttribute('data-trans');
  const key =
    element.getAttribute('data-trans-key') ??
    (attribute ? element.getAttribute(attribute) : element.textContent)?.trim();
  if (!key || !isTranslationKey(key)) return;

  // Remember the original key when translating markup that only has data-trans.
  element.setAttribute('data-trans-key', key);
  const text = Translations[locale][key];
  if (attribute) element.setAttribute(attribute, text);
  else element.textContent = text;
}

export function bindTranslation(element: HTMLElement, key: TranslationKey, attribute = '') {
  element.setAttribute('data-trans', attribute);
  element.setAttribute('data-trans-key', key);
  translateElement(element);
}

/** 하단 "언어: …" 표시. 자동이면 "자동", 아니면 고른 언어의 이름 */
function updateLanguageLabel() {
  const select = document.querySelector<HTMLSelectElement>('#sltLanguage');
  const label = document.querySelector('#lblLanguage');
  if (!select || !label) return;
  label.textContent = select.selectedOptions[0]?.textContent ?? '';
}

function applyPreference(preference: LanguagePreference) {
  locale = preference === 'auto' ? getBrowserLocale() : preference;
  document.documentElement.lang = locale;
  document.querySelectorAll('[data-trans]').forEach(translateElement);
  updateLanguageLabel();
  document.dispatchEvent(new Event(localeChangeEvent));
}

document.addEventListener('DOMContentLoaded', () => {
  let preference = loadPreference();
  const select = document.querySelector<HTMLSelectElement>('#sltLanguage');

  if (select) {
    select.value = preference;
    select.addEventListener('change', () => {
      preference = isLocale(select.value) ? select.value : 'auto';
      try {
        localStorage.setItem(preferenceKey, preference);
      } catch {
        // Apply the selection for this visit even when storage is unavailable.
      }
      applyPreference(preference);
    });
  }

  window.addEventListener('languagechange', () => {
    if (preference === 'auto') applyPreference(preference);
  });
  applyPreference(preference);
});

export function translate(key: string, values?: Record<string, string | number>): string {
  const text = isTranslationKey(key) ? Translations[locale][key] : key;
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (placeholder, name) => values[name]?.toString() ?? placeholder);
}

(window as any).translateElement = translateElement;
