# MP-04 — Clinic/Patient Login Access Investigation Report
## ZealthOS Website | Developer 2 | Access Investigation & Credential Audit

**Project:** ZealthOS Website (`Zealton-Frontend-code` + `zhealthos-backend`)  
**Developer:** Developer 2 (Client Appointment Booking & Access)  
**Phase:** MP-04 — Clinic/Patient Login Access Investigation & Complete System Verification  
**Date:** 2026-12-28  
**Baseline Git Commit:** `dd09b906ee5b7689269b6ce956a78562e819cf23` (`main`)  
**Environment Verified:** Local Development (`http://localhost:5174` / `http://localhost:5173` → `http://localhost:5001` → MySQL `zhealthos-db`)  
**Confidentiality Notice:** No real passwords, JWT secrets, access tokens, database credentials, or real patient PII are included in this report.

---

> [!IMPORTANT]
> **Executive Finding (Distinguishing External Documentation vs. Application Auth):**
> 1. **ZealthOS's internal authentication system is functional and verified across all roles** (`CLINIC_ADMIN`, `PRACTITIONER`, `PATIENT`). Live browser logins, backend JWT/session issuance, role-based redirects, invalid-credential blocking, logout revocation, and suspended-clinic guards all passed verification.
> 2. **There is zero Google Docs / Google Drive / Google Sheets integration anywhere in this repository**, and no connected Google account is available in the development environment.
> 3. The missing clinic and patient login links/credentials in the client's Google Docs dashboard represent an **external documentation / credential-handover issue**, compounded by two internal application gaps: **(a)** a domain-name discrepancy (`zealthos.com` vs. hardcoded `https://zhealthos.com/login` vs. legacy `zhealth.com`), and **(b)** the absence of automated email delivery plus a `createPatient` → `sendPortalInvite` lockout bug documented below.

---

## 1. Clinic Login Investigation

### Verification Status: `PASS` (Internal Application Login) | `BLOCKED` (Live Production URL Verification)

### A. Architecture & Route Mapping
ZealthOS uses a **single unified login page** (`/login`) shared by all five application roles (`SUPER_ADMIN`, `CLINIC_ADMIN`, `PRACTITIONER`, `SALES_EXECUTIVE`, `PATIENT`). There is no separate `/clinic/login` route.

| Component / Layer | Exact File Path | Verified Behavior |
|---|---|---|
| Frontend Route & Auth Guard | [App.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/App.jsx) | Mounts `/login` (`LoginPage`), `/register` (`RegisterPage`), and `/forgot-password` (`ForgotPasswordPage`). Protects dashboard routes via `ProtectedRoute` and redirects authenticated users to role-specific entry routes. |
| Clinic & Shared Login Form | [LoginForm.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/auth/components/LoginForm.jsx) | Validates email format and required password, submits `POST /api/auth/login`, stores JWT/session state, and routes `CLINIC_ADMIN` to `/clinic-dashboard` and `PRACTITIONER` to `/practitioner-dashboard`. |
| Auth Routes & Rate Limiter | [auth.routes.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/auth/auth.routes.js) | Exposes `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/refresh`, `POST /api/auth/logout`, and `GET /api/auth/me`. Rate-limits failed logins to 10 attempts per 15 minutes per IP + normalized email. |
| Auth Controller | [auth.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/auth/auth.controller.js) | Verifies `User.status === 'ACTIVE'`, verifies `bcrypt` password hash, resolves `clinicId` for clinic/practitioner/patient roles, blocks users of suspended clinics (`403 CLINIC_SUSPENDED`), creates a DB-backed `RefreshToken` (`sid`), and issues signed access + refresh JWTs. |
| Auth & Tenant Middleware | [auth.middleware.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/middlewares/auth.middleware.js) | Validates Bearer JWT, verifies `sid` session has not been revoked in `RefreshToken`, re-checks clinic suspension status, and enforces role-based access (`authorize(...)`). |

