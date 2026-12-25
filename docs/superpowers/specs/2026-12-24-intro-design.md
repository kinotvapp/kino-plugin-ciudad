# La intro, mientras carga la ciudad

Pedido del dueño (24 de diciembre de 2026): mientras descarga, Kino se presenta y cuenta que la IA le quitó el trabajo; después, fundido a
negro y un título como en las películas, "Bienvenido a Bogotá City". Los dibujos son suyos (`game/intro/`). En Kino y en la web.

## Cómo se ve

1. **Cinco frases, cada una sola y con su dibujo** (`game/intro/`, 1600x900, él en el tercio izquierdo y la derecha oscura). A la derecha la
   frase; abajo la barra de carga; arriba "Saltar" y, bajo la frase, un botón dorado "Continuar" (el dueño, tras probarla: sin él no es claro que se pasa tocando).
   Cada frase dura unos 2,2 s más 45 ms por letra. El botón, tocar en cualquier parte o una tecla pasa a la siguiente;
   "Saltar", o Esc, va al título. De un dibujo al otro, un fundido de medio segundo, y cada uno se acerca muy despacio (4 %).

   | dibujo | es | en |
   |---|---|---|
   | `kino.webp` | Hola, soy Kino. | Hi, I'm Kino. |
   | `codigo.webp` | Ocho años escribiendo código. | Eight years writing code. |
   | `maquina.webp` | La IA me quitó el trabajo en once segundos. | The AI took my job in eleven seconds. |
   | `arriendo.webp` | Debo tres meses de arriendo y tengo veinte mil pesos en el bolsillo. | I owe three months' rent and have twenty thousand pesos in my pocket. |
   | `calle.webp` | Pero esta ciudad es grande. Algo sale. | But this is a big city. Something will turn up. |

   La lista está en `game/index.html`: una frase sin dibujo se queda con el anterior. Solo el primero se pide con prioridad; los demás van uno
   tras otro, después de los archivos del juego, y si uno no ha llegado se queda el de antes.

2. **Fundido a negro**, y el título sobre `bogota.webp`: "BIENVENIDO A" pequeño y amarillo y "BOGOTÁ CITY" grande ("WELCOME TO"), a la derecha
   de su cabeza. Dos segundos la imagen y el título solos (o hasta el primer toque), y entonces un solo botón dorado,
   "SOBREVIVIR" / "SURVIVE", a la derecha de él y bajo el arresto, que entra a la ciudad; sonido y vibración (si hay motor) son dos iconos redondos
   en la esquina. No hay "Caminar" ni "Salir": en Kino se sale con atrás. Encima del botón, la barra mientras la ciudad no está.
3. **Una sirena** lejana a la derecha al llegar el título: 3,5 s, a un tercio de la de una patrulla al lado. Solo con "Sonido" puesto y si el
   navegador ya deja sonar (si no, al primer toque en el título que no sea para entrar), una vez por arranque y no más de una por hora
   (`ciudad.siren`).

- La presentación sale la primera vez (se recuerda en `ciudad.intro`) y, en la web, también cuando los archivos del juego no están en el caché
  del navegador (versión nueva, caché borrado): hay una espera que llenar. Si no, el juego abre directo en el título. Se pregunta solo al
  caché por `sprites/people.webp` (`only-if-cached`: no descarga ni guarda nada); un navegador que no sabe preguntar así compara la carpeta de
  la versión guardada con la de hoy; sin respuesta en 150 ms, al título. En Kino los archivos siempre están: solo la primera vez.
- Que la ciudad esté lista no corta nada ni entra sola: las frases siguen hasta la última, cada una con su tiempo, y solo pulsando
  "SOBREVIVIR" (o Enter, OK) se entra. El botón no recibe pulsaciones en sus primeros 400 ms.
- La ciudad se carga detrás todo el tiempo: la intro no la demora, y nunca hay que esperar a que termine una frase para jugar. Quien salta
  antes de que el juego esté, ve la última frase hasta que llegue.
- Con movimiento reducido no hay fundidos ni acercamientos. Las letras las pone el juego, nunca van en el dibujo.
- Al volver de la ciudad es este mismo título (el dibujo se vuelve a pedir). Una vista previa (`?autostart`, `?at`...) no tiene presentación.
- Las frases cuadran con la misión "El último día" y con los $ 20.000 con que empieza. Si algo de eso cambia, cambian aquí.
