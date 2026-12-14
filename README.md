# Craigslist Upgrade

A community-focused online marketplace for discovering and managing local listings in **Naga City and nearby municipalities in Camarines Sur, Philippines**.

<p>
  <a href="https://craigslist-upgrade.vercel.app"><strong>Open the live application</strong></a>
  &nbsp;·&nbsp;
  <a href="https://craigslist-upgrade-api.onrender.com/up">Backend health check</a>
</p>

Craigslist Upgrade is an academic project by **KULATOGS (BSCS 3-2, Sorsogon State University)**. It is an independent project and is not affiliated with Craigslist, Inc.

## Overview

Craigslist Upgrade provides a local marketplace where visitors can browse listings and registered sellers can create and manage their own listings. The application combines a Next.js frontend with a Laravel API and a relational database. It also includes **BiliBuddy**, an AI-powered marketplace assistant that helps buyers describe what they are looking for in natural language.

The supported service area covers seven local government units in Camarines Sur:

- Naga City
- Camaligan
- Canaman
- Magarao
- Calabanga
- Milaor
- Pili

## Features

### Buyer experience

- Browse public listings and listing details.
- Explore hierarchical product categories.
- Search and filter by keyword, category, municipality, price range, and price type.
- Sort and navigate paginated listing results.
- Use **BiliBuddy** to describe a desired item, location, or budget in natural language and refine a search through follow-up prompts.
- See whether a listing is active or sold where status is presented.

BiliBuddy sends requests to the marketplace backend. Its listing results are grounded in marketplace records; it does not create listings or independently verify a seller's inventory.

### Seller experience

- Register and sign in using cookie-based Laravel Sanctum SPA authentication.
- Create draft listings and edit listings they own.
- Upload and manage listing photos, including setting a primary image and changing image order.
- Publish eligible drafts and mark active listings as sold.
- Soft-delete owned listings.

Listing image rules: JPEG, JPG, PNG, and WebP; maximum **5 MB per image** and **8 images per listing**.

### Current scope

Buyer-to-seller communication takes place outside the application. Built-in buyer/seller messaging and a separate administrator dashboard are not part of the current application scope.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS |
| Backend API | Laravel 13, PHP 8.3+ |
| Authentication | Laravel Sanctum, cookie-based SPA authentication |
| Production database | TiDB Cloud |
| Listing image storage | Cloudinary (configurable; local/public and S3-compatible disks are also supported) |
| Frontend hosting | Vercel |
| Backend hosting | Render |

## System architecture

```mermaid
flowchart TD
    A[Buyer or Seller Browser] --> B[Next.js Frontend on Vercel]
    B -->|Same-origin API and Sanctum requests| C[Laravel API on Render]
    C --> D[(TiDB Cloud Database)]
    C --> E[Cloudinary Image Storage]
    B -->|BiliBuddy chat request| C
    C --> F[Configured AI Provider]
```

The frontend communicates with the Laravel backend through the configured API proxy. In production, same-origin proxying is used for the cookie-based Sanctum authentication flow.

## Repository structure

```text
craigslist-upgrade/
├── backend/     # Laravel API, database configuration, migrations, seeders, and tests
└── frontend/    # Next.js application and UI components
```

## Local development setup

### Prerequisites

- PHP 8.3 or later
- Composer
- Node.js and npm
- SQLite support for PHP (the supplied backend example environment defaults to SQLite)

### 1. Set up the backend

From the repository root, open a PowerShell terminal and run:

```powershell
Set-Location backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
composer install
if (!(Test-Path database/database.sqlite)) { New-Item -ItemType File database/database.sqlite | Out-Null }
php artisan key:generate
php artisan migrate
php artisan db:seed --class=CategorySeeder
php artisan storage:link
php artisan serve
```

The Laravel API will be available at `http://localhost:8000`.

The supplied `backend/.env.example` uses SQLite for a basic local setup. The location catalogue is maintained in `backend/config/marketplace_locations.php`; it is not populated by the category seeder. The `storage:link` command is useful when using the local public-disk image storage.

### 2. Set up the frontend

Open a second PowerShell terminal from the repository root and run:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

During local development, the frontend defaults to the Laravel API at `http://localhost:8000/api/v1`. If you set `NEXT_PUBLIC_API_URL` yourself, use an absolute local API base URL.

### 3. Configure optional services

