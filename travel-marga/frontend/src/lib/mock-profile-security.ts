// Mock data for Profile & Security Hub. Offline-first fallback data.
import type {
  PrivacyVisibility,
  DietaryRestriction,
  EmergencyMedicalID,
  DocumentVaultItem,
  TrustedContact,
  UserSecuritySettings,
  ProfileSecurityData,
} from '@/types/profile-security';

export const MOCK_DIETARY_RESTRICTIONS: DietaryRestriction[] = [
  {
    id: 'diet_1',
    name: 'Peanut / Nut Allergy',
    category: 'allergy',
    severity: 'severe_anaphylaxis',
    foreignPhrases: {
      ja: '私はピーナッツアレルギーがあります',
      fr: 'Je suis allergique aux arachides',
      th: 'ฉันแพ้ถั่วลิสง',
      es: 'Soy alérgico a los cacahuates',
      it: 'Sono allergico alle arachidi',
      hi: 'मुझे मूंगफली से एलर्जी है',
    },
  },
  {
    id: 'diet_2',
    name: 'Celiac / Gluten-Free',
    category: 'allergy',
    severity: 'moderate',
    foreignPhrases: {
      ja: '私はグルテンフリーの食事が必要です',
      fr: 'Je suis intolérant au gluten',
      th: 'ฉันต้องการอาหารปราศจากกลูเตน',
      es: 'Soy celíaco / necesito sin gluten',
      it: 'Sono celiaco / senza glutine',
      hi: 'मुझे ग्लूटेन-फ्री आहार चाहिए',
    },
  },
  {
    id: 'diet_3',
    name: 'Halal',
    category: 'religious',
    severity: 'mild',
    foreignPhrases: {
      ja: '私はハラル食品のみ食べます',
      fr: 'Je ne mange que du halal',
      th: 'ฉันทานอาหารฮาลาลเท่านั้น',
      es: 'Solo como comida halal',
      it: 'Mangio solo cibo halal',
      hi: 'मैं केवल हलाल भोजन खाता हूँ',
    },
  },
  {
    id: 'diet_4',
    name: 'Vegan',
    category: 'lifestyle',
    severity: 'mild',
    foreignPhrases: {
      ja: '私はヴィーガンです',
      fr: 'Je suis végétalien',
      th: 'ฉันเป็นวีแกน',
      es: 'Soy vegano',
      it: 'Sono vegano',
      hi: 'मैं वीगन हूँ',
    },
  },
  {
    id: 'diet_5',
    name: 'Kosher',
    category: 'religious',
    severity: 'mild',
    foreignPhrases: {
      ja: '私はコーシャー食品を食べます',
      fr: 'Je mange casher',
      th: 'ฉันกินอาหารโคเชอร์',
      es: 'Como comida kosher',
      it: 'Mangio cibo kosher',
      hi: 'मैं कोषेर भोजन खाता हूँ',
    },
  },
  {
    id: 'diet_6',
    name: 'Shellfish Allergy',
    category: 'allergy',
    severity: 'severe_anaphylaxis',
    foreignPhrases: {
      ja: '私は甲殻類アレルギーがあります',
      fr: 'Je suis allergique aux crustacés',
      th: 'ฉันแพ้สัตว์น้ำเปลือกแข็ง',
      es: 'Soy alérgico a los mariscos',
      it: 'Sono allergico ai crostacei',
      hi: 'मुझे शेलफिश से एलर्जी है',
    },
  },
];

const emergencyMedicalID: EmergencyMedicalID = {
  bloodType: 'O+',
  organDonor: true,
  conditions: ['Peanut allergy (anaphylaxis)', 'Seasonal asthma'],
  medications: ['EpiPen Jr 0.15mg', 'Albuterol inhaler'],
  insurance: {
    provider: 'GlobalHealth Travel',
    policyNumber: 'GH-8842910-IN',
    internationalEmergencyPhone: '+1-800-555-0199',
  },
  primaryEmergencyContact: {
    name: 'Rohan Mehta',
    relationship: 'Spouse',
    phone: '+91 98765 43210',
    whatsapp: '+91 98765 43210',
  },
};

const documentVault: DocumentVaultItem[] = [
  {
    id: 'vault_1',
    type: 'passport',
    title: 'Indian Passport',
    identifierNumber: 'J1234567',
    expiryDate: '2028-05-14',
    issuingCountry: 'IN',
    isExpiringSoon: false,
  },
  {
    id: 'vault_2',
    type: 'visa',
    title: 'Japan Tourist Visa',
    identifierNumber: 'JP-V-99211',
    expiryDate: '2026-11-30',
    issuingCountry: 'JP',
    isExpiringSoon: true,
  },
  {
    id: 'vault_3',
    type: 'id_card',
    title: 'Aadhaar Card',
    identifierNumber: '**** **** 1234',
    issuingCountry: 'IN',
  },
  {
    id: 'vault_4',
    type: 'loyalty_program',
    title: 'Air India Flying Returns',
    identifierNumber: 'FR-552211',
    issuingCountry: 'IN',
  },
];

const trustedContacts: TrustedContact[] = [
  {
    id: 'tc_1',
    name: 'Rohan Mehta',
    relationship: 'Spouse',
    email: 'rohan.mehta@example.com',
    phone: '+91 98765 43210',
    notifyOnFlightLand: true,
    notifyOnHotelCheckin: true,
    notifyOnSOS: true,
  },
  {
    id: 'tc_2',
    name: 'Sneha Rao',
    relationship: 'Sister',
    email: 'sneha.rao@example.com',
    phone: '+91 91234 56789',
    notifyOnFlightLand: false,
    notifyOnHotelCheckin: false,
    notifyOnSOS: true,
  },
];

