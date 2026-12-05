process.env.DATABASE_URL ??= 'postgres://localhost/unused_test';
process.env.MASTER_KEY = 'a'.repeat(64);
process.env.ALLOWED_DESTINATIONS = 'http://127.0.0.1:4401,http://localhost:4402';
process.env.ALLOW_PRIVATE_DESTINATIONS = 'true';
process.env.REQUEST_TIMEOUT_MS = '150';
process.env.LEASE_MS = '2000';
process.env.RETRY_BASE_MS = '10';
process.env.MAX_ATTEMPTS = '3';
