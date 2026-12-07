CREATE TABLE leagues (id TEXT PRIMARY KEY NOT NULL, invite TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created INTEGER NOT NULL, close12 INTEGER NOT NULL, close5 INTEGER NOT NULL, official12 TEXT, official5 TEXT);
--> statement-breakpoint
CREATE TABLE members (id TEXT PRIMARY KEY NOT NULL, league TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE, tokenhash TEXT NOT NULL UNIQUE, nick TEXT NOT NULL, nickkey TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','player')), created INTEGER NOT NULL, UNIQUE(league,nickkey));
--> statement-breakpoint
CREATE TABLE picks (member TEXT PRIMARY KEY NOT NULL REFERENCES members(id) ON DELETE CASCADE, top12 TEXT NOT NULL, initial5 TEXT NOT NULL, final5 TEXT, updated INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE posts (id TEXT PRIMARY KEY NOT NULL, league TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE, member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, body TEXT NOT NULL, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX posts_league_time ON posts(league,created DESC);
--> statement-breakpoint
CREATE INDEX posts_member_time ON posts(member,created DESC);
