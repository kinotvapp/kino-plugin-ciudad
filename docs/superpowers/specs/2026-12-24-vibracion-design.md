# Que el celular vibre

Pedido del dueño (24 de diciembre de 2026): que vibre con los golpes, cuando un carro le pasa al lado a Kino y cuando se estrella un carro.
En Kino y en la web.

| Cuándo | Cómo se siente |
|---|---|
| Kino pega | un toque corto y suave |
| Le pegan | más largo y fuerte |
| Cae, lo desmayan o lo atrapa la policía | dos golpes seguidos, fuerte |
| Se estrella manejando, o lo atropellan | según la fuerza del choque: de un toque a un sacudón |
| Un carro le pasa muy cerca, a pie | un roce, más fuerte si va rápido o es bus o camión |

- Nada al caminar, en los botones ni en las tiendas: cansaría. Un carro que va despacio o pasa lejos tampoco se siente.
- En el menú, "Vibración", junto a "Sonido", solo si el aparato puede vibrar. Encendida de entrada; se recuerda.
- Si dos cosas pasan a la vez se siente la más fuerte. Kino admite diez vibraciones por segundo a lo sumo.
- El juego pide `kino.haptics.vibrate`. En Kino la da la app; en la web, `browser.mjs` con `navigator.vibrate`, que no existe en iPhone y no
  deja escoger la fuerza: ahí lo suave es más corto.

También, solo en la web, una línea en el menú: la partida se guarda en ese navegador.
