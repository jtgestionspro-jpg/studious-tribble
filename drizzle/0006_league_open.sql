-- Ligue ouverte : visible et rejoignable par tous depuis « Rejoindre ».
ALTER TABLE leagues ADD COLUMN open INTEGER NOT NULL DEFAULT 0;
