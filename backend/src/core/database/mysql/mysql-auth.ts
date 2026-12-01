// Opzioni di autenticazione di mysql2 per ogni connessione (TypeORM via
// `extra`, connessioni dirette di backup e test d'integrazione).
// MySQL 8 usa caching_sha2_password: senza la password in cache sul server
// (primo accesso dopo un riavvio) il client chiede la chiave RSA pubblica.
// Da mysql2 3.26 recuperarla senza TLS è disattivato di default; prima era
// permesso. L'API parla con MySQL solo sulla rete interna dei container
// (MySQL non pubblica porte in produzione), quindi si tiene il comportamento
// di prima. Da rivedere se il database passa su un host esterno: lì TLS.
export const MYSQL_AUTH = { allowPublicKeyRetrieval: true } as const;