### B. Live Verification Evidence
- **Backend Automated Verification (`25/25 PASS` in [mp04_auth_access_verification.test.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/tests/mp04_auth_access_verification.test.js))**:
  - Missing password rejected with HTTP `400`; invalid password rejected with HTTP `401`; inactive account rejected with HTTP `401`.
  - Valid `CLINIC_ADMIN` and `PRACTITIONER` logins returned HTTP `200`, resolved `clinicId`, and valid access/refresh JWTs.
  - `GET /api/auth/me` returned HTTP `200`; `POST /api/auth/refresh` rotated tokens (`200`) and rejected tampered refresh tokens (`401`).
  - `POST /api/auth/logout` immediately revoked the DB session so subsequent calls to `/api/auth/me` and `/api/auth/refresh` returned HTTP `401`.
  - Suspended clinics blocked `CLINIC_ADMIN` login with HTTP `403` (`CLINIC_SUSPENDED`).
  - `CLINIC_ADMIN` was rejected with HTTP `403` when attempting to access `/api/super-admin/clinics` or another clinic's patients.
- **Live Browser Verification (Chrome against `http://localhost:5174` → `http://localhost:5001`)**:
  - Verified clean `/login` UI (`MP-04_EVIDENCE/01_clinic_login_page.png`), invalid-credential error feedback, successful `CLINIC_ADMIN` login redirecting to `/clinic-dashboard` (`MP-04_EVIDENCE/02_successful_clinic_login.png`), successful `PRACTITIONER` login redirecting to `/practitioner-dashboard` (`MP-04_EVIDENCE/06_practitioner_dashboard.png`), and clean logout/route protection.

---

## 2. Patient Login Investigation

### Verification Status: `PASS` (Internal Application Login & Portal Access) | `BLOCKED` (Live Production URL Verification)

### A. Architecture & Portal Access Flow
Patients authenticate through the **exact same `/login` page and `POST /api/auth/login` endpoint** as clinics and practitioners.

1. The backend looks up the `User` record by normalized lowercase email with `role: 'PATIENT'`.
2. It verifies `bcrypt` password hash, `User.status === 'ACTIVE'`, and that the linked `Patient` / clinic is not suspended (`403 CLINIC_SUSPENDED` if suspended).
3. It resolves the patient's `clinicId` from the linked `Patient` record (falling back to `profileData.clinicId`) and issues JWTs with `role: 'PATIENT'` and `sid`.
4. Frontend `LoginForm.jsx` / `App.jsx` routes authenticated `PATIENT` users directly to the Patient Portal dashboard (`/patient-dashboard`) and permits access to `/patient-appointments` (MP-03 dynamic booking), `/patient-calendar`, and `/patient-profile`.
5. `authorize('PATIENT')` protects all `/api/patient/*` routes; patients attempting to access `/api/clinic-admin/*` or `/api/practitioner/*` receive HTTP `403`.

### B. Live Verification Evidence
- **Backend Automated Verification**: Verified valid `PATIENT` login (`200`), suspended-clinic blocking (`403`), cross-role blocking (`403` on clinic-admin and practitioner endpoints), session revocation on logout (`401`), and `PUT /api/patient/profile` password-change security (now rejects password changes without valid `currentPassword` with HTTP `400`).
- **Live Browser Verification**:
  - Opened `/login` (`MP-04_EVIDENCE/03_patient_login_page.png`), logged in with a synthetic QA patient account, landed on `/patient-dashboard` (`MP-04_EVIDENCE/04_successful_patient_login.png`, `MP-04_EVIDENCE/05_patient_dashboard.png`), accessed MP-03 dynamic booking (`MP-04_EVIDENCE/14_patient_practitioner_selection.png` through `17_updated_appointment_after_booking.png`), verified appointment persistence, and logged out cleanly.

---

## 3. Clinic Credential Management

### Verification Status: `PASS` (Code Audited & Verified) — **Manual Handover Only; No Email Delivery**

Code inspection across [auth.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/auth/auth.controller.js), [clinicOnboardingService.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/utils/clinicOnboardingService.js), [HeadAdminClinics.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/dashboard/components/head-admin/HeadAdminClinics.jsx), [DashboardLayout.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/layouts/DashboardLayout.jsx), and [ForgotPasswordForm.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/auth/components/ForgotPasswordForm.jsx) confirms four clinic account creation / recovery channels:

