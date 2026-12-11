# Medimate v2 migration status

React 18 + Vite 6 + Tailwind CSS 3 + Lucide React frontend is the current index.html entrypoint.

Existing Supabase database, authentication configuration, Edge Function, and ESP32 firmware remain unchanged. New adapters: src/lib/supabase.js, src/lib/data.js, src/lib/device.js.

React role pages include dashboard, patients, medicines, schedule, prescriptions, device telemetry, history PDF, messaging, notifications, info and settings.

Important gaps: Doctor approval request workflow requires secure server-side changes and is not implemented. Patient onboarding, device registration, schedule editing and prescription upload UI are not yet fully migrated. Real-time alerts depend on backend notification triggers. Browser end-to-end tests and physical dispenser testing are pending.

To verify: npm install && npm run build && npm run dev. Deployment is configured at .github/workflows/deploy.yml. Ensure repository Settings > Pages > Source is GitHub Actions and inspect the workflow result.

Phase 2 additions: Guardian patient creation and doctor linking, dispenser registration and ESP32 provisioning, schedule editor/pause, private prescription upload/view/delete, medicine deactivation, and secured doctor proposal/Guardian review RPCs. The database migration care_change_guardian_approval_workflow was applied. The existing backend schema was extended by care_change_requests; original tables remain intact. GitHub Actions build and live browser E2E remain unverified: the GitHub API returned no workflow runs for the checked push commits and this execution environment cannot reach npm/GitHub to run npm install/build locally. Do not label production ready until build, role access, RLS, ESP32 hardware and browser tests pass.
