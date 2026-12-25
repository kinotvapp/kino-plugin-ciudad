# La intro, mientras carga la ciudad

Pedido del dueño (24 de diciembre de 2026): mientras descarga, Kino se presenta y cuenta que la IA le quitó el trabajo; después, fundido a
negro y un título como en las películas, "Bienvenido a Bogotá City". Los dibujos son suyos (`game/intro/`). En Kino y en la web.

## Cómo se ve

1. **Kino con su caja** (`kino.webp`), desde el primer instante. A la derecha, sus frases, una tras otra; abajo la barra de carga; arriba
   "Saltar". Tocar la pantalla pasa a la frase siguiente; "Saltar", o Esc, va al título.

   | es | en |
   |---|---|
   | Hola, soy Kino. | Hi, I'm Kino. |
   | Ocho años escribiendo código. La IA me quitó el trabajo en once segundos. | Eight years writing code. The AI took my job in eleven seconds. |
   | Debo tres meses de arriendo y tengo veinte mil pesos en el bolsillo. | I owe three months' rent and have twenty thousand pesos in my pocket. |
   | Pero esta ciudad es grande. Algo sale. | But this is a big city. Something will turn up. |

2. **Fundido a negro**, y el título sobre `bogota.webp`: "BIENVENIDO A" pequeño y "BOGOTÁ CITY" grande ("WELCOME TO"). A los dos segundos
   aparece el menú de siempre encima, con la barra si la ciudad no está lista.

- La presentación sale entera la primera vez; después, el juego abre directo en el título. Se recuerda en `ciudad.intro`.
- La ciudad se carga detrás todo el tiempo: la intro no la demora, y nunca hay que esperar a que termine una frase para jugar.
- Con movimiento reducido no hay fundidos. Las letras las pone el juego, nunca van en el dibujo.
- Las frases cuadran con la misión "El último día" y con los $ 20.000 con que empieza. Si algo de eso cambia, cambian aquí.
