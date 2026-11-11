CREATE TABLE tenants (
  id uuid PRIMARY KEY, name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE api_keys (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  name text NOT NULL, token_hash text UNIQUE NOT NULL,
  revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE endpoints (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  name text NOT NULL, url text NOT NULL, secret_cipher text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (tenant_id,id)
);
CREATE TABLE events (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  endpoint_id uuid NOT NULL, idempotency_key text NOT NULL,
  request_hash text NOT NULL, event_type text NOT NULL,
  payload jsonb NOT NULL, body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,idempotency_key), UNIQUE(tenant_id,id),
  FOREIGN KEY (tenant_id,endpoint_id) REFERENCES endpoints(tenant_id,id)
);
CREATE TABLE deliveries (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  event_id uuid NOT NULL, endpoint_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','retry','delivered','dead')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count >= 0),
  max_attempts integer NOT NULL CHECK(max_attempts > 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid, leased_until timestamptz,
  last_status integer, last_error text,
  replay_of uuid REFERENCES deliveries(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id,event_id) REFERENCES events(tenant_id,id),
  FOREIGN KEY (tenant_id,endpoint_id) REFERENCES endpoints(tenant_id,id)
);
CREATE INDEX delivery_queue ON deliveries(next_attempt_at,created_at) WHERE status IN ('pending','retry');
CREATE INDEX delivery_expired ON deliveries(leased_until) WHERE status='processing';
CREATE INDEX delivery_tenant_feed ON deliveries(tenant_id,created_at DESC,id DESC);
CREATE TABLE attempts (
  id uuid PRIMARY KEY, delivery_id uuid NOT NULL REFERENCES deliveries(id),
  attempt_no integer NOT NULL, lease_token uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
  status_code integer, duration_ms integer, error text,
  outcome text NOT NULL DEFAULT 'started' CHECK(outcome IN ('started','delivered','retry','dead','lease_expired')),
  UNIQUE(delivery_id,attempt_no)
);
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id),
  action text NOT NULL, resource_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
