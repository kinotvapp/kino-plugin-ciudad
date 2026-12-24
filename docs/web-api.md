# La API que usa el juego en la web

El juego la llama en su mismo dominio. Mientras no exista (404), los vecinos hablan con nuestras frases y no se vuelve a preguntar en esa visita.

## Pregunta

`POST /api/talk`, `Content-Type: application/json`

```json
{ "system": "texto", "prompt": "texto", "schema": "{\"picks\":[{\"answer\":\"number\",\"next\":[\"number\"]}]}", "language": "es", "maxTokens": 200 }
```

- `system` y `prompt`: hasta unos 4.000 caracteres entre los dos.
- `schema`: la forma que debe tener la respuesta, escrita como texto.
- `language`: `es` o `en`.
- No va el nombre de ningún modelo: eso lo decide el servidor.

## Respuesta

`200` con `{ "json": ... }`. `json` es la respuesta de la IA, como objeto o como texto JSON, de 16 KB a lo sumo.

| Código | Qué entiende el juego |
|---|---|
| 200 | usa la respuesta, si tiene la forma pedida |
| 404 | no hay API: no pregunta más en esta visita |
| 429 | van muchas: esta vez usa nuestras frases |
| otro, o más de 10 segundos | falló: esta vez usa nuestras frases |

## Lo que debe cuidar el servidor

- **La llave de la IA vive solo en el servidor.** Nunca en el juego: cualquiera puede leer sus archivos.
- **Un tope por persona y otro por día.** La dirección es pública y alguien podría usarla para sus propias preguntas y gastar el cupo.
- Rechazar cuerpos de más de 16 KB, y responder en menos de 10 segundos.
- No guardar lo que se pregunta.
- **Que el proveedor permita el uso con menores.** Este juego también es para niños. Las condiciones de la API de Gemini (vigentes desde el
  23 de marzo de 2026) prohíben usarla en aplicaciones dirigidas a menores de 18 años o a las que probablemente entren.
