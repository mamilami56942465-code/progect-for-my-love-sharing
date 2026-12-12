CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('leader', 'member')),
  member_id text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'member' AND member_id IS NOT NULL) OR (role = 'leader' AND member_id IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS accounts_email_lower_active_unique ON accounts (lower(email)) WHERE active;
CREATE UNIQUE INDEX IF NOT EXISTS accounts_member_active_unique ON accounts (member_id) WHERE active AND role = 'member';

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS app_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  version integer NOT NULL DEFAULT 0,
  department jsonb NOT NULL DEFAULT '{"members": [], "families": [], "parentAssignments": [], "familyAssignmentHistory": []}'::jsonb,
  participation jsonb NOT NULL DEFAULT '{"activities": [], "records": [], "pointTransactions": [], "semesters": [], "activeSemesterId": null}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_state (singleton) VALUES (true) ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS invitations (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('leader', 'member')),
  member_id text,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'member' AND member_id IS NOT NULL) OR (role = 'leader' AND member_id IS NULL))
);

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  account_email text NOT NULL,
  event_type text NOT NULL,
  from_version integer,
  to_version integer,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_events_created_at_idx ON audit_events (created_at DESC);
