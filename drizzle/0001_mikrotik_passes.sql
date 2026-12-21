CREATE TABLE mikrotik_passes (
 id TEXT PRIMARY KEY REFERENCES payments(id),
 site INTEGER NOT NULL,
 username TEXT NOT NULL UNIQUE,
 key_id TEXT NOT NULL,
 expires INTEGER NOT NULL,
 lease TEXT,
 leased_until INTEGER NOT NULL DEFAULT 0,
 activated INTEGER
);
CREATE INDEX mikrotik_site_lease ON mikrotik_passes(site, activated, leased_until);
CREATE INDEX payment_recheck ON payments(site, verified, checked);
