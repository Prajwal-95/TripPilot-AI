// Community Hub types for Travel Marga.
import type { TravelerProfile } from './social';

export type ChannelType = 'text' | 'trip-drops' | 'announcements';

export interface CommunityChannel {
  id: string;
  name: string;
  topic: string;
  type: ChannelType;
}

export interface CommunityGroup {
  id: string;
  name: string;
  icon: string;
  description: string;
  memberCount: number;
  isPrivate: boolean;
  channels: CommunityChannel[];
  createdBy: string;
}

export interface PublishedTripCard {
  tripId: string;
  tripNumber: string;
  title: string;
  destination: string;
  dates: string;
  spotsTotal: number;
  spotsFilled: number;
  budgetPerPerson: string;
  genderPreference?: string;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  hostVerification: string;
  joinRequests: {
    userId: string;
    userName: string;
    avatar: string;
    status: 'pending' | 'accepted' | 'declined';
  }[];
}

export interface CommunityMessage {
  id: string;
  channelId: string;
  sender: TravelerProfile;
  content: string;
  timestamp: string;
  sharedTripEmbed?: PublishedTripCard;
  isSystemAlert?: boolean;
}

export interface CommunityState {
  activeGroupId: string | null;
  activeChannelId: string | null;
  groups: CommunityGroup[];
  messages: CommunityMessage[];
}
