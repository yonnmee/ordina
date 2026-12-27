-- 015: "Continuar con Google".
-- La app aplica esto sola al arrancar (src/lib/schema.ts); este archivo es para correrlo a mano si hace falta.
-- Si ya existe, da error "Duplicate": se puede ignorar. No cambia ni borra datos.

-- google_sub es el identificador fijo de la cuenta de Google (el correo puede cambiar; este no). NULL = sin Google.
-- Una cuenta creada con Google lleva password_hash = 'sin-contraseña', que no coincide con ninguna contraseña.
ALTER TABLE users ADD COLUMN google_sub VARCHAR(255) COLLATE utf8mb4_bin NULL;
ALTER TABLE users ADD UNIQUE INDEX uq_users_google_sub (google_sub);
