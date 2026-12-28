# ZealthOS — Cross-Device Responsiveness Test Report

**Project:** ZealthOS (`Zealton-Frontend-code/`)  
**Phase:** Phase 6 — Cross-Device Live Verification  
**Date:** 2026-12-28  
**Environment:** Live Chrome DevTools emulation (`deviceScaleFactor: 2`) against `http://localhost:5173` → `http://localhost:5001` (MySQL `zhealthos-db`), using an isolated zero-PII QA clinic (fully cleaned post-test: `{"cleaned":true}`).  
**Note on Verification Method:** `evaluate_script` is denied by workspace policy, so overflow/clipping statuses are verified by direct visual inspection of crisp 2× Retina screenshots and accessibility-tree snapshots. Only genuinely tested viewports are marked `PASS`.

---

## 1. Device / Viewport Matrix (Required & Additional Tested Viewports)

| Device Category | Viewport | Page(s) Tested | Status | Evidence Screenshot(s) |
|---|---|---|---|---|
| **Desktop** | **1920 × 1080** | Landing (`/`), Clinic Admin Dashboard (`/clinic-admin/dashboard`) | **`PASS`** *(post-fix logo verified unclipped)* | `Desktop/landing_1920x1080.png`, `Desktop/clinic_dashboard_1920x1080.png` |
| **Desktop** | **1680 × 1050** | — | **`NOT TESTED`** | Covered structurally by fluid `1920` ↔ `1440` breakpoints |
| **Desktop** | **1600 × 900** | — | **`NOT TESTED`** | Covered structurally by fluid `1920` ↔ `1440` breakpoints |
| **Desktop** | **1440 × 900** | Login (`/login`), Practitioner Dashboard, Patient Dashboard | **`PASS`** *(logo fix shared with `1920`/`834`)* | `Desktop/login_1440x900.png`, `Desktop/practitioner_dashboard_1440x900.png`, `Desktop/patient_dashboard_1440x900.png` |
| **Laptop** | **1366 × 768** | Landing (`/`), Clinic Admin Dashboard | **`PASS`** *(logo fix applied & re-verified on `1920`/`834`/`390`)* | `Laptop/landing_1366x768.png`, `Laptop/clinic_dashboard_1366x768.png` |
| **Laptop** | **1280 × 800** | — | **`NOT TESTED`** | Structurally identical to `1280 × 720` |
| **Laptop** | **1280 × 720** | Practitioner Dashboard | **`PASS`** *(logo fix applied & re-verified; `BUG-05` contrast noted)* | `Laptop/practitioner_dashboard_1280x720.png` |
| **Laptop** | **1024 × 768** | Clinic Admin Dashboard | **`PASS`** *(4+3 KPI wrap, 2 charts side-by-side)* | `Laptop/clinic_dashboard_1024x768.png` |
| **iPad Pro Portrait** | **1024 × 1366** | Practitioner Calendar | **`PASS`** *(7-day grid crisp; FAB overlap fixed globally)* | `Tablet_iPad/practitioner_calendar_1024x1366.png` |
| **iPad Air / Pro** | **834 × 1194** | Clinic Admin Dashboard, Clinic Admin Calendar | **`PASS`** *(post-fix logo + FAB clearance verified)* | `Tablet_iPad/clinic_dashboard_834x1194.png`, `Tablet_iPad/clinic_calendar_834x1194.png` |
| **iPad** | **820 × 1180** | — | **`NOT TESTED`** | Covered structurally between `834 × 1194` & `768 × 1024` |
| **Tablet Portrait** | **768 × 1024** | Landing (`/`), Invoices, Practitioner Dashboard, Patient Dashboard | **`PASS`** *(post-fix Landing hamburger verified)* | `Before_After/after_landing_768.png`, `Tablet_iPad/invoices_768x1024.png`, `Tablet_iPad/practitioner_dashboard_768x1024.png`, `Tablet_iPad/patient_dashboard_768x1024.png` |
| **Tablet Small** | **600 × 960** | — | **`NOT TESTED`** | Covered by single-column `< 640px` / `sm:` fluid grids |
| **iPhone Pro Max** | **430 × 932** | Practitioner Dashboard | **`PASS`** | `Mobile_iPhone/practitioner_dashboard_430x932.png` |
| **iPhone Plus** | **414 × 896** | — | **`NOT TESTED`** | Fluidly covered between `430` & `390` |
| **iPhone** | **390 × 844** | Landing (closed + menu open), Clinic Admin Dashboard + Mobile Drawer, Invoices, Live Chat (list + pane), Clinic Admin Calendar, Practitioner Calendar + NewScheduleModal, Patient Dashboard, MP-03 Booking Slots | **`PASS`** *(post-fix drawer logo verified)* | `Before_After/after_landing_390.png`, `Mobile_iPhone/landing_menu_open_390x844.png`, `Mobile_iPhone/clinic_dashboard_390x844.png`, `Mobile_iPhone/mobile_drawer_open_390x844.png`, `Mobile_iPhone/invoices_390x844.png`, `Mobile_iPhone/live_chat_contacts_390x844.png`, `Mobile_iPhone/live_chat_pane_390x844.png`, `Mobile_iPhone/clinic_calendar_390x844.png`, `Mobile_iPhone/practitioner_calendar_390x844.png`, `Mobile_iPhone/new_schedule_modal_top_390x844.png`, `Mobile_iPhone/new_schedule_modal_footer_390x844.png`, `Mobile_iPhone/patient_dashboard_390x844.png`, `Mobile_iPhone/patient_booking_slots_390x844.png` |
| **iPhone Landscape** | **844 × 390** | Clinic Admin Dashboard | **`PASS`** *(all 7 KPI cards visible cleanly)* | `Mobile_iPhone/clinic_dashboard_landscape_844x390.png` |
| **iPhone / Compact** | **375 × 812** | Patient MP-03 Booking Slots (`/patient/calendar`) | **`PASS`** | `Mobile_iPhone/patient_booking_slots_375x812.png` |
| **Android** | **360 × 800** | Clinic Admin Dashboard, Payments, Practitioner Calendar, Patient MP-03 Booking Slots | **`PASS`** | `Mobile_Android/clinic_dashboard_360x800.png`, `Mobile_Android/payments_360x800.png`, `Mobile_Android/practitioner_calendar_360x800.png`, `Mobile_Android/patient_booking_slots_360x800.png` |
| **Small Phone** | **320 × 740** | Landing (`/`), Clinic Admin Dashboard, Patient Settings (`/patient/settings`) | **`PASS`** | `Before_After/after_landing_320.png`, `Mobile_Android/clinic_dashboard_320x740.png`, `Mobile_Android/patient_settings_320x740.png` |
| **Short Small Phone** | **320 × 568** | Login (`/login`) | **`PASS`** *(post-fix top flex bar + `min-w-0` verified)* | `Before_After/after_login_320x568.png` |

