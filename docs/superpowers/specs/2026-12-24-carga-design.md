# La carga: que se vea algo desde el principio y que nada se quede pegado

Pedido del dueño (24 de diciembre de 2026): "que el mundo cargue con lo que pueda y un loading en donde descargue el resto de
assets, y veamos si eso de la carga es algún bug".

## Lo que pasaba (medido en el Redmi con la 0.7.0)

| Momento | Qué ve la persona | Cuánto |
|---|---|---|
| Se leen los módulos y 11 imágenes (6 MB) | pantalla negra | 1 a 1,5 s |
| Se arma la ciudad entera de un tirón, estando en el menú | todo quieto, los botones no responden | 5,1 a 5,4 s |
| Primer paso de la vida de la gente | otro tirón | 1,3 a 1,6 s |

**Sí había un error.** De esos 5 segundos, 2,4 eran del atlas de fachadas y techos: el borde de cada dibujo se estiraba copiando el lienzo
sobre sí mismo, y el navegador duplica los 16 MB del lienzo en cada copia, unas mil veces. Ya se había arreglado para las texturas de relieve
(`paintNormals`), no para las de color. Pintando cada dibujo en un lienzo de 128 px y pasándolo terminado son 0,5 s. Los programas de
la tarjeta gráfica no eran: 10 ms.

El resto es trabajo de verdad, repartido (ms, con el medidor puesto): rejas y casas 430, subir texturas 440, postes 270, carriles y
semáforos 316, marcas del suelo 341, malla 946, gente y vida 680, el resto de la ciudad 700.

Dentro de Kino los archivos ya están en el aparato (se bajan y se revisan al instalar): la espera no es la red.

## Qué se hace

1. **El arreglo** del atlas. La imagen que sale es la misma, punto por punto.
2. **Algo en pantalla desde el primer instante:** el nombre del juego y una barra, en el HTML, sin esperar ningún módulo.
3. **Primero el mundo:** solo lo que hace falta para verlo (suelo, techos, objetos, mapa, Kino). En cuanto está la malla se dibuja la ciudad
   quieta, con Kino en su sitio, y la barra sigue abajo.
4. **Después la vida:** la gente, los carros, los relieves, las voces y lo demás llegan mientras se ve la ciudad. Cuando todo está,
   la barra se va y se puede jugar.
5. **Nada de tirones:** la carga se parte en pasos y entre uno y otro la pantalla respira. El menú responde siempre.

## Caminos considerados

- **Hornear el atlas y la malla en un archivo** hecho al publicar: lo más rápido de todo, pero son varios MB más para bajar, y un paso que
  puede quedar viejo cuando cambie el mapa. Queda para después si hace falta.
- **Pasar la carga a un hilo aparte (worker):** deja libre la pantalla, pero hay que partir en dos todo lo que hoy comparte datos. Mucho cambio
  para lo que se gana con los pasos.
- **Pasos con respiro** en el mismo hilo: elegido.

## Cómo se comprueba

En el Redmi, tres veces, con la 0.7.0 de control: desde que se ve algo hasta jugar, ninguna pausa de más de 200 ms (hoy 5.400); la ciudad
a la vista antes de 3 s; jugar antes que hoy. La ciudad que resulta es la misma: mismas mallas, mismas personas, mismos carros.
