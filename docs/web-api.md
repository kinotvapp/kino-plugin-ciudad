# Las APIs que usa el juego en la web

El contrato completo lo guarda el dueño fuera del repositorio; aquí van solo las rutas que usa el código del juego.
Todo se pide en el mismo dominio donde vive el juego. Dentro de Kino nada de esto se usa: ahí están los plugins ClaudIA e IMDb.

| Para qué | En Kino | En la web |
|---|---|---|
| Preguntarle a la IA | `kino.plugins.call("claudia", "askJson", ...)` | la misma llamada, llevada a `POST /api/ai` (`web-ai.mjs`) |
| La cartelera del cine | ClaudIA (`discover`) y el plugin de IMDb | `GET /api/imdb/top-grossing` y una consulta a `POST /api/imdb/gql` (`web-films.mjs`), una vez por semana |

Hoy el juego no le pregunta nada a la IA en las charlas; la puerta queda lista.

## IA

De la pregunta del juego sale `{ prompt, system, max_tokens, response_format: { "type": "json_object" } }`. La forma que debe tener la
respuesta va escrita al final de `system`. **No se manda `model`:** lo decide el servidor, así que cambiar de modelo no toca el juego. De
`{ content }` se lee el JSON, aunque venga entre comillas de código. No se usa `stream`.

## Si algo falla

| Respuesta | Qué hace el juego |
|---|---|
| 404 | no hay API: no pregunta más en esta visita |
| 429 | espera lo que diga `Retry-After` antes de volver a preguntar |
| 400, 502, otra, o más de 10 segundos | sigue sin ella: nuestras frases, o el cine sin cartelera |

## Antes de publicar la web

- **La IA de `/api/ai` tiene que ser propia o contratada**, y de un proveedor que permita su uso con menores: este juego también es para
  niños.
- **Los datos de IMDb no se pueden usar en una página pública**, como dice el propio contrato. Hace falta su permiso, o que el servidor
  conteste lo mismo con datos de otra fuente que sí lo permita. El juego no cambia.
- La llave de la IA vive solo en el servidor.
