# Travel Marga — Collaborative Travel Super-App & Real-Time Planning Platform

[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-06B6D4?logo=tailwindcss)](https://tailwindcss.com/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110-009688?logo=fastapi)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis)](https://redis.io/)
[![Build](https://img.shields.io/badge/build-passing-brightgreen)](https://github.com/travel-marga/travel-marga)
[![TypeScript](https://img.shields.io/badge/tsc-0%20errors-blue)](https://github.com/travel-marga/travel-marga)

---

## 🎯 Core Architectural Philosophy

### Minimal Trip Creation with Progressive Disclosure
Travel Marga keeps the **initial trip creation flow deliberately minimal** — just title, destination, dates, and budget. All 20+ specialized modules (visas, pricing, chat, safety, quests, carbon tracking, etc.) are distributed across **global pages**, **in-trip workspace tabs**, and **contextual drawers/modals**. This prevents cognitive overload while ensuring power features are one click away.

### Offline-First Architecture
Universal mock fallbacks in `src/lib/mock-data.ts` ensure the app runs cleanly without backend downtime. Every API call has a typed mock equivalent, enabling:
- Instant local development (`npm run dev` works without backend)
- Storybook/visual regression testing with realistic data
- Graceful degradation when network fails
- Zero-config CI/CD preview deployments

- **📴 Offline Zero-Signal Survival Pack Exporter** — one click downloads a single, self-contained `.html` file (`{trip-slug}-offline-survival-pack.html`) with **zero external network dependencies** (all CSS + lightweight vanilla JS inlined; no external fonts/CDNs/images). It opens in <50ms in any phone browser in **Airplane Mode / Zero Signal** and bundles the trip overview + approved co-traveler roster, destination-aware tap-to-call emergency helplines, the active pinned meetup spot, full-screen high-contrast "Show Cab Driver" cards, the complete day-by-day itinerary (priority badges, coordinates, notes, offline day-filter tabs, and a Print / Save Pocket Wallet Card button), and a packing & group-gear snapshot. **Zero database migrations** — assembled entirely from existing tables (`GET /api/v1/trips/{trip_id}/survival-pack`, members only).

### Feature Distribution Map
| Layer | Location | Examples |
|-------|----------|----------|
| **Global Tools** | `/dashboard`, `/visa-checker`, `/watchlist`, `/marketplace`, `/profile`, `/buddies` | Visa Radar, Price Watcher, Creator Marketplace, Digital Passport, Travel Buddies |
| **In-Trip Workspace** | `/trips/[id]` tabs | Itinerary, Journal, Finances, Bookings, Group Chat, Copilot AI, Group Match, Quests, Photos, Cab Pooling, Carbon Footprint, plus 12 advanced travel features (Group Kitty, Tipping Calculator, VAT Refund Tracker, Micro-weather, Transit Optimizer, Crowd Radar, Jet Lag Planner, Medicine Finder, Accessibility Auditor, Postcard Dispatcher, Group Polls/Roulette, Food Decoder) |
| **Contextual Modals** | Triggered from headers/tabs | Smart Packing, Delay Cascade, Audio Guide, Offline Pocket Guide, Safety Shield, Join Requests, Verification |

---

### 🔌 WebSocket Real-Time Gateway

Travel Marga includes a production-grade WebSocket gateway that powers live collaboration across all clients viewing the same trip:

| Feature | Description |
|---------|-------------|
| **Live Presence & Heartbeats** | Active collaborator avatars appear in real-time on `/trips/[id]` with pulsing "live" indicators. Connections that miss heartbeats for 30s are automatically cleaned up. |
| **Instant Group Chat & Typing** | Chat messages sync instantly across browser windows. "User is typing..." indicators appear with a 2-second debounce. |
| **Trip Join Request Notifications** | When a traveler requests to join a trip, the host receives an immediate in-app notification banner without page refresh. |
| **Resilient Fallback** | If the WebSocket server is down or Redis is absent, the frontend gracefully falls back to local optimistic state — no uncaught errors, no broken UI. |
| **Dual-Mode Broadcast** | Redis Pub/Sub fans out events across multiple backend instances when `REDIS_URL` is set; in-memory broadcasting is used for local development. |
| **Connection Resilience** | Client implements 20s heartbeat pings and exponential backoff auto-reconnect (1s → 2s → 5s → 10s max). |

**Backend route**: `WS /api/v1/ws/trips/{trip_id}`  
**Backend modules**: `app/core/websocket_manager.py`, `app/api/v1/websocket.py`  
**Frontend modules**: `src/lib/websocket-client.ts`, `src/hooks/use-trip-socket.ts`

---

## 🚀 Complete Feature Catalog

### 🌍 Standalone Global Tools

#### 1. Visa & Entry Requirement Radar (`/visa-checker`)
- **Passport-to-destination rules** for 190+ countries
- **Visa types**: visa-free, eVisa, visa-on-arrival, embassy
- **Stay limits**, validity rules, official portal links
- **Mandatory checklist** per corridor (return ticket, insurance, funds proof)
- **Source**: IATA Timatic, government immigration portals

#### 2. Price Drop Watcher (`/watchlist`)
- **Route tracking** for flights & hotels with target prices
- **Historical sparklines** (30-day price history)
- **Trend detection**: drop / rise / stable with AI booking advice
- **Push/email alerts** when price crosses threshold
- **Multi-currency** support with live FX rates

#### 3. Creator Marketplace (`/marketplace`)
- **Community itineraries** with cover images, highlights, tags
- **1-click forking** → copies to your dashboard as editable trip
- **Creator tipping** (UPI / Stripe) with revenue split
- **Social signals**: likes, forks, creator verification badges
- **SEO-friendly** public pages for each itinerary

#### 4. Traveler Passport & Gear Locker (`/profile`)
- **Digital passport**: countries visited, badges, trust score
- **Badges**: Monsoon Nomad, High Altitude Trekker, Foodie Trailblazer, Solo Explorer, Verified Traveler
- **Gear Locker**: itemized packing inventory with weights
- **7 kg cabin allowance** calculator with overweight warnings
- **Category tags**: Electronics, Apparel, Medical, Essentials

#### 5. Post-Trip Wrapped (`/trips/[id]/wrapped`)
- **Instagram-style animated story** (auto-play, swipeable)
- **Stats cards**: days, activities, spend, top category, traveler vibe
- **Memorable moments** carousel with photos
- **Downloadable summary card** (PNG, 1080×1920) for social sharing
- **Travelogue AI summary** generated from itinerary + journal + photos

#### 6. Travel Buddies & Open Trips (`/buddies`)
- **Solo traveler matching** with advanced filters:
  - **Gender preference**: All / Women-Only / Men-Only / Couples / Verified-Only
  - **Verification filter**: Gov ID checked travelers only
  - **Language filter**: English, Hindi, Japanese, Spanish, French, German, Chinese, Portuguese, Arabic, Russian
- **Trip cards** showing: host profile with badge, destination, dates, member count/spots left, gender specification badges (🌸 Women-Only, 🛡️ Verified IDs Only)
- **Join request flow**: intro note + profile verification before submit

---

### 🧭 In-Trip Workspace Suite (`/trips/[id]`)

| Tab | Component | Key Features |
|-----|-----------|--------------|
| **Itinerary & Map** | `ItineraryTimeline`, `InteractiveMap` | Day-by-day activities, drag-reorder, map clustering, weather overlay, conflict detection |
| **Journal** | `JournalTimeline` | Collaborative daily notes, photo attachments, reactions, export to PDF |
| **Finances & UPI** | `SettlementPanel` | Multi-currency expenses, UPI deep-links, optimal settlement graph, per-category breakdown |
| **Bookings & PNR** | `BookingVault` | Flight/train/hotel/attraction tickets, QR codes, high-contrast boarding passes |
| **Group Chat** | `GroupChat` | Real-time messages, **live translation** (10 languages), inline join approvals, reply threads |
| **Copilot AI** | `CopilotDrawer` | Natural language trip edits, route optimization, weather swaps, activity suggestions |
| **Group Match** | `SwipeMatcher` | Tinder-style activity voting, group consensus celebrations, preference learning |
| **Travel Quests** | `TravelQuests` | Photo scavenger hunts, leaderboard, points, verification photos, completion badges |
| **Photo Cloud** | `PhotoCloud` | EXIF-linked, activity-sorted group library, likes, captions, download ZIP |
| **Cab Pooling** | `CabPooler` | Multi-cab occupant assignment, per-cab fare split, UPI settlement per vehicle |
| **Carbon Footprint** | `EcoFootprint` | Flight/ground CO₂ calculator, savings vs car, verified offset links (Gold Standard, Verra) |
| **Itinerary — Micro-weather** | `MicroWeather` | Hourly timeline banner, rain probability, glowing golden-hour photography slots |
| **Itinerary — Transit Optimizer** | `TransitOptimizer` | Single-ticket vs day-pass cost comparison, savings recommendation pill |
| **Itinerary — Crowd Radar** | `CrowdRadar` (badge) | Quiet/Moderate/Peak indicators, best arrival window, hidden-gem alternative |
| **Finances — Group Kitty** | `GroupKitty` | Shared pool, contribution tracker w/ Mark Paid, log shared spend, end-of-trip refund split |
| **Finances — Tipping Calculator** | `TippingCalculator` | Bill + country selector, tip chips, per-person split, cultural etiquette card |
| **Finances — VAT Refund Tracker** | `TaxRefundTracker` | Spend progress bar, receipt checklist w/ customs-stamp status, airport guide |
| **Safety — Medicine Finder** | `MedicineFinder` | Generic + local brand name + foreign script, "Show Pharmacist" flashcard |
| **Safety — Jet Lag Planner** | `JetlagPlanner` | Time-zone delta banner, 3-day sleep/sunlight/caffeine protocol |
| **Safety — Accessibility Auditor** | `AccessibilityAuditor` | Wheelchair/elevator/cobblestone/stroller tags, mobility route filter |
| **Chat — Group Polls** | `GroupPolls` | 60-second polls, live vote counts, "Spin the Wheel" roulette decider |
| **Workspace — Postcard Dispatcher** | `PostcardCreator` | 3D flip card from PhotoCloud, printable download, digital send |
| **Workspace — Food Decoder** | `FoodDecoder` | Dish lookup, ingredients, veg/halal status, allergen warnings, localized allergy card |
| **Workspace — Daily Route Map** | `RouteMap` | SVG schematic or Mapbox GL route visualization with waypoints, legs, and daily segments |
| **Profile — Profile & Security Hub** | `ProfilePage` | Profile tabs: Profile & Privacy, Dietary & Allergens, Trusted Circle, Medical ID & Document Vault |
| **Security — 2FA & Settings** | `SecurityPage` | 2FA toggle/setup, passkeys, active sessions, revoke-all, audit feed |
| **Community — Discord-Style Hub** | `CommunityPage` | 3-col layout: servers/groups, channels, messages; trip-drop embeds, join requests, host accept/decline, create group, publish trip |

#### Contextual Modals & Drawers
| Trigger | Component | Purpose |
|---------|-----------|---------|
| Header → Safety | `SafetyDrawer` | Emergency dialers (112, local), GPS broadcast, translated allergy cards, hospital/embassy directory |
| Header → Pocket Guide | `OfflineGuideModal` | Print-optimized 2-page foldout: local script addresses, emergency phrases, maps |
| Header → Offline Pack | `Offline Survival Pack` exporter | One-click download of a single self-contained `.html` (`{trip-slug}-offline-survival-pack.html`) with **zero external dependencies** (all CSS + vanilla JS inlined, no CDNs/fonts) — opens in Airplane Mode with the trip overview, co-traveler roster, tap-to-call emergency helplines, pinned meetup spot, full-screen high-contrast "Show Cab Driver" cards, day-by-day itinerary with priority badges + offline day tabs, and a packing/gear snapshot |
| Header → Activity Log | `AuditFeedModal` | Full audit trail: edits, votes, expense adds, member joins |
| Itinerary → Delay | `DelayCascadeModal` | Transport delay auto-rebalancer: missed/delayed/OK conflicts + suggested plan |
| Map → Audio Guide | `AudioGuide` | Web Speech API hands-free sightseeing narration, offline cache |
| Packing FAB | `SmartPackingModal` | AI-generated packing list by weather, activities, duration |
| Quests FAB | `TravelQuests` | Create custom photo quests, assign points |
| Chat tab | `JoinRequestsModal` | Host approval queue with applicant cards (ID badge, trust score, languages, bio) |
| Header utility bar | `GroupKitty` + `TippingCalculator` | Shared wallet pool, contribution tracker, tip/etiquette calculator |
| Header utility bar | `FoodDecoder` | Floating food & allergen scanner, localized allergy card |
| Header utility bar | `PostcardCreator` | 3D flip postcard from PhotoCloud, downloadable printable card |

---

## 🔐 27-Point SaaS Security Hardening Standard

Travel Marga implements a **defense-in-depth** security model across frontend, backend, and infrastructure:

| # | Control | Implementation |
|---|---------|----------------|
| 1 | **Route Middleware** | `src/middleware.ts` — auth guard, role checks, rate limiting per IP |
| 2 | **HttpOnly Secure Cookies** | JWT access/refresh tokens in `SameSite=Strict`, `Secure`, `HttpOnly` cookies |
| 3 | **RBAC (Role-Based Access Control)** | `owner` \| `editor` \| `viewer` per trip; enforced in API & UI (`RoleGate`) |
| 4 | **Input Sanitization** | Zod schemas on all API routes; DOMPurify on user-generated HTML |
| 5 | **HSTS & CSP** | `Strict-Transport-Security: max-age=31536000`; CSP with nonce-based scripts |
| 6 | **Rate Limiting** | Redis-backed sliding window: 100 req/min auth, 30 req/min write |
| 7 | **SQL Parameterization** | SQLAlchemy ORM only — zero raw SQL; prevents injection |
| 8 | **CORS Policy** | Exact origin allowlist; no wildcard; credentials: true |
| 9 | **CSRF Protection** | Double-submit cookie pattern on mutating endpoints |
| 10 | **Password Hashing** | Argon2id (memory-hard) via `passlib`; min 12 chars, breach check |
| 11 | **MFA Support** | TOTP (RFC 6238) with backup codes; enforced for owners |
| 12 | **Session Management** | Short-lived access tokens (15 min); rotation on refresh; revoke on logout |
| 13 | **Audit Logging** | Immutable append-only log (PostgreSQL) for all mutating actions |
| 14 | **PII Encryption** | AES-256-GCM at rest for passport scans, medical data, emergency contacts |
| 15 | **Secrets Management** | HashiCorp Vault / AWS Secrets Manager; zero secrets in code/repo |
| 16 | **Dependency Scanning** | `npm audit` + `pip-audit` in CI; Dependabot auto-PRs for CVEs |
| 17 | **Container Hardening** | Distroless base images; non-root user; read-only rootfs; no shell |
| 18 | **Network Segmentation** | Private subnets for DB/Redis; ALB → ECS Fargate; VPC endpoints |
| 19 | **WAF Rules** | AWS WAF managed rules + custom: SQLi, XSS, bot detection, geo-block |
| 20 | **DDoS Protection** | AWS Shield Standard + Cloudflare rate limits on edge |
| 21 | **Backup & PITR** | Daily PG snapshots + WAL archiving; 35-day point-in-time recovery |
| 22 | **Incident Response** | Runbooks for: credential leak, data breach, service outage; 15-min SLA |
| 23 | **Privacy by Design** | GDPR Art. 25: data minimization, purpose limitation, auto-delete after trip + 90 days |
| 24 | **Accessibility (WCAG 2.1 AA)** | Semantic HTML, focus management, ARIA labels, contrast ratios, keyboard nav |
| 25 | **Content Security** | `X-Content-Type-Options: nosniff`; `X-Frame-Options: DENY`; `Referrer-Policy: strict-origin` |
| 26 | **API Versioning** | URL versioning (`/api/v1/`); deprecation headers; 12-month support window |
| 27 | **Security Headers** | `Permissions-Policy: camera=(), microphone=(), geolocation=(self)` |

---

## 🛠 Local Setup & Development Guide

### Prerequisites
- **Node.js 18+** (LTS recommended)
- **Python 3.11+**
- **PostgreSQL 16+**
- **Redis 7+**
- **pnpm** (or npm/yarn)

### Frontend Setup
```bash
cd frontend
pnpm install          # or npm install
cp .env.example .env.local
# Edit .env.local with your API URL
pnpm run dev          # Starts on http://localhost:3000
```

### Backend Setup
```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with DATABASE_URL, REDIS_URL, SECRET_KEY, etc.
alembic upgrade head  # Run migrations
uvicorn app.main:app --reload --port 8000
```

### Verification Commands
```bash
# Frontend type-check (must pass with 0 errors)
cd frontend && npx tsc --noEmit

# Frontend production build (must compile all routes)
cd frontend && pnpm run build

# Backend tests
cd backend && pytest -v

# Full stack integration test
cd frontend && pnpm run test:e2e
```

### Environment Variables

Copy `.env.example` → `.env.local` (frontend) and `.env.example` → `.env` (backend), then fill in your keys.

**Frontend (`frontend/.env.local`)** — `NEXT_PUBLIC_*` prefix (browser-safe):
| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_APP_URL` | Public frontend URL |
| `NEXT_PUBLIC_BACKEND_URL` | Backend API base URL |
| `NEXT_PUBLIC_WS_URL` | WebSocket gateway URL (e.g. `ws://localhost:8000/api/v1/ws`) |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | Mapbox GL access token (enables Route Map; SVG fallback when absent) |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Maps/Places API key |
| `NEXT_PUBLIC_WEATHER_API_KEY` | WeatherAPI.com key (micro-weather; mock fallback when absent) |
| `NEXT_PUBLIC_WEATHER_API_PROVIDER` | `weatherapi` (default) or `openweather` |
| `NEXT_PUBLIC_EXCHANGE_RATE_API_KEY` | ExchangeRate-API key (currency conversion; static fallback when absent) |
| `NEXT_PUBLIC_DEEPL_API_KEY` | DeepL API key (chat translation; mock fallback when absent) |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name (photo/media uploads) |
| `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Cloudinary unsigned upload preset |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe publishable key (creator tipping) |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Razorpay key ID (UPI/card payments) |

**Backend (`backend/.env`)** — server-side only:
| Variable | Purpose |
|----------|---------|
| `ENVIRONMENT` / `DEBUG` | App mode |
| `SECRET_KEY` | JWT signing secret |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string (enables WebSocket pub/sub fan-out across instances; in-memory fallback when absent) |
| `CORS_ORIGINS` | Allowed frontend origins |
| `ANTHROPIC_API_KEY` / `OPENAPIC_API_KEY` | LLM provider keys (Copilot AI) |
| `AMADEUS_API_KEY` / `AMADEUS_API_SECRET` | Amadeus travel API |
| `AVIATIONSTACK_API_KEY` | Flight data API |
| `OCR_SPACE_API_KEY` | Receipt/document OCR |
| `RESEND_API_KEY` | Transactional email |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_PHONE_NUMBER` | SMS |
| `STRIPE_SECRET_KEY` / `RAZORPAY_KEY_SECRET` | Payment processing (server-side) |

### Expected Build Output
```
Route (app)                                 Size     First Load JS
├ ○ /                                       2.1 kB   102 kB
├ ○ /login                                  1.8 kB   98 kB
├ ○ /register                               1.9 kB   99 kB
├ ○ /dashboard                              4.2 kB   145 kB
├ ○ /visa-checker                           3.8 kB   138 kB
├ ○ /watchlist                              3.5 kB   132 kB
├ ○ /marketplace                            3.9 kB   140 kB
├ ○ /profile                                3.1 kB   128 kB
├ ○ /buddies                                4.5 kB   152 kB
├ ○ /compare                                2.7 kB   115 kB
├ ○ /templates                              2.3 kB   108 kB
└ ○ /trips/[id]                             8.9 kB   285 kB
└ ○ /trips/[id]/wrapped                     3.4 kB   135 kB
+ 14 static pages (JSON, sitemap, etc.)

✓ Compiled successfully in 23.4s
✓ 0 TypeScript errors
✓ 0 ESLint warnings
```

---

## 📁 Project Structure

```
travel-marga/
├── frontend/                    # Next.js 15 App Router
│   ├── src/
│   │   ├── app/                 # Route segments
│   │   │   ├── buddies/         # Travel Buddies explorer
│   │   │   ├── dashboard/       # User dashboard
│   │   │   ├── marketplace/     # Creator marketplace
│   │   │   ├── profile/         # Digital passport
│   │   │   ├── trips/[id]/      # In-trip workspace
│   │   │   │   └── wrapped/     # Post-trip story
│   │   │   ├── visa-checker/    # Visa radar
│   │   │   └── watchlist/       # Price drop watcher
│   │   ├── components/
│   │   │   ├── layout/          # Navbar, footer
│   │   │   ├── profile/         # VerificationModal
│   │   │   ├── ui/              # Primitive components (Button, Avatar, Badge, Card, Tabs)
│   │   │   └── workspace/       # In-trip feature components
│   │   ├── hooks/               # Custom React hooks
│   │   │   ├── use-trip-socket.ts (NEW)
│   │   │   └── use-trip-presence.ts
│   │   ├── lib/                 # API client, mock data, store, auth
│   │   │   ├── services/        # Resilient service adapters: weather, currency, translation, upload (NEW)
│   │   │   ├── websocket-client.ts (NEW)
│   │   │   ├── mock-profile-security.ts (NEW)
│   │   │   ├── mock-community-data.ts (NEW)
│   │   │   └── mock-route-data.ts (NEW)
│   │   ├── types/               # TypeScript interfaces
│   │   │   ├── api.ts           # Backend API types
│   │   │   ├── features.ts      # Feature-specific types
│   │   │   ├── profile-security.ts (NEW)
│   │   │   ├── community.ts (NEW)
│   │   │   ├── route-map.ts (NEW)
│   │   │   └── social.ts        # Social/identity types (NEW)
│   │   └── i18n/                # Internationalization config
│   ├── .env.example             # Frontend env vars template (NEW)
│   ├── .env.local               # Local frontend env vars (gitignored)
│   ├── package.json
│   ├── tsconfig.json
│   └── tailwind.config.ts
├── backend/                     # FastAPI + SQLAlchemy
│   ├── app/
│   │   ├── api/
│   │   │   ├── v1/
│   │   │   │   └── websocket.py (NEW)
│   │   │   └── __init__.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   └── websocket_manager.py (NEW)
│   │   ├── models/              # SQLAlchemy models
│   │   ├── schemas/             # Pydantic schemas
│   │   └── services/            # Business logic
│   ├── alembic/                 # Migrations
│   ├── requirements.txt
│   └── pyproject.toml
├── docker-compose.yml           # Local stack (Postgres, Redis, MinIO)
└── README.md
```

---

## 🧪 Testing Strategy

| Layer | Tool | Coverage Target |
|-------|------|-----------------|
| Unit (TS) | Vitest | 80%+ |
| Unit (Python) | pytest | 85%+ |
| Integration | Playwright | Critical paths |
| Visual | Storybook + Chromatic | All UI components |
| Contract | Pact | API consumer/provider |
| Load | k6 | 1000 VUs, p95 < 500ms |

---

## 🚀 Deployment

| Environment | Platform | Trigger |
|-------------|----------|---------|
| Preview | Vercel (FE) / Render (BE) | Every PR |
| Staging | AWS ECS (Blue/Green) | Main branch |
| Production | AWS ECS + CloudFront | Tagged release (`v*`) |

**Rollback**: `git revert` + re-tag → auto-deploy in < 3 min

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.

---

## 🤝 Contributing

1. Fork the repo
2. Create a feature branch (`git checkout -b feat/amazing-feature`)
3. Run `npx tsc --noEmit && npm run build` locally
4. Commit with conventional commits (`feat:`, `fix:`, `docs:`)
5. Open a PR with description + screenshots

---

**Built with ❤️ by the Travel Marga team** — making group travel effortless, safe, and memorable.