-- Pseudo-ligue qui porte le catalogue du site (événements publiés pour toutes les ligues). Son code n'est pas un code d'invitation valide.
INSERT OR IGNORE INTO leagues(id,invite,name,created,close12,close5) VALUES('__global__','CATALOGUE','Catalogue du Club',0,0,0);
