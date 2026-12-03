/**
 * Translation service adapter for Travel Marga.
 *
 * Resilience pattern:
 *   - If NEXT_PUBLIC_DEEPL_API_KEY is present -> calls live DeepL API.
 *   - If the key is missing/empty, or the live call fails -> falls back to a small
 *     static mock translation table without throwing or breaking the UI.
 */

const MOCK_TRANSLATIONS: Record<string, Record<string, string>> = {
  'Hello': { es: 'Hola', fr: 'Bonjour', ja: 'こんにちは', hi: 'नमस्ते', de: 'Hallo', zh: '你好' },
  'Where is the hotel?': {
    es: '¿Dónde está el hotel?',
    fr: 'Où est l’hôtel ?',
    ja: 'ホテルはどこですか？',
    hi: 'होटल कहाँ है?',
    de: 'Wo ist das Hotel?',
    zh: '酒店在哪里？',
  },
  'Thank you': { es: 'Gracias', fr: 'Merci', ja: 'ありがとう', hi: 'धन्यवाद', de: 'Danke', zh: '谢谢' },
  'The bill, please': {
    es: 'La cuenta, por favor',
    fr: 'L’addition, s’il vous plaît',
    ja: 'お会計をお願いします',
    hi: 'बिल कृपया',
    de: 'Die Rechnung bitte',
    zh: '买单，请',
  },
  'I need help': { es: 'Necesito ayuda', fr: 'J’ai besoin d’aide', ja: '助けてください', hi: 'मुझे मदद चाहिए', de: 'Ich brauche Hilfe', zh: '我需要帮助' },
};

const DEEPL_BASE = 'https://api-free.deepl.com/v2/translate';

/**
 * Translate text into a target language. Falls back to a static mock table or a
 * bracketed pass-through when no API key is configured or the live call fails.
 */
export async function translateText(
  text: string,
  targetLang: string,
  sourceLang: string = 'auto',
): Promise<string> {
  const apiKey = process.env.NEXT_PUBLIC_DEEPL_API_KEY;
  const provider = process.env.NEXT_PUBLIC_TRANSLATION_PROVIDER ?? 'deepl';

  if (!apiKey || provider === 'mock') {
    const byLang = MOCK_TRANSLATIONS[text];
    if (byLang && byLang[targetLang]) return byLang[targetLang];
    return `[${targetLang.toUpperCase()}] ${text}`;
  }

  try {
    if (provider === 'deepl') {
      const res = await fetch(DEEPL_BASE, {
        method: 'POST',
        headers: {
          Authorization: `DeepL-Auth-Key ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: [text],
          target_lang: targetLang.toUpperCase().replace('-', '_'),
        }),
      });
      if (!res.ok) throw new Error(`DeepL translation failed: ${res.status}`);
      const data = await res.json();
      return data.translations?.[0]?.text ?? text;
    }

    // Google provider placeholder -> falls through to mock
    const byLang = MOCK_TRANSLATIONS[text];
    if (byLang && byLang[targetLang]) return byLang[targetLang];
    return `[${targetLang.toUpperCase()}] ${text}`;
  } catch (error) {
    console.warn('Live translation failed, using fallback:', error);
    const byLang = MOCK_TRANSLATIONS[text];
    if (byLang && byLang[targetLang]) return byLang[targetLang];
    return `[${targetLang.toUpperCase()}] ${text}`;
  }
}
