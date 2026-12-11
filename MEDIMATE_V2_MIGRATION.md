# Medimate v2 migration status

React 18 + Vite 6 + Tailwind CSS 3 + Lucide React frontend is the current index.html entrypoint.

Existing Supabase database, authentication configuration, Edge Function, and ESP32 firmware remain unchanged. New adapters: src/lib/supabase.js, src/lib/data.js, src/lib/device.js.

React role pages include dashboard, patients, medicines, schedule, prescriptions, device telemetry, history PDF, messaging, notifications, info and settings.

Important gaps: Doctor approval request workflow requires secure server-side changes and is not implemented. Patient onboarding, device registration, schedule editing and prescription upload UI are not yet fully migrated. Real-time alerts depend on backend notification triggers. Browser end-to-end tests and physical dispenser testing are pending.

To verify: npm install && npm run build && npm run dev. Deployment is configured at .github/workflows/deploy.yml. Ensure repository Settings > Pages > Source is GitHub Actions and inspect the workflow result.
