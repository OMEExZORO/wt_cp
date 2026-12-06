ALTER TABLE users ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS users_branch_idx ON users (branch_id) WHERE branch_id IS NOT NULL;
