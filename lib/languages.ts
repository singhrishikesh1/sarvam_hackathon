export const LANGUAGE_CODES = [
  "en-IN",
  "hi-IN",
  "bn-IN",
  "ta-IN",
  "te-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "pa-IN",
  "od-IN",
] as const;

export type LanguageCode = (typeof LANGUAGE_CODES)[number];

export interface LanguageInfo {
  code: LanguageCode;
  englishName: string;
  nativeName: string;
}

export const LANGUAGES: LanguageInfo[] = [
  { code: "en-IN", englishName: "English", nativeName: "English" },
  { code: "hi-IN", englishName: "Hindi", nativeName: "हिन्दी" },
  { code: "bn-IN", englishName: "Bengali", nativeName: "বাংলা" },
  { code: "ta-IN", englishName: "Tamil", nativeName: "தமிழ்" },
  { code: "te-IN", englishName: "Telugu", nativeName: "తెలుగు" },
  { code: "gu-IN", englishName: "Gujarati", nativeName: "ગુજરાતી" },
  { code: "kn-IN", englishName: "Kannada", nativeName: "ಕನ್ನಡ" },
  { code: "ml-IN", englishName: "Malayalam", nativeName: "മലയാളം" },
  { code: "mr-IN", englishName: "Marathi", nativeName: "मराठी" },
  { code: "pa-IN", englishName: "Punjabi", nativeName: "ਪੰਜਾਬੀ" },
  { code: "od-IN", englishName: "Odia", nativeName: "ଓଡ଼ିଆ" },
];

const BY_CODE = new Map(LANGUAGES.map((language) => [language.code, language]));

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === "string" && BY_CODE.has(value as LanguageCode);
}

export function getLanguage(code: string | null | undefined): LanguageInfo {
  return BY_CODE.get((code ?? "") as LanguageCode) ?? LANGUAGES[0];
}
