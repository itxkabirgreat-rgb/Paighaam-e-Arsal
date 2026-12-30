CREATE TABLE presence (room TEXT NOT NULL, device TEXT NOT NULL, box TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(room,device));
CREATE INDEX presence_expiry ON presence(expires);
CREATE TABLE envelope (room TEXT NOT NULL, sender TEXT NOT NULL, target TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, box TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(room,sender,target,id,kind));
CREATE INDEX inbox ON envelope(room,target,expires);
CREATE INDEX packet_expiry ON envelope(expires);
CREATE TABLE quota (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX quota_expiry ON quota(expires);
