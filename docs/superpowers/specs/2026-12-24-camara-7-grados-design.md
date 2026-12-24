# La cámara un poco girada: 7 grados

## Por qué
De frente, los edificios de la 0.5.0 se ven planos: solo fachada y techo. El dueño propuso girar la cámara "un poquito" para que se
vean las esquinas. Probó 12 y 7 grados en una muestra (rama `prueba/angulo`) y eligió 7.

## Qué se decidió
- La cámara descansa girada 7 grados, siempre igual. No hay botón ni giro animado: eso sigue aparte, en `prueba/giro`.
- Paredes, puertas, gente, árboles y postes quedan derechos en la pantalla; el piso, los carros y las calles se ven girados.
- Se mantiene la regla de la 0.5.0: ningún edificio tapa más de una celda de la calle. En la muestra el techo se veía completo y volvía a
  tapar un andén y medio carril; comparado en pantalla, con el techo corto las esquinas se ven igual.
- La palanca sigue los ejes de la ciudad: empujar a la derecha camina a lo largo de la calle.

## Errores de la muestra que no pueden quedar
1. El tótem (y todo lo que se dibuja encima de Kino) salía doble.
2. Los costados de los edificios se veían deshilachados o con las ventanas aplastadas en las esquinas.
3. El borde punteado de la ventana alrededor de Kino se notaba mucho.
4. De noche, algunas luces no caían donde debían.

## Opciones que se miraron
1. **Girar la imagen al dibujar** (elegida): el mundo, los choques y las rutas no cambian; solo la matriz de la cámara y hacia dónde sube lo que
   está de pie.
2. Girar los datos del mapa, como el experimento de 90 grados: cuatro veces la memoria y nada que ganar con un ángulo fijo.
3. Un ángulo mayor, 12 grados: se ven más los costados, pero las calles se sienten torcidas.

## Listo cuando
- Suite completa verde y los cuatro errores comprobados en pantalla, de día y de noche.
- En el Redmi, con d3f04d0 de control en la misma tanda: 58 cuadros o más y p95 bajo 20 ms en los seis sitios y en el recorrido con la ventana
  abierta.
