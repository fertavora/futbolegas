# Token del RPC de la encuesta

La web comercial (`futbolegas-web`) guarda las respuestas de `/encuesta` con la anon key y un token de servidor (`ENCUESTA_RPC_TOKEN`). En Postgres solo vive el hash sha256, en `private.encuesta_config`. El esquema `private` no está en la API de PostgREST. anon y authenticated no tienen USAGE sobre él.

QA no aplica `supabase/seed.sql`. Tras migrar QA o producción, DevOps carga el hash a mano. El token en claro va solo a Vercel (`futbolegas-web`, Production o Preview) y no se escribe en el repo.

pgcrypto está en el esquema `extensions`. `digest` acepta `text`.

## Cargar o rotar el token

Sustituye `<TOKEN>` por el secreto de ese entorno. El mismo valor, sin el hash, es `ENCUESTA_RPC_TOKEN` en Vercel.

```sql
insert into private.encuesta_config (id, token_hash)
values (1, encode(extensions.digest('<TOKEN>', 'sha256'), 'hex'))
on conflict (id) do update set token_hash = excluded.token_hash;
```

Comprobar que hay una fila, sin leer el token:

```sql
select id, char_length(token_hash) as hash_len from private.encuesta_config;
```

## Local

El seed local deja el hash del token de desarrollo `futbolegas-encuesta-rpc-dev`. Si `ENCUESTA_RPC_TOKEN` falta y no es Vercel, `/api/encuesta` usa ese token. En una base ya levantada, sin `db reset`:

```sql
insert into private.encuesta_config (id, token_hash)
values (1, encode(extensions.digest('futbolegas-encuesta-rpc-dev', 'sha256'), 'hex'))
on conflict (id) do update set token_hash = excluded.token_hash;
```

Ese token de desarrollo no vale en QA ni en producción.
