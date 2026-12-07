CREATE TABLE league_events (id TEXT PRIMARY KEY NOT NULL, league TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE, ref TEXT, def TEXT, bareme TEXT NOT NULL DEFAULT 'potes', lock_at INTEGER NOT NULL, phase TEXT NOT NULL DEFAULT 'open', results TEXT NOT NULL DEFAULT '{}', rev INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX league_events_league ON league_events(league,pos);
--> statement-breakpoint
CREATE TABLE entries (member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, event TEXT NOT NULL REFERENCES league_events(id) ON DELETE CASCADE, data TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(member,event));
--> statement-breakpoint
CREATE INDEX entries_event ON entries(event);
--> statement-breakpoint
CREATE TABLE votes (member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, event TEXT NOT NULL REFERENCES league_events(id) ON DELETE CASCADE, data TEXT NOT NULL, PRIMARY KEY(member,event));
--> statement-breakpoint
CREATE INDEX votes_event ON votes(event);
--> statement-breakpoint
-- Reprise des ligues de la bêta : chaque ligue garde son Miss France 2027, avec le barème des potes.
INSERT INTO league_events(id,league,ref,def,bareme,lock_at,phase,results,rev,pos,created)
 SELECT 'mf-'||id,id,'mf2027',NULL,'potes',close12,
  CASE WHEN official5 IS NOT NULL THEN 'done' WHEN official12 IS NOT NULL THEN 'second' ELSE 'open' END,
  json_object('qual',json(coalesce(official12,'[]')),'fin',json(coalesce(official5,'[]')),'rank',json(coalesce(official5,'[]')),'bonus',json('{}')),0,0,created
 FROM leagues;
--> statement-breakpoint
INSERT INTO entries(member,event,data,updated)
 SELECT p.member,'mf-'||m.league,json_object('qual',json(p.top12),'rank',json(p.initial5),'second',json(coalesce(p.final5,p.initial5)),'bonus',json('{}')),p.updated
 FROM picks p JOIN members m ON m.id=p.member;