**BiliBuddy:** Configure the assistant provider in `backend/.env` using the settings documented in `backend/config/assistant.php` and `backend/.env.example`:

- `ASSISTANT_ENABLED`
- `ASSISTANT_PROVIDER`
- `ASSISTANT_AI_BASE_URL`
- `ASSISTANT_AI_API_KEY`
- `ASSISTANT_AI_MODEL`
- `ASSISTANT_AI_TIMEOUT`
- `ASSISTANT_RATE_LIMIT`
- `ASSISTANT_SOLD_RECOMMENDATION_LIMIT`

The default provider is OpenAI-compatible. Use a valid key and model supported by your chosen provider.

**Cloudinary image storage:** To use Cloudinary for listing images locally, configure `LISTING_IMAGES_DISK=cloudinary` and set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `backend/.env`. Without that setting, listing images use the configured local/public disk by default.

For local cookie-based authentication, configure Laravel CORS to allow credentialed requests from `http://localhost:3000` and include the local frontend host and port in Sanctum's stateful domains.

Never commit `.env`, `.env.local`, API keys, database passwords, session secrets, or other credentials.

## API overview

The versioned API uses the `/api/v1` prefix.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/v1/categories` | Retrieve active categories |
| `GET` | `/api/v1/listings` | Browse and filter public listings |
| `GET` | `/api/v1/listings/{listing}` | Retrieve a public listing |
| `GET` | `/api/v1/locations` | Retrieve supported municipalities and barangays |
| `POST` | `/api/v1/assistant/chat` | Send a message to BiliBuddy |
| `POST` | `/api/v1/auth/register` | Register an account |
| `POST` | `/api/v1/auth/login` | Sign in |
| `POST` | `/api/v1/auth/logout` | Sign out (authenticated) |
| `GET` | `/api/v1/auth/user` | Retrieve the authenticated user (authenticated) |

Seller listing-management endpoints require an authenticated Sanctum session:

- `GET /api/v1/seller/listings`
- `POST /api/v1/seller/listings`
- `GET /api/v1/seller/listings/{listing}`
- `PATCH /api/v1/seller/listings/{listing}`
- `DELETE /api/v1/seller/listings/{listing}`
- `POST /api/v1/seller/listings/{listing}/publish`
- `POST /api/v1/seller/listings/{listing}/mark-sold`
- `POST /api/v1/seller/listings/{listing}/images`
- `DELETE /api/v1/seller/listings/{listing}/images/{image}`
- `POST /api/v1/seller/listings/{listing}/images/{image}/primary`
- `PATCH /api/v1/seller/listings/{listing}/images/reorder`

## Deployment

| Component | Service |
|---|---|
| Web application | [Vercel](https://vercel.com/) |
| Laravel API | [Render](https://render.com/) |
| Production database | TiDB Cloud |
| Listing image storage | Cloudinary |

**Production URLs:**

- Frontend: [https://craigslist-upgrade.vercel.app](https://craigslist-upgrade.vercel.app)
- Backend health check: [https://craigslist-upgrade-api.onrender.com/up](https://craigslist-upgrade-api.onrender.com/up)

The frontend production environment uses `NEXT_PUBLIC_API_URL=/api/v1` and `MARKETPLACE_API_PROXY_ORIGIN` set to the backend origin. The backend must allow the exact production frontend hostname in its Sanctum stateful-domain and CORS configuration. Configure environment variables through the hosting dashboards; do not store production secrets in Git.

Preview deployment URLs identify individual test builds. Use the Production URL above as the public project link.

## Running checks

### Backend

```powershell
Set-Location backend
php artisan test
```

### Frontend

```powershell
Set-Location frontend
npm run lint
npx tsc --noEmit
npm run build
```

## Project team

**KULATOGS — BSCS 3-2, Sorsogon State University**

| Member | Project responsibility |
|---|---|
| Karl Abraham M. Saboco | Backend Developer; deployment and production configuration |
| Gian Fortes Reyes | Frontend Developer |
| Bryan Aaron Gurimbao Mendones | User Acceptance Testing (UAT) |
| Guan Andrie Gestiada | User Acceptance Testing (UAT) |
| Mark Jansen Palanca | Scrum Master |

## Acknowledgments

Developed as part of the ADET 1 academic project. The team is responsible for reviewing, testing, and maintaining the application and its documentation.
