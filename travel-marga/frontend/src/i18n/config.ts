export const locales = ['en', 'hi', 'ta', 'bn', 'te', 'mr'] as const; export type Locale = typeof locales[number]; export const defaultLocale: Locale = 'en';