| Channel | Endpoint / UI | Credential Generation Behavior | Login URL Displayed? | Email Sent? |
|---|---|---|---|---|
| **1. Self-Service Clinic Registration** | `POST /api/auth/register` via [RegisterForm.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/auth/components/RegisterForm.jsx) | User enters clinic name, email, and chooses their own password. Creates `Clinic`, default `Branch`, and `CLINIC_ADMIN` `User`. | User is already on frontend `/register` → `/login`. | **No** |
| **2. Super Admin Create Clinic** | `POST /api/super-admin/clinics` via [HeadAdminClinics.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/dashboard/components/head-admin/HeadAdminClinics.jsx) | Uses `clinicOnboardingService.js` to create `Clinic` + `CLINIC_ADMIN` `User` with a one-time generated `initialPassword` and writes `profileData.mustChangePassword = true`. Displays email + `initialPassword` once in a modal (`HeadAdminClinics.jsx:267-278`). | **No** — login URL is NOT displayed in this modal. | **No** |
| **3. Sales Lead → Clinic Conversion** | `POST /api/sales/clinics/convert` via [DashboardLayout.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/layouts/DashboardLayout.jsx#L529-L560) | Generates one-time `defaultPassword` and displays a "Clinic Successfully Converted!" modal with click-to-copy fields. | **Yes — HARDCODED `https://zhealthos.com/login`** (`DashboardLayout.jsx:541`), which conflicts with `zealthos.com` references elsewhere. | **No** |
| **4. Super Admin Password Reset** | `PUT /api/super-admin/clinics/:id/reset-password` | Super Admin explicitly supplies or resets the clinic admin's password. | No | **No** |
| **5. Self-Service Forgot Password** | `/forgot-password` ([ForgotPasswordForm.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/auth/components/ForgotPasswordForm.jsx)) | **Intentionally disabled.** Renders static message: *"Online password reset is not available. Please contact your clinic administrator or support to reset your password."* No `/api/auth/forgot-password` or `/api/auth/reset-password` backend routes exist. | Back to `/login` link | **No** |

**Key Operational Gaps Identified in Clinic Credential Management:**
- **Zero Email Service Installed:** [zhealthos-backend/package.json](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/package.json) contains no email transport package (`nodemailer`, SendGrid, AWS SES, Resend, Postmark). All onboarding credentials must be copied from one-time modals and delivered manually (which is why the client previously maintained them in an external Google Doc).
- **One-Time Credentials Cannot Be Retrieved Later:** Passwords are stored strictly as `bcrypt` hashes (`User.passwordHash`). Once a creation modal is dismissed, plaintext passwords cannot be recovered — only reset via Super Admin or database-authorized admin actions.
- **`mustChangePassword` Not Enforced:** `clinicOnboardingService.js` sets `profileData.mustChangePassword = true` on newly created clinic admins, but `auth.controller.js` never checks or enforces a first-login password change.
- **No Active Session Revocation on Password Reset:** Updating `passwordHash` does not delete existing rows in `RefreshToken`.

---

## 4. Patient Invitation Workflow

### Verification Status: `FAIL` (Workflow Lockout Defect in `createPatient` → `sendPortalInvite` — Assigned to Shared/Developer 1 File)

### A. Verified End-to-End Code Path
Inspected [clinic-admin.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/clinic-admin/clinic-admin.controller.js#L1650-L1710), [clinic-admin.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/clinic-admin/clinic-admin.controller.js#L1918-L2001), and [ClientProfilePage.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/patients/pages/ClientProfilePage.jsx):

1. **Direct Invitation (`POST /api/clinic-admin/patients/:id/send-invite`) — When Patient Has NO Linked `User`:**
   - Verified in live backend integration test (`mp04_auth_access_verification.test.js`): when a `Patient` row has `userId === null` and a valid email, `sendPortalInvite` generates a random 32-hex-character `temporaryPassword`, hashes it with `bcrypt`, creates a linked `PATIENT` `User` transactionally, updates `Patient.userId`, and returns `{ email, temporaryPassword }` with message `"Portal login created. Share these credentials with the client manually; no email was sent."`
   - Verified that the newly created patient can immediately log in via `POST /api/auth/login` (`200 OK`).
   - Verified that calling `send-invite` a second time does NOT overwrite the existing password (`"This patient already has a portal login for <email>. No password was changed and no email was sent."`).
2. **CRITICAL WORKFLOW DEFECT — Patient Created via `POST /api/clinic-admin/patients` Without Explicit Password (`BUG-01`):**
   - In [clinic-admin.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/clinic-admin/clinic-admin.controller.js#L1655-L1701), whenever clinic staff creates a patient with an email address and leaves the `password` field blank, `createPatient` **automatically creates a linked `PATIENT` `User` with `crypto.randomBytes(16).toString('hex')` and DOES NOT return the generated password in the API response**.
   - When staff then clicks **"Send Portal Invite"** (`POST /api/clinic-admin/patients/:id/send-invite`), `sendPortalInvite` checks `if (linkedUser)` (`clinic-admin.controller.js:1945-1951`), sees that the silently created `User` already exists, and **refuses to issue or return any password**.
   - **Result:** Neither staff nor the patient ever sees the password; the patient is locked out unless clinic staff opens **Edit Client** (`PUT /api/clinic-admin/patients/:id`) and manually enters a password.
3. **No Tokenized Invite Links or Login URL Display:**
   - There is no invitation-token table, no `/invite/:token` or `/set-password/:token` route, and no email dispatch.
   - [ClientProfilePage.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/patients/pages/ClientProfilePage.jsx) displays the generated `temporaryPassword` (when returned), but **does not display or copy the login URL** for the clinic staff to send to the patient.
   - `process.env.FRONTEND_URL` (defined in `zhealthos-backend/.env`) is **never read anywhere** in `zhealthos-backend/src/`.

> [!NOTE]
> `clinic-admin.controller.js` is a shared/Developer 1-owned controller. Per MP-04 strict coordination rules, Developer 2 documented `BUG-01` with exact line numbers and root cause instead of silently overwriting Developer 1's shared file.

---

## 5. Verified Login URLs

### A. Verified Local Development URLs (Directly Tested)

| Purpose | Verified Local URL | Status |
|---|---|---|
| Unified Login Page (Clinic Admin, Practitioner, Patient, Super Admin, Sales) | `http://localhost:5173/login` *(and `http://localhost:5174/login` when port 5173 is in use)* | `PASS` |
| Self-Service Clinic Registration | `http://localhost:5173/register` | `PASS` (Route Verified) |
| Forgot Password Info Page (Disabled Notice) | `http://localhost:5173/forgot-password` | `PASS` (Route Verified) |
| Backend Login API Endpoint | `http://localhost:5001/api/auth/login` *(changed from `5000` locally due to macOS ControlCenter/AirPlay Receiver occupying port `5000`)* | `PASS` |

### B. Production / Staging Domain References Found in Repository (DISCREPANCY DETECTED)

No deployment manifest (`vercel.json`, `railway.json`, `netlify.toml`, `Dockerfile`, CI/CD workflow, or Terraform/Nginx config) exists in the repository. **Therefore, no live production URL can be authoritatively confirmed from source code alone.**

Furthermore, **three conflicting domain names** appear across the codebase:

| Domain Variant | Exact Source File References | Assessment |
|---|---|---|
| **`zealthos.com`** | • `Zealton-Frontend-code/.env` (`#VITE_API_URL=https://api.zealthos.com`)<br>• [RegisterForm.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/auth/components/RegisterForm.jsx) (`legal@zealthos.com`, `privacy@zealthos.com`)<br>• [ClinicDetailsTab.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/settings/components/ClinicDetailsTab.jsx) (`jupiter-health.zealthos.com`)<br>• [clinicOnboardingService.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/utils/clinicOnboardingService.js) (`billing@zealthos.com`)<br>• [ClientProfilePage.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/patients/pages/ClientProfilePage.jsx) (`admin@zealthos.com.au`) | Most prevalent brand spelling (`ZealthOS`), **not confirmed live** without client deployment confirmation. |
| **`zhealthos.com`** | • [DashboardLayout.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/layouts/DashboardLayout.jsx#L541): **hardcoded** `https://zhealthos.com/login` in the Sales Lead → Clinic conversion modal. | **Likely legacy typo / broken hardcoded link** (matches old `zhealthos-backend` package name, diverges from `zealthos.com`). Requires client confirmation and replacement with `window.location.origin + '/login'` or an env var. |
| **`zhealth.com`** | • [LoginForm.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/auth/components/LoginForm.jsx) (placeholder/demo copy)<br>• [clinic-admin.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/clinic-admin/clinic-admin.controller.js) (fallback billing email)<br>• `PractitionerSettingsPage.jsx` (placeholder email) | Legacy placeholder domain. |

> [!WARNING]
> **Do NOT invent or publish a production login URL until the client confirms the canonical production frontend domain** (e.g., whether it is `https://zealthos.com/login`, `https://app.zealthos.com/login`, or `https://zhealthos.com/login`). Once confirmed, the unified `/login` path serves both Clinic and Patient portals on that domain.

---

## 6. Google Docs Investigation

### Verification Status: `BLOCKED` (External Resource — No Repository Integration & No Connected Google Account)

### A. Repository-Wide Search Findings
Targeted searches across the entire repository (`Zealton-Frontend-code/`, `zhealthos-backend/`, root markdown files, `README.md`, `.env` files, and `package.json`) verified:
- **0 references** to `docs.google.com`, `drive.google.com`, `sheets.google.com`, `googleapis`, `google-docs`, or any Google Docs dashboard integration.
- **0 hardcoded clinic or patient credential tables** or onboarding documentation files containing production login links.
- Only two README files exist (`Zealton-Frontend-code/README.md` and `zhealthos-backend/README.md`), neither of which contains production login URLs or Google Docs links.

### B. External Google Docs Access Check
- Checked connected workspace/plugin accounts via `list_plugin_accounts`: **no Google Workspace / Google Drive / Google Docs plugin account is installed or signed in** in this environment.
- No Google Docs share link, file export, or edit/view permission has been provided by the client.
- Per MP-04 strict rules: Developer 2 did **not** guess Google Docs contents, invent replacement links, or generate unauthorized credentials.

---

## 7. Missing / Relocated Information Findings

Evaluating the six outcomes defined in MP-04 Section 5C:

| Section 5C Scenario | Applies? | Verified Evidence |
|---|---|---|
| 1. Login links exist in the repository and can be verified. | **Partial (Local Only)** | `/login` route is verified locally (`http://localhost:5173/login`); canonical production domain is **not** defined in any deployment file and has 3 conflicting domain strings (`zealthos.com` vs. hardcoded `https://zhealthos.com/login` vs. `zhealth.com`). |
| 2. Login links have moved to another documented location. | **No (Not in Repo)** | No other documentation file in the repository lists production clinic or patient login URLs. |
| 3. **Credentials are managed through the application's existing invitation / onboarding workflow.** | **YES** | Clinic credentials are created via Super Admin (`POST /api/super-admin/clinics`), Sales Conversion (`POST /api/sales/clinics/convert`), or `/register`; Patient credentials are created via Clinic Admin (`POST /api/clinic-admin/patients`, `PUT /api/clinic-admin/patients/:id`, or `POST /api/clinic-admin/patients/:id/send-invite`). All credentials are hashed (`bcrypt`) in MySQL `users` and shown only once on creation. |
| 4. **Google Docs information is missing, but the application login system works.** | **YES** | Live 3-role Chrome tests and 25/25 backend auth tests prove the ZealthOS login system itself is functioning properly. The missing entries in the Google Docs dashboard are external to the codebase. |
| 5. Login functionality itself has a genuine technical issue. | **Partial (Secondary Gaps Only)** | Core login (`POST /api/auth/login`) works cleanly. However, secondary credential-provisioning issues exist: `createPatient` → `sendPortalInvite` lockout (`BUG-01`), hardcoded `https://zhealthos.com/login` (`BUG-02`), disabled Forgot Password, no email service, and practitioner/admin auth hardening gaps (`BUG-03`). |
| 6. **External Google Docs access is required to complete verification.** | **YES** | Inspecting the missing/edited section, permissions, or **Version History** of the client's Google Doc requires the client to share view access (or check Version History directly in Google Docs). |

### Client-Facing Explanation Summary
> The ZealthOS application's internal authentication system for both **Clinics** and **Patients** is working properly. Both portals share the same `/login` route on your deployed frontend domain (`<PRODUCTION_FRONTEND_URL>/login`). Because ZealthOS does **not** integrate with Google Docs—and passwords are stored encrypted (one-way hashed) in the database—login details previously kept in your Google Docs dashboard were maintained manually outside the codebase. To restore the Google Docs entries, please check **File → Version history** inside that Google Doc (or share viewer access with the development team) and confirm your canonical production frontend domain so we can provide verified, clickable login URLs and update the hardcoded `https://zhealthos.com/login` link in the Sales conversion modal.

---

## 8. Authentication Issues

| Issue ID | Severity | Status | File Path | Summary & Evidence |
|---|---|---|---|---|
| **AUTH-FIX-01** | **Critical** | **FIXED (Dev 2)** | [patient.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/patient/patient.controller.js#L232-L256) | `PUT /api/patient/profile` previously allowed changing a patient's password (`newPassword`) without supplying `currentPassword`. **Fixed by Developer 2** to strictly require non-empty `currentPassword`, minimum 6-character `newPassword`, and `bcrypt.compare` verification (`400` otherwise). Verified via `mp04_auth_access_verification.test.js`. |
| **BUG-01** | **High** | **Open (Shared / Dev 1)** | [clinic-admin.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/clinic-admin/clinic-admin.controller.js#L1655-L1701) & [#L1918-L2001](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/clinic-admin/clinic-admin.controller.js#L1918-L2001) | Creating a patient with an email and blank password silently creates a `PATIENT` `User` with an unreturned random password, causing subsequent `sendPortalInvite` calls to refuse password generation and locking out the patient until staff manually edits the password. |
| **BUG-02** | **High** | **Open (Dev 1)** | [DashboardLayout.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/layouts/DashboardLayout.jsx#L541) | Hardcodes `https://zhealthos.com/login` in the Sales Lead → Clinic conversion modal instead of deriving from `window.location.origin` or confirmed environment config; conflicts with `zealthos.com`. |
| **BUG-03** | **High** | **Open (Shared / Dev 1)** | [practitioner.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/practitioner/practitioner.controller.js#L1282-L1296), [#L1523-L1529](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/practitioner/practitioner.controller.js#L1523-L1529), [super-admin.controller.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/modules/super-admin/super-admin.controller.js#L790), [socket.js](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/zhealthos-backend/src/config/socket.js) | (1) `PUT /api/practitioner/profile` allows password change when `currentPassword` is omitted; (2) `POST /api/practitioner/change-password` falls back to modifying the latest `PRACTITIONER` user if invoked by a non-practitioner role; (3) `POST /api/super-admin/admins` returns the raw `newAdmin` object including `passwordHash`; (4) password changes/resets do not revoke existing `RefreshToken` sessions; (5) `mustChangePassword` is never enforced; (6) `socket.js` does not enforce clinic suspension checks. |
| **INFO-01** | **Medium** | **Design Limitation** | [ForgotPasswordForm.jsx](file:///Users/shivamahirwar/Desktop/Zealth-clinic2/Zealton-Frontend-code/src/features/auth/components/ForgotPasswordForm.jsx) & `package.json` | No automated email service or self-service password reset exists. All password resets and credential handovers are manual. |

---

## 9. Access Blockers

1. **External Google Docs Dashboard Inaccessible (`BLOCKED`):** No Google Docs URL, export, or authorized Google account access is available in this environment. Cannot inspect document contents, permissions, or Version History.
2. **Unconfirmed Canonical Production & Staging URLs (`BLOCKED`):** Repository contains no hosting/deployment configuration and references conflicting domains (`zealthos.com`, `zhealthos.com`, `zhealth.com`). Live production login endpoints cannot be verified without client-confirmed URLs and authorized staging/read-only credentials.
3. **Unrecoverable Existing Passwords:** Existing clinic/patient passwords are `bcrypt`-hashed in the database and cannot be read back. If credentials were lost exclusively from the external Google Doc and Version History cannot recover them, authorized resets by Super Admin / Clinic Admin will be required.
4. **No Automated Email Transport:** Without an approved email provider (SMTP / SendGrid / SES / Resend), ZealthOS cannot email login links or reset tokens automatically.

---

## 10. Client Actions Required

To fully close the access issue and restore clinic/patient onboarding access, the client should provide or confirm the following:

1. **Check Google Docs Version History or Share Read-Only Access:**
   - Open the Google Docs dashboard → **File → Version history → See version history** to verify whether the clinic/patient login section was accidentally edited, deleted, moved to another tab/document, or restricted by sharing permissions.
   - Alternatively, share the Google Doc link (Viewer access) with the team for direct verification.
2. **Confirm Canonical Production & Staging Domains:**
   - Explicitly confirm the live frontend login domain (e.g., `https://zealthos.com/login` vs. `https://zhealthos.com/login` vs. another host) and live backend API URL so the team can replace hardcoded `https://zhealthos.com/login` (`DashboardLayout.jsx:541`) and surface the verified login URL inside both Super Admin Clinic Creation and Patient Portal Invite modals.
3. **Approve Credential Reset / Recovery Policy (If Passwords Cannot Be Recovered from Google Docs):**
   - Identify any specific clinic or patient accounts that need password resets (never reset live accounts without explicit authorization).
   - Decide whether to keep manual admin password resets or authorize adding an email provider + tokenized self-service Forgot Password / Patient Invite flow in a follow-up phase.
4. **Approve Developer 1 & Developer 2 Joint Fix for `BUG-01`, `BUG-02`, and `BUG-03`:**
   - Coordinate fixing the `createPatient` → `sendPortalInvite` lockout bug (`clinic-admin.controller.js`), the hardcoded `https://zhealthos.com/login` URL (`DashboardLayout.jsx`), and the practitioner/super-admin auth hardening items (`BUG-03`).

---

## 11. Final Access Investigation Verdict

| Area | Status | Verdict Summary |
|---|---|---|
| **Clinic Login (Internal Application)** | **`PASS`** | Fully functional locally across backend API (`25/25`) and live Chrome verification (`01`–`02`, `06`). |
| **Patient Login (Internal Application)** | **`PASS`** | Fully functional locally across backend API and live Chrome verification (`03`–`05`, `14`–`17`); `PUT /api/patient/profile` password-change bypass fixed and verified. |
| **Patient Invitation Workflow** | **`FAIL` (Partial)** | Direct `send-invite` works for unlinked patients, but `createPatient` silently creating an unreturned random password causes a workflow lockout (`BUG-01`, shared/Dev 1 controller). |
| **Verified Local Login URLs** | **`PASS`** | Unified `/login` route verified locally (`http://localhost:5173/login` → `http://localhost:5001/api/auth/login`). |
| **Canonical Production Login URLs** | **`BLOCKED`** | Conflicting domain strings in repo (`zealthos.com` vs. `zhealthos.com` vs. `zhealth.com`); requires client confirmation. |
| **External Google Docs Dashboard** | **`BLOCKED`** | Zero Google Docs integration in repository; no external Google account access available; requires client Version History check or shared access. |

**Overall Access Investigation Verdict:** **INTERNAL APPLICATION AUTH VERIFIED (`PASS`); EXTERNAL GOOGLE DOCS & PRODUCTION DOMAIN CONFIRMATION `BLOCKED` PENDING CLIENT INPUT.**
