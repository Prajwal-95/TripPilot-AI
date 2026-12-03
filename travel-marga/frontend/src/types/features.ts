// Master TypeScript interfaces for all 16 Travel Marga travel features.

export type VisaType = 'visa-free' | 'evisa' | 'voa' | 'embassy';

export interface VisaRequirement {
  passportCountry: string;
  destinationCountry: string;
  visaType: VisaType;
  maxDays: number;
  validityRule: string;
  officialPortalUrl: string;
  mandatoryChecklist: string[];
}

export interface PriceHistoryPoint {
  date: string;
  price: number;
}

export type PriceTrend = 'drop' | 'rise' | 'stable';

export interface PriceWatchItem {
  id: string;
  origin: string;
  destination: string;
  targetPrice: number;
  currentPrice: number;
  history: PriceHistoryPoint[];
  trend: PriceTrend;
  recommendation: string;
}

export interface CreatorAuthor {
  name: string;
  avatar: string;
  handle: string;
}

export interface CreatorItinerary {
  id: string;
  title: string;
  author: CreatorAuthor;
  destination: string;
  days: number;
  likes: number;
  forks: number;
  coverImage: string;
  summary: string;
  highlights: string[];
}

export interface PassportBadge {
  id: string;
  name: string;
  icon: string;
  description: string;
}

export interface GearItem {
  id: string;
  name: string;
  weightKg: number;
  category: string;
}

export interface TravelerPassport {
  userId: string;
  countriesVisited: number;
  badges: PassportBadge[];
  gearLocker: GearItem[];
}

export interface SwipeVote {
  userId: string;
  vote: 'yes' | 'no';
}

export interface SwipeActivity {
  id: string;
  title: string;
  category: string;
  image: string;
  rating: number;
  priceRange: string;
  duration: string;
  votes: SwipeVote[];
}

export interface DelayConflict {
  time: string;
  activity: string;
  status: 'missed' | 'delayed' | 'ok';
}

export interface DelaySuggestion {
  time: string;
  activity: string;
  note: string;
}

export interface DelayCascadeScenario {
  originalArrival: string;
  newArrival: string;
  affectedDay: number;
  conflicts: DelayConflict[];
  suggestedPlan: DelaySuggestion[];
}

export interface CabPoolGroup {
  id: string;
  vehicleName: string;
  capacity: number;
  assignedMembers: string[];
  fare: number;
  notes: string;
}

export interface TravelQuest {
  id: string;
  title: string;
  description: string;
  points: number;
  completed: boolean;
  completedBy?: string;
  photoUrl?: string;
}

export interface TaggedPhoto {
  id: string;
  url: string;
  caption: string;
  uploadedBy: string;
  timestamp: string;
  linkedActivityId: string;
  likes: number;
}

export type TicketType = 'flight' | 'train' | 'hotel' | 'attraction';

export interface TicketPass {
  id: string;
  type: TicketType;
  title: string;
  confirmationCode: string;
  qrData: string;
  gateOrPlatform?: string;
  seat?: string;
  dateTime: string;
}

export interface SafetyContact {
  emergencyNumber: string;
  nearestHospital: string;
  hospitalPhone: string;
  embassyAddress: string;
  embassyPhone: string;
  localPolicePhone: string;
}

export interface CarbonFootprint {
  totalKgCO2: number;
  flightKgCO2: number;
  groundKgCO2: number;
  savingsVsCarKgCO2: number;
  offsetTreesCount: number;
}
