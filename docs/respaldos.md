# Respaldos de la base

El workflow `.github/workflows/backup.yml` hace un respaldo de toda la base de Supabase todos los días a las 3:00 a.m. (hora del centro de México). Cada respaldo queda cifrado como artifact del workflow durante 30 días.

Incluye las tablas, los usuarios (`auth`) y los datos de qué archivos hay en Storage. **No incluye los archivos** (fotos, comprobantes, portadas): esos viven en Storage.

## Configurar (una sola vez)

En GitHub: **Settings → Secrets and variables → Actions → New repository secret**.

1. `SUPABASE_DB_URL`: el connection string del *Session pooler*. Está en Supabase, en **Connect → Session pooler**, y tiene esta forma:
   `postgresql://postgres.<project-ref>:<contraseña-de-la-base>@aws-2-us-east-1.pooler.supabase.com:5432/postgres`
   Si no recuerdas la contraseña, cámbiala en **Project Settings → Database → Reset database password**.
2. `BACKUP_PASSPHRASE`: una frase larga para cifrar los respaldos. Guárdala en tu gestor de contraseñas. **Sin ella los respaldos no se pueden abrir.**

Después ve a **Actions → Respaldo de la base → Run workflow** para probarlo.

> GitHub apaga los workflows programados de un repo público si pasan 60 días sin actividad en el repo. Si eso pasa, actívalo de nuevo desde **Actions**.

## Restaurar

1. Descarga el artifact del día en **Actions → Respaldo de la base → (la ejecución) → Artifacts** y descomprime el zip.
2. Descifra el respaldo:
   ```sh
   gpg --decrypt --output lazo.dump lazo-AAAA-MM-DD.dump.gpg
   ```
3. Revisa qué trae:
   ```sh
   pg_restore --list lazo.dump
   ```
4. Restaura los datos de la app en una base. Primero en una de prueba, nunca directo encima de producción sin revisar:
   ```sh
   pg_restore --dbname "<connection string de destino>" --schema=public --data-only lazo.dump
   ```
   Para recuperar solo una tabla o una boda, restaura en una base aparte y copia de ahí las filas que necesites.

Usa `pg_restore` versión 17, la misma versión mayor que la base.
