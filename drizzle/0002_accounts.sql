CREATE TABLE accounts (id TEXT PRIMARY KEY NOT NULL, email TEXT NOT NULL, emailkey TEXT NOT NULL UNIQUE, first TEXT NOT NULL, last TEXT NOT NULL, pwhash TEXT NOT NULL, salt TEXT NOT NULL, optin INTEGER NOT NULL DEFAULT 0, terms_at INTEGER NOT NULL, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions (tokenhash TEXT PRIMARY KEY NOT NULL, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX sessions_account ON sessions(account);
--> statement-breakpoint
ALTER TABLE members ADD COLUMN account TEXT REFERENCES accounts(id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE UNIQUE INDEX members_league_account ON members(league,account);
