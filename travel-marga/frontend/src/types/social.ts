export type GenderPreference = 'any' | 'women-only' | 'men-only' | 'couples' | 'verified-only';

export type VerificationStatus = 'unverified' | 'pending' | 'verified_id' | 'super_host';

export interface TravelerProfile {
  id: string;
  name: string;
  avatar?: string;
  gender: 'male' | 'female' | 'non-binary' | 'other';
  age: number;
  languages: string[];
  bio: string;
  verification: VerificationStatus;
  trustScore: number;
  badges: string[];
}

export interface JoinRequest {
  id: string;
  tripId: string;
  tripTitle: string;
  applicant: TravelerProfile;
  status: 'pending' | 'accepted' | 'rejected';
  message: string;
  requestedAt: string;
}

export interface ChatMessage {
  id: string;
  tripId: string;
  sender: TravelerProfile;
  originalText: string;
  originalLanguage: string;
  translations: Record<string, string>;
  timestamp: string;
  isSystemAlert?: boolean;
}

export interface OpenTrip {
  id: string;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  host: TravelerProfile;
  currentMembers: number;
  maxMembers: number;
  genderPreference: GenderPreference;
  verificationRequired: boolean;
  languages: string[];
  description: string;
  coverImage?: string;
}