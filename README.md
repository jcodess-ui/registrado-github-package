# Registrado — Seminar Registration & Check-In

A responsive event-operations app for attendee registration, QR ticket creation, ticket delivery previews, and on-site check-in. Built with React, TypeScript, Vite, Express, Drizzle ORM, and MySQL. The supplied Registrado logo is in `client/public/registrado-logo.png`.

## Requirements

- Node.js 20 or newer
- pnpm 10.18.0 (pinned through the `packageManager` field)
- MySQL-compatible database for server-side persistence (optional for a local UI preview; the browser falls back to localStorage)

## Run locally

```bash
corepack enable
corepack prepare pnpm@10.18.0 --activate
pnpm install
cp .env.example .env
```

For persistent records, set `DATABASE_URL` in `.env`. Load it into the shell before applying migrations:

```bash
set -a
. ./.env
set +a
pnpm db:migrate
pnpm dev
```

Open `http://localhost:3000`. Without `DATABASE_URL`, the dashboard and registration flow use localStorage; database-backed data and live email delivery require server configuration. Do not commit `.env` or real credentials.

## Email delivery

The Test Inbox / Sent Ticket Preview is built in and works without an email provider. To send live confirmation emails, configure `RESEND_API_KEY` and `EMAIL_FROM` in the server environment. `EMAIL_FROM` must be a sender address verified with Resend. Optional `SEMINAR_NAME`, `SEMINAR_DATE`, and `SEMINAR_VENUE` values override the sample event details used by email when no organizer-specific browser settings are available.

## Useful commands

```bash
pnpm dev          # Express + Vite development server
pnpm check        # TypeScript diagnostics
pnpm test         # Existing automated tests
pnpm build        # Production client and server build
pnpm start        # Serve the production build (run pnpm build first)
pnpm db:migrate   # Apply committed Drizzle migrations
```

## Push this package to a new GitHub repository

1. Create an **empty** repository on GitHub (do not initialize it with a README, license, or `.gitignore`).
2. Extract this package and open a terminal in the extracted `registrado-github-package` directory.
3. Set the remote URL to your own repository and push:

```bash
git init -b main
git add .
git commit -m "Add Registrado seminar registration app"
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

Replace the URL with your repository's HTTPS or SSH URL. The package intentionally contains source, migrations, the logo, and lockfile, but no `.git` history, `node_modules`, build output, environment file, or credentials.
