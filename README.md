# BranchConnect – Distributed Office Communication & Smart Office System

**BranchConnect** is a distributed multi-branch office communication, smart office monitoring, and resource management platform built for **EXCEPTIONS 2026 – Path 2 (Checkpoints 1 & 2)**.

Designed with a **Futuristic Smart Office Command Center** UI (dark midnight navy glassmorphism, 3D perspective KPI cards, SVG radial telemetry gauges, and responsive layouts), BranchConnect connects multiple office branches in real time using Firebase Firestore while automating office environmental monitoring and inter-branch resource allocation.

---

## Core Capabilities

### Checkpoint 1 — Distributed Branch Network & Real-Time Communication
- **Shared Branch Registry (`branches/{branchId}`)**:
  - Automatically seeds initial branches (`BLR-01` Bengaluru HQ, `MUM-01` Mumbai Branch, `DEL-01` Delhi Branch) idempotently when authenticated.
  - Supports registering new branches directly from the UI with collision-free, deterministic city-prefix IDs (`XXX-##`) generated inside a Firestore transaction (`branchCounters/{prefix}`).
- **Multi-Tab Branch Identity**:
  - Each browser tab stores its selected branch identity independently in `sessionStorage`, allowing two or more branches (e.g., Bengaluru and Mumbai) to operate simultaneously side by side in separate tabs.
- **Real-Time Branch-to-Branch Messaging (`messages/{messageId}`)**:
  - Uses **two separate Firestore `onSnapshot` listeners** (`recipientBranchId == selectedBranchId` and `senderBranchId == selectedBranchId`), merged and deduplicated by `messageId` in chronological order, with automatic cleanup on branch switch or unmount.
  - Includes a composite-index fallback listener mode if Firestore composite indexes are still building or undeployed.
- **Non-Regressing Message Delivery Lifecycle**:
  - Transitions strictly forward: `sent` → `delivered` (when received by the active recipient listener) → `read` (observed via `IntersectionObserver` when visible on the recipient screen).
- **Live Branch Connectivity**:
  - Updates `lastSeen` timestamps on branch selection and periodic heartbeats to derive real `Online` / `Offline` status without fabricated connectivity states.

### Checkpoint 2 — The Smart Office (Monitoring, Resources & Unified Alerts)
- **Smart Office Monitoring**:
  - Tracks **Temperature (°C)**, **Humidity (%)**, **Room Occupancy (people)**, and **Electricity Consumption (kWh)** across branches.
  - Renders 3D SVG circular gauges, multi-point trend charts, configurable warning/critical thresholds, simulation controls, and deduplicated threshold breach alerts with clean auto-recovery.
- **Smart Office Resource Management**:
  - Full inventory management (`Add`, `Edit`, `Search`, `Filter`, `Sort`) with enforced `Available = Total − Allocated` calculations and visual stock-health bars.
  - Automated **Low-Stock Alerts** when `Available <= Minimum Threshold` (deduplicated per unresolved item).
  - **Inter-Branch Resource Transfer Workflow** (`Pending` → `Approved` → `Completed` / `Rejected`) with a 3-step visual transfer timeline, cross-branch stock checks, atomic stock updates upon completion, and an audit **Resource Transaction History**.
- **Unified Smart Office Alert Center**:
  - Aggregates alerts across **Monitoring Threshold**, **High Electricity**, **Room Occupancy**, **Low Stock**, and **Resource Transfer** with branch scoping, category/severity filters, and bulk acknowledgment.

> **Data Persistence Transparency:** Branch management, connectivity heartbeats, inter-branch messaging, and message/SDG communication analytics persist live in **Firebase Firestore**. Smart Office sensor simulation and Resource Management inventory operate on clearly labeled **in-memory demo/simulation state** for instant interactive evaluation without requiring hardware IoT sensors.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`), custom CSS 3D perspective & glassmorphism utilities (`src/index.css`)
- **Icons:** Lucide React
- **Backend / Real-Time Data:** Firebase Authentication (Google Sign-In) & Cloud Firestore (`firebase` v13)
- **Testing:** Node.js native test runner via `tsx` (`tests/checkpoint2Integration.test.ts`)

---

## Firestore Data Model & Composite Indexes

### Collections
- `branches/{branchId}` — `branchId`, `name`, `city`, `status` (`"active"`), `createdAt`, `lastSeen`, `createdBy`
- `branchCounters/{prefix}` — atomic sequence counters for deterministic ID generation
- `messages/{messageId}` — `messageId`, `senderBranchId`, `recipientBranchId`, `content`, `timestamp`, `deliveryStatus` (`sent` | `delivered` | `read`), `createdBy`
- `system/initialSeed` — idempotent seed marker

### Composite Indexes (`firestore.indexes.json`)
| Collection Group | Query Scope | Fields & Sort Order |
| --- | --- | --- |
| `messages` | `COLLECTION` | `recipientBranchId` (`ASCENDING`), `timestamp` (`DESCENDING`) |
| `messages` | `COLLECTION` | `senderBranchId` (`ASCENDING`), `timestamp` (`DESCENDING`) |

Security rules are defined in `firestore.rules` and schema metadata in `firebase-blueprint.json`.

---

## Local Setup & Commands

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (or use the included `firebase-applet-config.json` when running inside the provisioned project) and populate your Firebase web credentials:

```env
VITE_FIREBASE_API_KEY="YOUR_FIREBASE_API_KEY"
VITE_FIREBASE_AUTH_DOMAIN="YOUR_FIREBASE_AUTH_DOMAIN"
VITE_FIREBASE_PROJECT_ID="YOUR_FIREBASE_PROJECT_ID"
VITE_FIREBASE_STORAGE_BUCKET="YOUR_FIREBASE_STORAGE_BUCKET"
VITE_FIREBASE_MESSAGING_SENDER_ID="YOUR_FIREBASE_MESSAGING_SENDER_ID"
VITE_FIREBASE_APP_ID="YOUR_FIREBASE_APP_ID"
VITE_FIREBASE_DATABASE_ID="YOUR_FIRESTORE_DATABASE_ID"
```

### 3. Run Development Server
```bash
npm run dev
```
Runs Vite on `http://localhost:3000`.

### 4. Type-Check, Build & Run Integration Tests
```bash
# TypeScript type check
npm run lint

# Production build
npm run build

# Checkpoint 1 & 2 integration test suite
npx tsx --test tests/checkpoint2Integration.test.ts
```

---

## Project Structure

```text
├── firestore.indexes.json        # Composite indexes for real-time message listeners
├── firestore.rules               # Firestore security rules
├── firebase-blueprint.json       # Database schema blueprint
├── index.html                    # HTML entry point
├── package.json                  # Dependencies and npm scripts
├── tests/
│   └── checkpoint2Integration.test.ts  # Checkpoint 1 & 2 scenario tests
└── src/
    ├── App.tsx                   # Application shell, auth gate & route state
    ├── index.css                 # Command Center 3D & glassmorphism theme
    ├── firebase/config.ts        # Firebase app, auth & Firestore initialization
    ├── hooks/                    # Real-time messaging, monitoring & resource hooks
    ├── services/                 # Firestore, tab session, monitoring, resource & alert services
    ├── pages/                    # Overview, Messages, Branches, Monitoring, Resources, Alerts, Analytics
    ├── components/               # 3D gauges, trend charts, glass chat, forms & modals
    ├── types/                    # TypeScript interfaces & schema limits
    └── utils/                    # Connectivity & timestamp formatting helpers
```
