# El mismo juego, en Kino y en la web

Pedido del dueño (24 de diciembre de 2026): el juego sigue siendo un plugin de Kino, con ClaudIA, y además vive en una página web, donde la
inteligencia artificial es una API en su propio servidor. Lo que se mejore en uno debe mejorar en el otro. La API la hace él después; por
ahora el juego queda listo para usarla.

## Cómo

Un solo código y una sola rama. El juego solo conoce `kino`; en un navegador, `browser.mjs` ya hace de `kino`. Lo propio de la web va ahí.

Descartado: una rama o un proyecto aparte para la web. Cada mejora habría que pasarla a mano y acabarían siendo dos juegos.

| | En Kino | En la web |
|---|---|---|
| IA | plugin ClaudIA, `kino.plugins.call("claudia", "askJson", ...)` | la misma llamada; `web-ai.mjs` la lleva a `POST /api/talk` |
| Sin IA | nuestras frases | igual |
| Cartelera real (ClaudIA e IMDb) | sí | no hay: el cine queda sin cartelera |
| Salir de la app o de la pestaña | Kino avisa: pausa, calla y guarda | lo mismo, con los avisos del navegador |
| Partida | la guarda Kino | `localStorage`, y se le pide al navegador que no la borre |
| "Salir" del menú | cierra el juego | no aparece |
| Enlace | no aplica | nombre, descripción, icono, y se puede agregar a la pantalla de inicio |

La vibración no está en el juego en ninguno de los dos.

## Lo que ya decidió el dueño y no se toca

En las charlas la IA **escoge** entre frases nuestras, no escribe (22 y 24 de diciembre), y por ahora solo hay botones, sin campo para
escribir. Lo que escoge está en `feat/claudia-escoge`, de otra sesión, y ya llama a `kino.plugins`: al unirse funciona en los dos lados sin
cambiar nada aquí. Por eso en esta rama no se conecta `talk.mjs` a la IA.

## Fuera de esta entrega

El servidor, su API y subir el juego. Vibración. Pasar la partida de un aparato a otro.
