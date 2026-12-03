// Mock data for the Community Hub. Offline-first fallback data.
import type {
  CommunityGroup,
  CommunityChannel,
  CommunityMessage,
  PublishedTripCard,
} from '@/types/community';
import type { TravelerProfile } from '@/types/social';

const now = new Date().toISOString();
const minutesAgo = (n: number) => {
  const d = new Date(Date.now() - n * 60 * 1000);
  return d.toISOString();
};

export const MOCK_COMMUNITY_MEMBERS: TravelerProfile[] = [
  {
    id: 'u_ana',
    name: 'Ana Sharma',
    avatar: '',
    gender: 'female',
    age: 28,
    languages: ['en', 'hi', 'es'],
    bio: 'Foodie explorer from Mumbai',
    verification: 'verified_id',
    trustScore: 98,
    badges: ['Monsoon Nomad', 'Foodie Trailblazer'],
  },
  {
    id: 'u_liam',
    name: 'Liam Chen',
    avatar: '',
    gender: 'male',
    age: 31,
    languages: ['en', 'zh', 'ja'],
    bio: 'Backpacker across SE Asia',
    verification: 'verified_id',
    trustScore: 94,
    badges: ['Solo Explorer', 'Host Verified'],
  },
  {
    id: 'u_riya',
    name: 'Riya Patel',
    avatar: '',
    gender: 'female',
    age: 26,
    languages: ['en', 'hi', 'fr'],
    bio: 'Solo female traveler, Himalayas lover',
    verification: 'verified_id',
    trustScore: 96,
    badges: ['Women Who Travel', 'Trek Leader'],
  },
  {
    id: 'u_marcus',
    name: 'Marcus Dubois',
    avatar: '',
    gender: 'male',
    age: 34,
    languages: ['en', 'fr', 'es'],
    bio: 'Digital nomad, Europe & LatAm',
    verification: 'super_host',
    trustScore: 99,
    badges: ['Super Host', 'Europe Expert'],
  },
  {
    id: 'u_sora',
    name: 'Sora Tanaka',
    avatar: '',
    gender: 'female',
    age: 29,
    languages: ['ja', 'en'],
    bio: 'Tokyo local, food & culture guide',
    verification: 'verified_id',
    trustScore: 97,
    badges: ['Local Host', 'Foodie'],
  },
];

const CURRENT_USER = MOCK_COMMUNITY_MEMBERS[0];

const GROUPS: CommunityGroup[] = [
  {
    id: 'grp_world',
    name: 'World Chat',
    icon: '🌍',
    description: 'Global lobby for all travelers. Open to everyone.',
    memberCount: 12403,
    isPrivate: false,
    channels: [
      { id: 'ch_world', name: 'world-chat', topic: 'General travel conversation', type: 'text' },
      { id: 'ch_drops', name: 'trip-drops', topic: 'Publish trips seeking travel mates', type: 'trip-drops' },
      { id: 'ch_gear', name: 'gear-and-tips', topic: 'Recommendations and Q&A', type: 'text' },
      { id: 'ch_help', name: 'emergency-help', topic: 'Travelers needing local advice', type: 'announcements' },
    ],
    createdBy: 'system',
  },
  {
    id: 'grp_solo',
    name: 'Solo Explorers Club',
    icon: '🎒',
    description: 'For solo travelers looking for companions and safety tips.',
    memberCount: 3420,
    isPrivate: false,
    channels: [
      { id: 'ch_solo_gen', name: 'general', topic: 'Solo travel chat', type: 'text' },
      { id: 'ch_solo_drops', name: 'trip-drops', topic: 'Post your solo trips', type: 'trip-drops' },
    ],
    createdBy: 'u_liam',
  },
  {
    id: 'grp_himalayan',
    name: 'Himalayan Wanderers',
    icon: '🏔️',
    description: 'Trekking partners for Nepal, Bhutan, and India Himalayas.',
    memberCount: 1890,
    isPrivate: false,
    channels: [
      { id: 'ch_him_gen', name: 'general', topic: 'Himalayan trekking talk', type: 'text' },
      { id: 'ch_him_drops', name: 'trip-drops', topic: 'Post trek groups', type: 'trip-drops' },
    ],
    createdBy: 'u_riya',
  },
  {
    id: 'grp_women',
    name: 'Women Who Travel',
    icon: '👭',
    description: 'Women-only travel community for safety and companionship.',
    memberCount: 5120,
    isPrivate: true,
    channels: [
      { id: 'ch_women_gen', name: 'general', topic: 'Women travel chat', type: 'text' },
      { id: 'ch_women_drops', name: 'trip-drops', topic: 'Post women-only trips', type: 'trip-drops' },
    ],
    createdBy: 'u_riya',
  },
];

