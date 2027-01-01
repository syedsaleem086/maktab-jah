# Security, Purdah & Child Safeguarding Policy

Madrasa Markazul Quran Was Sunnah (Khanqah Darul Ehsan, Quba Colony, Giddappanahalli, Sulibele, Taluka Hoskote, Bengaluru 562129, Est. 2013) treats the security, Islamic Purdah, Hanafi Shariah financial integrity, and child safeguarding of this 4-portal Madrasa Management System as our highest operational amanah (trust).

## Supported Versions

| Version / Deployment | Supported | Notes |
| --- | --- | --- |
| `main` (Production Cloudflare Pages + D1) | Yes | Actively maintained with security patches and D1 schema hardening |
| Older snapshots / forks | No | Please upgrade to the latest `main` release |

## Reporting a Vulnerability (Security or Purdah Exposure)

If you discover a security vulnerability, authentication bypass, Purdah column-masking leak, cross-role privilege escalation, Hanafi Zakat firewall bypass, or child-data exposure, please report it privately and responsibly:

- **Disclosure Email:** `markazqws@gmail.com`
- **Office / Escalation Contact:** `+91 77604 90593` (Shariah & Administration Office)
- **Triage SLA:** Within **48 hours** of receipt, our engineering and Shura stewardship team will acknowledge the report, assign severity, and provide a remediation timeline.
- **Public Disclosure:** Please do not open public issues or disclose vulnerability details publicly until a fix is verified and deployed.

Please include:
1. Affected endpoint, portal, or database table.
2. Clear reproduction steps or proof-of-concept request (redacting any real personal data).
3. Impact assessment (authentication, Purdah redaction, Zakat Shariah rule, or child safety).

## Core Security, Hanafi Zakat & Child-Data Safeguarding Commitments

1. **Zero Student Mobile Phones & Zero Trackers:** This campus is 100% physical and offline for students. No student accounts exist, and zero third-party ad networks or behavioral trackers are embedded.
2. **Server-Side Purdah Enforcement:** Female guardian phone numbers, home addresses, and confidential fee Muafi requests are redacted server-side according to role policy (`purdah_access_views`) before responses leave Cloudflare Pages Functions.
3. **Authentication & Brute-Force Hardening:** All authenticated API routes enforce HttpOnly `SameSite=Strict` session cookies, CSRF tokens on state-changing requests, least-privilege RBAC (`allowed_roles_json`), and D1-backed login attempt lockouts (`auth_login_attempts`).
4. **Hard SQLite Hanafi Zakat Tamleek Firewall:** Bank A (Zakat) disbursements are protected at both API and SQLite trigger levels against Sayyid/Banu Hashim disbursement (`SHARIAH_BLOCK_SAYYID`), non-Tamleek categories (`SHARIAH_BLOCK_NON_TAMLEEK`), missing Tamleek proof (`SHARIAH_BLOCK_NO_TAMLEEK`), overdraws (`SHARIAH_BLOCK_OVERDRAW`), and ledger tampering (`IMMUTABLE_LEDGER`).
5. **Child Safeguarding & India DPDP Act 2023:** Residential student leave requires verified Wali OTP codes checked by the 24/7 Main Gate watchman, and all guardian data rights (access, correction, consent withdrawal, and erasure) are honored per `/privacy.html`.