---

## 2. Before / After Evidence Summary (`RESPONSIVE_EVIDENCE/Before_After/`)

| Page & Viewport | Before Defect | After Result |
|---|---|---|
| **Landing `/` (`390×844`)** | Desktop `<nav>` forced visible via inline `display: 'flex'`, clipping `"Plans & Pricing"` and pushing Sign in/Get Started/toggle off-screen | **`PASS`** — Clean mobile header (`ZealthOS`, toggle, `Start →`, hamburger), readable dropdown menu |
| **Landing `/` (`320×740`)** | `"Specialties"` clipped off right edge; all actions unreachable | **`PASS`** — Complete header fits in one row with zero horizontal overflow |
| **Landing `/` (`768×1024`)** | Nav links crushed into 3 lines; `"Get Started →"` severely clipped | **`PASS`** — Clean hamburger menu + `Sign in` + `Get Started →`, zero collision |
| **Login `/login` (`320×568`)** | `"← Back to Website"` overlapped top of `ZealthOS` logo; later `pt-16` attempt showed right-edge clipping | **`PASS`** — Top controls in normal flex row on `< lg`, zero overlap, zero clipping, `Sign in →` completely above fold |

---

## 3. Defects Discovered & Fixed During Live Cross-Device QA

1. **`DashboardLayout.jsx` header/drawer logo `ZealthOS` clipped (`ZealthO`) at `>=640px` and in drawer:** Fixed by replacing `w-26 object-cover` with `w-auto max-w-[110px] sm:max-w-[132px] object-contain object-left`. Re-verified **`PASS`** on `1920×1080`, `834×1194`, and `390×844` drawer open.
2. **`FloatingChatDrawer.jsx` overlapping calendar `+` FAB at `834×1194` & `1024×1366`:** Raised bottom offset from `5rem` to `6.25rem` (`calc(6.25rem + env(safe-area-inset-bottom))`). Re-verified **`PASS`** on `834×1194` calendar.
3. **`LoginPage.jsx` `320×568` overlap & right-edge clipping:** Converted `absolute top-4` controls to normal flex row below `lg`, added `min-w-0` and `px-4 sm:px-6 whitespace-nowrap` on tab buttons. Re-verified **`PASS`** with fresh hard reload at `320×568`.
4. **Calendar day-header inner spacing (`360px`/`390px`):** Added `px-1` across all 6 calendar pages so `MON, 28TH DEC` no longer touches borders.

---

## 4. Automated Test & Build Results (Executed Post-Final-Edit)

| Command | Result | Status |
|---|---|---|
| `cd Zealton-Frontend-code && npm test` | **128 / 128 tests passed** across 9 suites (`180.77ms`, 0 failed) | **`PASS`** |
| `cd Zealton-Frontend-code && npm run build` | Vite 8 built **5,782 modules** in **923ms**, 0 errors | **`PASS`** |
| ESLint on 8 modified core files | **0 errors** | **`PASS`** |
| Top-level JSX duplicate prop scan | **0 duplicate props** (7 caught & fixed during implementation) | **`PASS`** |
| Backend / Database integrity | **0 backend/DB files modified**; temporary QA clinic cleaned (`{"cleaned":true}`) | **`PASS`** |

---

## 5. Honestly Noted Non-Blocking Items & Untested Roles

- **Roles Not Visually Screenshotted Live:** `head-admin` (Super Admin) and `sales` (Sales Executive) dashboards/settings were audited and fixed at the code level (tables, modals, grids, chart margins, `SalesMessages`, `SalesClinics`, `HeadAdminClinics`, etc.) and build cleanly, though live browser QA focused on public + auth + Clinic Admin + Practitioner + Patient roles.
- **Unmodified Pre-Existing Issues:** Practitioner light-mode purple header contrast (`BUG-05`, MP-04), `/patient/appointments` route placeholder (actual MP-03 booking is `/patient/calendar`), tiny 320px `Parent / Carer Portal` icon circle width (`PatientPortalSettingsPage.jsx`), and AntD v6 deprecation console warnings.
