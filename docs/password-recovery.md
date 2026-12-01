# Password recovery delivery

Production-capable recovery is implemented and defaults disabled until configured.
Requests create a durable encrypted delivery job; they never synchronously contact
SMTP or expose a token/account-existence flag in HTTP responses. Configure
PASSWORD_RECOVERY_ENABLED, canonical HTTPS CLIENT_URL, SMTP_HOST/PORT/USER/PASSWORD,
verified SMTP_FROM and a separate RESET_DELIVERY_KEY (32 random bytes as base64).
Provision credentials/keys via secret management, not chat or Git.

Run `npm run ops:verify-mail` to authenticate/check SMTP TLS without sending a message.
Run `npm run worker:mail` separately, or enable the production Compose mail profile.
The worker has outbound networking for SMTP; database and inference remain on the private network; the API joins its separate
ingress bridge for loopback publishing. SMTP requires encrypted transport and certificate verification.
Do not enable production recovery until a real test mailbox receives the expected
message and the approved provider's sender/DNS requirements are complete.

A reset token contains 32 random bytes, is indexed by SHA-256, expires after 15 minutes,
and can be consumed once. A per-account one-minute cooldown is enforced in PostgreSQL;
the existing authentication/IP limiter also applies. Recovery only changes a password
after token validation. Reset completion increments sessionVersion and invalidates
other outstanding reset tokens, revoking prior sessions. It does not automatically
log in. Passwords require 12 characters and at most 72 UTF-8 bytes to avoid bcrypt
truncation. Legacy stateless reset JWTs are no longer accepted; request a new link.

The delivery payload is authenticated/encrypted using AES-256-GCM with a separate
key. It is erased after delivery, final failure, consumption or expiry cleanup.
Workers use conditional claims with leases and at most three attempts. SMTP is an
at-least-once channel: a crash after acceptance but before DB acknowledgement may
send the same link again; the token still works at most once. The stable Message-ID
helps provider deduplication but is not an exactly-once guarantee. Key rotation can
invalidate pending encrypted deliveries; expire them/reissue through an approved
operation rather than keeping old keys indefinitely.

Links use a URL fragment and the configured origin, never a requester-supplied Host.
The browser captures the token in memory and removes it from the address bar. No
raw token, password, message or SMTP error payload enters application logs/audits.
Monitoring counters record reset delivery successes/failures. Monitor expired jobs,
backlog and worker availability in the target deployment. Stored metadata retention
requires the privacy policy; no arbitrary deletion period was invented.

Tests cover consistent unknown/known-account responses, encrypted storage, concurrent
worker claims, expired/revoked links, bounded failure retries, audit rollback, concurrent
single-use consumption and session revocation. Browser tests use an isolated synthetic
mail capture, not an external recipient. Real SMTP authentication/delivery and provider
bounces/spam placement still require production settings and an authorized test mailbox.

References: [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
and [Nodemailer TLS transport options](https://nodemailer.com/smtp).
