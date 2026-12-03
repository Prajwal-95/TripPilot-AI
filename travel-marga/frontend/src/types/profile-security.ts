// Profile & Security Hub types for Travel Marga.

export type PrivacyVisibility = 'public' | 'contacts_only' | 'hidden';

export interface DietaryRestriction {
  id: string;
  name: string;
  category: 'allergy' | 'lifestyle' | 'religious';
  severity: 'mild' | 'moderate' | 'severe_anaphylaxis';
  foreignPhrases: Record<string, string>;
}

export interface EmergencyMedicalID {
  bloodType: string;
  organDonor: boolean;
  conditions: string[];
  medications: string[];
  insurance: {
    provider: string;
    policyNumber: string;
    internationalEmergencyPhone: string;
  };
  primaryEmergencyContact: {
    name: string;
    relationship: string;
    phone: string;
    whatsapp: string;
  };
}

export interface DocumentVaultItem {
  id: string;
  type: 'passport' | 'visa' | 'id_card' | 'loyalty_program';
  title: string;
  identifierNumber: string;
  expiryDate?: string;
  issuingCountry?: string;
  isExpiringSoon?: boolean;
}

export interface TrustedContact {
  id: string;
  name: string;
  relationship: string;
  email: string;
  phone: string;
  notifyOnFlightLand: boolean;
  notifyOnHotelCheckin: boolean;
  notifyOnSOS: boolean;
}

export interface UserSecuritySettings {
  twoFactorEnabled: boolean;
  passkeysCount: number;
  activeSessions: {
    id: string;
    device: string;
    browser: string;
    location: string;
    ip: string;
    isCurrent: boolean;
    lastActive: string;
  }[];
  auditLogs: {
    id: string;
    event: string;
    timestamp: string;
    ip: string;
    status: 'success' | 'failed' | 'warning';
  }[];
}

export interface ProfileSecurityData {
  userId: string;
  displayName: string;
  bio: string;
  avatar?: string;
  phone: string;
  email: string;
  phoneVisibility: PrivacyVisibility;
  emailVisibility: PrivacyVisibility;
  dietaryRestrictions: DietaryRestriction[];
  emergencyMedicalID: EmergencyMedicalID;
  documentVault: DocumentVaultItem[];
  trustedContacts: TrustedContact[];
  security: UserSecuritySettings;
}
