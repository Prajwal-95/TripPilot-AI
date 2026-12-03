// Advanced travel feature types for the Trip Workspace Suite.
// These 12 models mount directly into /trips/[id] as tabs, overlays, and modal tools.

export interface GroupKitty {
  totalFunded: number;
  targetPerPerson: number;
  balance: number;
  contributions: {
    userId: string;
    name: string;
    amount: number;
    paid: boolean;
  }[];
  transactions: {
    id: string;
    title: string;
    amount: number;
    paidBy: string;
    category: string;
    date: string;
  }[];
}

export interface TippingRule {
  country: string;
  currency: string;
  restaurantPercent: string;
  taxiPercent: string;
  hotelBellhop: string;
  etiquetteNotes: string[];
}

export interface TaxRefundClaim {
  destinationCountry: string;
  minSpendThreshold: number;
  vatRatePercent: number;
  totalReceipts: number;
  estimatedRefund: number;
  eligible: boolean;
  receipts: {
    id: string;
    store: string;
    amount: number;
    stamped: boolean;
  }[];
}

export interface MicroWeatherHour {
  hour: string;
  tempC: number;
  condition: string;
  icon: string;
  rainChancePercent: number;
  uvIndex: number;
  isGoldenHour: boolean;
}

export interface TransitComparison {
  city: string;
  singleTicketCost: number;
  dayPassCost: number;
  plannedRidesCount: number;
  recommendedOption: 'single' | 'day_pass';
  savings: number;
}

export interface CrowdLevel {
  activityId: string;
  level: 'low' | 'moderate' | 'peak';
  bestHours: string;
  waitTimeMin: number;
  localAlternative?: { name: string; distance: string };
}

export interface JetLagPlan {
  originTz: string;
  destTz: string;
  shiftHours: number;
  days: {
    dayNumber: number;
    sleepWindow: string;
    sunExposureWindow: string;
    caffeineCutoff: string;
  }[];
}

export interface LocalMedicine {
  genericName: string;
  localBrandName: string;
  foreignScript: string;
  purpose: string;
  prescriptionRequired: boolean;
}

export interface AccessibilityScore {
  activityId: string;
  wheelchairAccessible: boolean;
  elevatorAvailable: boolean;
  steepIncline: boolean;
  cobblestonePavement: boolean;
  strollerFriendly: boolean;
}

export interface PostcardDesign {
  photoUrl: string;
  message: string;
  recipientName: string;
  recipientAddress: string;
  stampTheme: string;
  fontStyle: string;
}

export interface GroupPoll {
  id: string;
  tripId: string;
  question: string;
  options: {
    id: string;
    text: string;
    votes: string[];
  }[];
  isOpen: boolean;
  isRouletteTriggered?: boolean;
}

export interface FoodDishInfo {
  localName: string;
  englishName: string;
  foreignScript: string;
  ingredients: string[];
  isVegetarian: boolean;
  isHalal: boolean;
  allergens: string[];
  cautionFlag?: string;
}
