# Entradas al frente y puertas que se abren

Pedido del dueño (23 y 24 de diciembre de 2026): todas las tiendas con la entrada hacia la cámara, "así tengamos que cambiar las
rutas de las personas"; una puerta corrediza que se abre cuando alguien entra y deja salir luz tenue de noche; en las casas,
puertas que se abren hacia afuera, también en las que hoy dan la espalda; las tapadas por otro edificio pasan al de adelante (sí
del dueño, 24 de diciembre); la puerta de las casas con patio da al patio, por donde los de la casa salen un rato y vuelven.

## Qué no cambia

`city.tmj`, `plates.json` y `homes.json`: los jugadores tienen partidas guardadas y el registro de vecinos está congelado. Los
objetos `door` del mapa son también la puerta de los apartamentos y la clave de los empleos. Por eso la entrada de una tienda es otra
cosa, que se calcula al cargar; su clave (`tipo x,y`) es la de siempre. Las herramientas (`tools/`) no la conocen.

## Caminos considerados

1. **Mover las puertas en el mapa.** Lo más directo, pero mover 17 deja a 46 personas sin empleo y a 65 sin casa. Descartado.
2. **Guardar las entradas en un archivo hecho por una herramienta.** Otro archivo que puede quedar viejo cuando cambie el mapa.
3. **Calcularlas al cargar, con el mapa y el suelo por donde se camina.** Elegido: puro, se prueba con números y no hay nada que
   congelar. Cuesta milisegundos.

## 1. Las entradas de las tiendas (`game/entrances.mjs`)

104 tiendas tienen una puerta donde alguien trabaja o compra (las otras 9 son avisos en casas, y nadie entra en ellas):

| Hoy | Cuántas | Qué se hace |
|---|---|---|
| Ya entran por el sur | 39 | nada |
| Andén al sur | 17 | la entrada pasa a ese lado, en la celda libre más cercana al centro |
| Pasto al sur | 2 | igual, con una losa delante |
| Otro edificio o un patio al sur | 46 | la tienda pasa a un tramo libre de fachada de su misma cuadra |

El tramo: dos celdas o más de fachada sur con andén delante, que no sean de otra tienda ni la puerta de nadie. Se reparten todas a la
vez, para que cada una quede lo más cerca posible de donde estaba. Si en la cuadra no hay, una celda de la fachada de una casa
(la tienda de barrio), que no sea su puerta ni su garaje. Si tampoco, la tienda se queda como está.

Se mueven con ella el aviso, el toldo, la luz y el nombre con que la gente dice dónde queda. Quien trabaja ahí llega a la entrada
nueva; quien vive en ese edificio sigue entrando por su puerta.

## 2. Las puertas (`game/doors.mjs`)

La puerta cerrada ya está en el dibujo de la fachada. Solo mientras se abre se pinta encima: el interior y sus hojas. Así lo que no
se mueve no cuesta nada.

- **Tiendas y portales:** corrediza. Dos hojas que se apartan hacia los lados y se esconden tras la pared; la de ladrillo tiene una.
- **Casas:** de bisagra, hacia afuera.
- Se abre sola cuando alguien va a entrar o a salir, y cuando Kino compra. Quien entra pasa por el umbral y la puerta se cierra detrás.
- De noche el interior está iluminado y por la puerta sale una luz tenue al andén, mientras esté abierta.

## 3. Las casas

Las 327 que muestran la puerta solo ganan la bisagra. De las otras 369: 38 con andén, la entrada pasa aquí; 143 con patio, puerta al
patio, por donde los de la casa salen un rato y vuelven; 90 con pasto, puerta y caminito donde se pueda; 98 tapadas, nada.

## Cómo se comprueba

- Con el mapa de verdad: cuántas entradas quedan de cada clase, todas al sur, todas alcanzables a pie desde donde se entraba antes,
  ninguna compartida, ninguna en la celda de un poste.
- El registro: mismas personas, casas, empleos, policías y conductores que antes.
- En imágenes, de día y de noche: una tienda de cada tipo de pared, alguien que entra y alguien que sale.
- En el Redmi, los seis sitios de siempre, con la 0.6.0 de control: 58 cuadros por segundo o más.

## Orden

Primero las tiendas y las puertas (1 y 2), que se pueden probar solas. Después las casas (3).