const security: UserSecuritySettings = {
  twoFactorEnabled: true,
  passkeysCount: 2,
  activeSessions: [
    {
      id: 'sess_1',
      device: 'MacBook Pro M2',
      browser: 'Chrome',
      location: 'Mumbai, India',
      ip: '203.0.113.45',
      isCurrent: true,
      lastActive: '2 min ago',
    },
    {
      id: 'sess_2',
      device: 'iPhone 15',
      browser: 'Safari',
      location: 'Bangkok, Thailand',
      ip: '198.51.100.23',
      isCurrent: false,
      lastActive: '4 days ago',
    },
    {
      id: 'sess_3',
      device: 'Windows Laptop',
      browser: 'Edge',
      location: 'Delhi, India',
      ip: '192.0.2.88',
      isCurrent: false,
      lastActive: '18 days ago',
    },
  ],
  auditLogs: [
    { id: 'log_1', event: 'Login from new device', timestamp: '2026-11-10T08:12:00Z', ip: '203.0.113.45', status: 'success' },
    { id: 'log_2', event: '2FA enabled', timestamp: '2026-11-09T14:30:00Z', ip: '203.0.113.45', status: 'success' },
    { id: 'log_3', event: 'Password updated', timestamp: '2026-11-05T09:05:00Z', ip: '203.0.113.45', status: 'success' },
    { id: 'log_4', event: 'Failed login attempt', timestamp: '2026-11-03T22:10:00Z', ip: '185.220.101.42', status: 'failed' },
    { id: 'log_5', event: 'Passkey registered (Windows Hello)', timestamp: '2026-10-28T11:00:00Z', ip: '192.0.2.88', status: 'success' },
  ],
};

export const MOCK_PROFILE_SECURITY: ProfileSecurityData = {
  userId: 'u_ana',
  displayName: 'Ana Sharma',
  bio: 'Foodie explorer from Mumbai. Love street food, monsoon treks, and spontaneous detours.',
  avatar: '',
  phone: '+91 98765 43210',
  email: 'ana.sharma@example.com',
  phoneVisibility: 'contacts_only',
  emailVisibility: 'public',
  dietaryRestrictions: [MOCK_DIETARY_RESTRICTIONS[0], MOCK_DIETARY_RESTRICTIONS[1]],
  emergencyMedicalID: emergencyMedicalID,
  documentVault: documentVault,
  trustedContacts: trustedContacts,
  security: security,
};

export const LANGUAGE_LABELS: Record<string, string> = {
  ja: 'Japanese',
  fr: 'French',
  th: 'Thai',
  es: 'Spanish',
  it: 'Italian',
  hi: 'Hindi',
};

export const WAITER_CARD_TEMPLATES: Record<string, { title: string; body: string }> = {
  ja: {
    title: '【重要】食物アレルギーのご注意',
    body: 'ピーナッツおよびナッツ類のアレルギーがあります。ピーナッツオイルや微量のナッツが含まれるものはお召し上がりいただけません。摂取した場合、緊急入院が必要になる可能性があります。調理器具や油の混入にもご注意ください。',
  },
  fr: {
    title: '【Allergie Alimentaire – Important】',
    body: 'Je suis allergique aux arachides et aux noix. Je ne peux consommer d\'huile d\'arachide ni de traces de noix. En cas d\'ingestion, une hospitalisation d\'urgence peut être nécessaire. Veuillez éviter toute contamination croisée avec les ustensiles et huiles de cuisson.',
  },
  th: {
    title: '【คำเตือนการแพ้อาหาร – สำคัญ】',
    body: 'ฉันแพ้ถั่วลิสงและถั่วเปลือกแข็ง ฉันรับประทานน้ำมันถั่วลิสงหรือเศษถั่วไม่ได้ หากรับประทานอาจต้องเข้ารับการรักษาในโรงพยาบาลฉุกเฉิน โปรดหลีกเลี่ยงการปนเปื้อนจากภาชนะและน้ำมันปรุงอาหาร',
  },
  es: {
    title: '【Alergia Alimentaria – Importante】',
    body: 'Soy alérgico a los cacahuates y frutos secos. No puedo consumir aceite de cacahuate ni trazas de frutos secos. Si los consumo, podría necesitar hospitalización de emergencia. Evite la contaminación cruzada con utensilios y aceites de cocina.',
  },
  it: {
    title: '【Allergia Alimentare – Importante】',
    body: 'Sono allergico alle arachidi e alla frutta a guscio. Non posso consumare olio di arachidi né tracce di frutta a guscio. In caso di ingestione, potrebbe essere necessario il ricovero d\'urgenza. Evitare contaminazioni incrociate con utensili e oli da cucina.',
  },
  hi: {
    title: '【खाद्य एलर्जी – महत्वपूर्ण】',
    body: 'मुझे मूंगफली और मेवों से एलर्जी है। मैं मूंगफली का तेल या मेवों के अंशों का सेवन नहीं कर सकता। यदि सेवन किया तो आपातकालीन अस्पताल में भर्ती होने की आवश्यकता पड़ सकती है। कृपया बर्तनों और खाना पकाने के तेल से संदूषण से बचें।',
  },
};