export const MOCK_COMMUNITY_GROUPS: CommunityGroup[] = GROUPS;

const WORLD_GROUP = GROUPS[0];

const PUBLISHED_TRIP: PublishedTripCard = {
  tripId: 'trip_himalaya_2026',
  tripNumber: 'TRIP-7029',
  title: 'Annapurna Base Camp Trek',
  destination: 'Pokhara, Nepal',
  dates: 'Oct 12 – Oct 22, 2026',
  spotsTotal: 5,
  spotsFilled: 3,
  budgetPerPerson: '₹48,000',
  genderPreference: 'any',
  hostId: 'u_riya',
  hostName: 'Riya Patel',
  hostAvatar: '',
  hostVerification: 'verified_id',
  joinRequests: [
    { userId: 'u_liam', userName: 'Liam Chen', avatar: '', status: 'pending' },
    { userId: 'u_sora', userName: 'Sora Tanaka', avatar: '', status: 'pending' },
  ],
};

const MOCK_MESSAGES: CommunityMessage[] = [
  {
    id: 'msg_1',
    channelId: 'ch_world',
    sender: MOCK_COMMUNITY_MEMBERS[1],
    content: "Anyone heading to Japan this cherry blossom season? Looking to split a ryokan in Kyoto.",
    timestamp: minutesAgo(120),
  },
  {
    id: 'msg_2',
    channelId: 'ch_world',
    sender: MOCK_COMMUNITY_MEMBERS[2],
    content: "I'm going solo to Kyoto in early April! Let's connect if your dates line up 🌸",
    timestamp: minutesAgo(95),
  },
  {
    id: 'msg_3',
    channelId: 'ch_drops',
    sender: MOCK_COMMUNITY_MEMBERS[2],
    content: "Just published my Annapurna trek — 2 spots left! 🏔️",
    timestamp: minutesAgo(45),
    sharedTripEmbed: PUBLISHED_TRIP,
  },
  {
    id: 'msg_4',
    channelId: 'ch_drops',
    sender: MOCK_COMMUNITY_MEMBERS[3],
    content: "Open trip: Lisbon digital nomad coliving, 10 days, €650/person. 3 spots open.",
    timestamp: minutesAgo(30),
  },
  {
    id: 'msg_5',
    channelId: 'ch_gear',
    sender: MOCK_COMMUNITY_MEMBERS[1],
    content: "Best ultralight backpack under 1kg for 2-week treks? Recommendations appreciated.",
    timestamp: minutesAgo(15),
  },
  {
    id: 'msg_6',
    channelId: 'ch_help',
    sender: MOCK_COMMUNITY_MEMBERS[4],
    content: "Heads up: Tokyo metro has a planned strike this Friday. Plan extra buffer time.",
    timestamp: minutesAgo(5),
    isSystemAlert: true,
  },
];

export const MOCK_COMMUNITY_MESSAGES: CommunityMessage[] = MOCK_MESSAGES;

export function getGroupById(id: string): CommunityGroup | undefined {
  return GROUPS.find((g) => g.id === id);
}

export function getChannel(group: CommunityGroup, channelId: string): CommunityChannel | undefined {
  return group.channels.find((c) => c.id === channelId);
}
