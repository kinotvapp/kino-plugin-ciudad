# Edificios de frente, a escala de la gente

## Por qué
La gente está dibujada en diagonal (3/4) y los edificios se veían casi solo por el techo: una persona medía 29 u en pantalla y la fachada
unas 11, así que la gente parecía gigante. Ladear las casas (0.2.0 y 0.3.0) no lo resolvía. El dueño pidió la lógica de los juegos del género:
todo con el mismo ángulo, y los edificios a la medida de los personajes.

## Qué se decidió (el dueño, 2026-12-23, viéndolo en pantalla)
- Cada edificio muestra completa su fachada sur; el techo se acorta. El mapa, los choques, las rutas y las viviendas no cambian.
- La persona es la medida: la puerta es un 12 % más alta que ella y el primer piso sale de la puerta (`KINO_SIZE`). Los pisos de arriba miden 0,75
  del primero, sin aplastar, aunque el edificio se salga de su lote o de la pantalla.
- Ningún edificio se dibuja con más de 2 pisos.
- Las paredes van derechas: nada se inclina ni se abre por la perspectiva.
- Los negocios y edificios importantes muestran su aviso en la fachada, sobre el toldo. Si otra casa les tapa el sur, el aviso sigue en el techo.
- Solo hay toldo en la fachada del frente.
- Si un edificio tapa la calle por la que va Kino, se abre una ventana a su alrededor. Detrás de un edificio, sus piernas quedan tapadas.
- Los personajes no proyectan sombra (queda la suave bajo los pies) y Kino no tiene luz propia de noche.

## Qué no se hace aquí
- Mover las entradas reales: las rutas de los vecinos están congeladas.
- Cambiar el tamaño de la gente y de los carros: va aparte, y las puertas lo siguen solas.
- Girar la cámara: queda como experimento en `prueba/giro`; le faltan unos 90 dibujos.

## Opciones que se miraron
1. **Fachada dentro del lote** (elegida). No toca el mapa ni los dibujos.
2. Inclinar la cámara de verdad: habría que redibujar los carros y el piso.
3. Gente vista desde arriba: se pierden caras y ropa, y se rehacen todos los dibujos.

## Cómo
- `kit/inset.mjs` reparte las celdas en rectángulos y dice cuánto sube en pantalla cada altura: S(z) al sur, N(z) al norte.
- `kit/td-mesh.mjs` guarda en cada vértice su lugar VERDADERO y, en el sexto número, cuánto sube. La luz, las sombras y lo que tapa usan el
  verdadero; solo el dibujo usa el otro.
- `kit/td-glsl.mjs`: la profundidad del primer piso se aplana para que la gente quede delante de su pared; los faroles alumbran la fachada
  desde el andén.
- `camera.mjs`: la cámara está 3,5 veces más lejos con el lente cerrado en la misma proporción; se ve el mismo suelo.
- El tope de pisos es solo del dibujo: `places.mjs` conserva los del mapa, porque de ellos depende cuánta gente vive en cada edificio.

## Listo cuando
- Pasa la suite completa y no queda nada de la inclinación vieja ni de los parámetros de prueba.
- En el Redmi va igual de fluido que `main` a pie, corriendo, manejando y de noche.
