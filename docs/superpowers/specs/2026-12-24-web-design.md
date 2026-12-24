# El mismo juego, en Kino y en la web

Pedido del dueño (24 de diciembre de 2026): el juego sigue siendo un plugin de Kino, con ClaudIA, y además vive en una página web, donde la
inteligencia artificial es una API en su propio servidor. Lo que se mejore en uno debe mejorar en el otro. Lo que el juego usa de sus APIs está en
`docs/web-api.md`.

## Cómo

Un solo código y una sola rama. El juego solo conoce `kino`; en un navegador, `browser.mjs` ya hace de `kino`. Lo propio de la web va ahí.

Descartado: una rama o un proyecto aparte para la web. Cada mejora habría que pasarla a mano y acabarían siendo dos juegos.

| | En Kino | En la web |
|---|---|---|
| IA | plugin ClaudIA, `kino.plugins.call("claudia", "askJson", ...)` | la misma llamada; `web-ai.mjs` la lleva a `POST /api/ai` |
| Sin IA | nuestras frases | igual |
| Cartelera real | plugins ClaudIA e IMDb | `web-films.mjs`: `/api/imdb/top-grossing` y `/api/imdb/gql` del mismo dominio |
| Salir de la app o de la pestaña | Kino avisa: pausa, calla y guarda | lo mismo, con los avisos del navegador |
| Partida | la guarda Kino | `localStorage`, y se le pide al navegador que no la borre |
| "Salir" del menú | cierra el juego | no aparece |
| Enlace | no aplica | nombre, descripción, icono, y se puede agregar a la pantalla de inicio |

La vibración no está en el juego en ninguno de los dos.

## Lo que ya decidió el dueño y no se toca

El dueño decidió después que ClaudIA sale de los botones de las charlas: hoy el juego no le pregunta nada a la IA, ni en Kino ni en la web.
La puerta (`kino.plugins`, y en la web `web-ai.mjs`) queda lista para cuando algo la use. Por eso en esta rama no se conecta `talk.mjs` a la IA.

## Fuera de esta entrega

El servidor, su API y subir el juego. Vibración. Pasar la partida de un aparato a otro.
