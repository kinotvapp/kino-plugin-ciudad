# El mapa, el minimapa y la guía hasta el destino

Pedido del dueño (24 de diciembre de 2026): un minimapa al estilo de GTA; al tocarlo se abre un mapa bonito donde escoge a dónde ir, con las
tiendas y los sitios de interés, y con las misiones disponibles, principales y secundarias. Y que una flecha o un camino lo guíe hasta allá, a
pie o manejando.

Marcas: **[D]** lo dijo o lo escogió el dueño. **[P]** propuesta de esta sesión, para que la corrija al leer.

Así se ve: `docs/arte/mapa.jpg` (el mapa; el minimapa y la guía a pie; lo mismo en carro). Es un montaje sobre fotos del juego con los datos reales
de la ciudad. Sus dos misiones secundarias son inventadas, y la cruz roja y el escudo azul no van: valen los letreros de la calle.

## Intención

Hoy no hay ningún mapa. Una flecha amarilla en el borde apunta en línea recta a la misión, sin contar con las calles; para encontrar
cualquier otra cosa hay que recordar la ciudad, que mide 1.200 por 816 metros y tiene más de 100 negocios. Con el mapa, quien juega sabe
dónde está, descubre qué hay y llega.

"Escoge lo más lindo", dijo al ver los bocetos: la belleza cuenta tanto como la función.

## Metas

- Llegar a cualquier sitio de la ciudad sin conocerla, a pie o manejando, siguiendo el piso.
- Ver de un vistazo qué misiones hay y dónde.
- Que se sienta parte del juego: el mismo dorado, el mismo vidrio y los mismos letreros de las tiendas de la calle.

## Fuera de esta entrega

Crear misiones secundarias (trabajo aparte; aquí solo queda su sitio). Policías, carros o vecinos en el minimapa. Sugerir TransmiKino.
Descubrir el mapa de a poco: se ve completo desde el comienzo. Marcadores guardados. Abrir el mapa desde los tótems. Voz que indique.
Control remoto y TV.

## Lo que no puede pasar

- Que el juego pierda fluidez en el Redmi, que ya usa su GPU casi al tope.
- Que el minimapa estorbe para caminar, pelear, hablar o comprar.
- Que la guía mande por donde no se puede: un muro, el lago, una calle en contravía o un andén en carro.
- Que tape o empuje lo que ya hay: salud, plata, estrellas, botones, nombre de la calle.

## El minimapa

- **Dónde va:** redondo, arriba a la derecha, de unas 104 unidades de ancho. El dueño pidió escoger lo más lindo [D]; primero se propuso a la
  izquierda, pero ahí va la esquina nueva de la salud, la plata y las estrellas (rama `feat/hud-dorado`, 150 x 56 unidades), y los dos
  círculos apilados llenaban el lado del pulgar. **[P]**
- **Qué muestra:** la ciudad alrededor, con Kino en el centro como una flecha blanca que apunta hacia donde mira o maneja; el camino dorado; los
  sitios cercanos; las misiones; el destino. Lo que queda fuera se pega al borde, en su dirección: el destino y las misiones, no las tiendas.
- **No gira**, porque la cámara tampoco. Va inclinado los mismos 7 grados (`TURNED`), para que sus calles queden paralelas a las de la
  pantalla. Una "N" pequeña marca el norte, que en esta ciudad queda a la izquierda. **[P]**
- **Manejando muestra más terreno** que a pie. **[P]**
- **Tocarlo abre el mapa [D].** En el computador también con la tecla M, que se ve escrita en su borde.
- **Queda por debajo de todo lo demás:** cualquier panel, ficha, charla o letrero que salga ahí lo tapa. No se ve cuando Kino está desmayado,
  hundiéndose, detenido, en una charla o dentro del cine. Tampoco en las plataformas de TransmiKino, donde los botones de subir y viajar y sus
  letreros ocupan ese lado; dentro del bus vuelve a verse. **[P]**

**El renglón de abajo.** Pegado debajo del minimapa hay un solo cuadro de vidrio, que reemplaza al del objetivo de la misión de hoy (arriba a la
derecha, `story-hud.mjs`): **[P]**

- con un destino: la flecha del próximo giro (como se ve en la pantalla, no la izquierda de Kino), el nombre y los metros que faltan, de 10 en 10;
- con una misión en curso y sin destino propio: la misma flecha, el objetivo en dos renglones a lo sumo, los metros y lo que lleva;
- sin nada de eso, no sale.

La flecha amarilla del borde no se mete debajo del minimapa ni del cuadro.

## El mapa grande

- **Estilo [D]:** "noche dorada", a pantalla completa: fondo azul noche, calles claras, avenidas más claras, parques verdes, agua azul, las dos
  líneas de TransmiKino (Caracas y Carrera 30) en rojo, los barrios en dorado.
- **La ciudad se detiene** mientras está abierto, también la hora y la policía. Se puede abrir en plena persecución, como en GTA. **[P]**
- Abre centrado en Kino. Se arrastra con un dedo; se acerca con dos, con los botones + y −, o con la rueda del ratón: desde la ciudad entera
  hasta unas pocas cuadras. No se sale de la ciudad.
- **Los sitios** salen con el mismo letrero que tienen en la calle, también el hospital (cruz azul), el puesto de salud (verde) y la policía (estrella
  blanca en verde). Nunca una cruz roja: es un emblema protegido (`city-art.mjs`). A los que no tienen letrero (parques, plazas, canchas, lagos,
  estaciones, catedral, Capitolio, Alcaldía, hotel) se les dibuja uno por código, con el mismo estilo; el dueño los ve en la primera prueba. **[P]**
- De lejos se ven los más importantes, separados para que no se amontonen; al acercar aparecen los demás, y de cerca, sus nombres.
- **Filtros**, arriba: Tiendas, Comida, Salud, Transporte, Parques y Más. Sin ninguno prendido hay de todo un poco; con uno, todos los de esa
  clase y nada más. Uno a la vez. **[P]**

| Filtro | Qué trae (los `kind` de `places.mjs`) |
|---|---|
| Tiendas | tienda, super, market |
| Comida | panaderia, corrientazo, cafe |
| Salud | drogueria, hospital, health-post |
| Transporte | estaciones y portales de TransmiKino, gasolinera, taller |
| Parques | park, plaza, court, lake |
| Más | banco, cine, police, police-post, church, iglesia, museum, library, school, hotel, city-hall, congress, airport |

  Los puestos callejeros, juegos infantiles, gimnasios, muelles, bodegas y edificios de oficinas no salen. `workplaces()` parte un mismo lugar en
  pedazos (hoy da 46 plazas y 9 lagos), y las 15 estaciones y portales del mapa son 11 lugares: en el mapa hay **una marca por nombre y barrio**,
  en el
  pedazo más grande. La guía lleva al punto alcanzable de ese pedazo que quede más cerca, no a su centro. **[P]**
- **Las misiones [D]**, en un cuadro a la izquierda y como marcas en el mapa: la principal con un rombo dorado y "!", las secundarias con un
  círculo turquesa y una estrella. Cada una con su nombre, con quién es y a cuántos metros. Sale la que está en curso o la que se ofrece.
  "Secundarias" no aparece mientras no haya ninguna. **[P]**
- **Escoger a dónde ir [D]:** tocar un sitio, una misión o cualquier punto. Abajo sale un cuadro con su letrero, nombre, barrio y metros ("a pie" o
  "en carro", según vaya), y el camino se dibuja en el mapa. El botón dorado **Llévame** lo fija y cierra el mapa. Si ya es el destino, el
  botón dice **Quitar**. Un punto cualquiera se llama por su calle ("Calle 13 con Carrera 7").
- **Se cierra** con la X, con Atrás, con Esc o con M, sin cambiar el destino.
- En el computador: WASD o flechas lo mueven, E es el botón dorado, 1 a 6 los filtros; cada tecla se ve en su botón.

## La guía

- **Camino pintado en el piso [D]:** flechas doradas, traslúcidas (al 55 %: lo pidió el dueño el 24 de diciembre de 2026), sobre una banda suave, por delante de Kino, hasta donde alcanza la pantalla. Van debajo de la
  gente, los carros y los techos. De noche se ven igual de claras.
- **A pie** va por andenes, senderos y cebras. **Manejando**, por el carril y en el sentido de la calle, sin usar el carril de los buses. Kino sigue
  libre: puede cruzar por donde quiera.
- **Si se desvía, se calcula de nuevo**, y también al subirse o bajarse de un carro. No parpadea por apartarse un poco. **[P]**
- **Llega** a unos 15 metros de la puerta, o al entrar si es un parque, una plaza o una cancha: el camino se borra, suena algo corto y el renglón
  dice "Llegó" un momento. Si el carril más cercano queda
  lejos de la puerta, el camino del carro termina ahí, y al bajarse sigue a pie. **[P]**
- **Un punto adonde no se llega** (un techo, el lago, el monte) se cambia por el sitio alcanzable más cercano, y ahí se ve la marca.
- **Las misiones guían solas:** con una en curso y sin destino propio, el camino lleva a su siguiente paso. Un destino escogido a mano manda; al
  llegar o quitarlo, vuelve el de la misión. El de la misión también se puede **Quitar** desde el mapa: queda apagado hasta su siguiente paso, o hasta
  que toque **Llévame** otra vez. **[P]**
- **En TransmiKino la guía espera:** se guarda el destino, no hay camino en el piso ni flecha de giro, no se recalcula, y pasar cerca no cuenta como
  llegar. Al bajarse, sigue desde ahí. Igual con el viaje rápido. **[P]**
- **La flecha amarilla del borde** sale solo con una misión en curso y cuando no hay camino en el piso. Con una misión apenas ofrecida no hay
  flecha: queda la marca "!" sobre quien la ofrece cuando está a la vista, y la suya en el minimapa. Lo decidió el dueño el 24 de diciembre de
  2026: "Que salga cuando reciba una carrera de un taxi o que en el minimapa elija un punto a el que quiero ir, o en una misión activa". **[D]**
- El destino escogido no se guarda al cerrar el juego. **[P]**

## Las formas de construirlo

**El dibujo del mapa**

| | Forma | A favor y en contra |
|---|---|---|
| **A, escogida [P]** | Una imagen ya hecha, sacada del mapa de la ciudad con una herramienta | Se ve como los bocetos y casi no cuesta en el celular. Hay que rehacerla cuando cambie la ciudad: una prueba lo avisa |
| B | Pintarla en el celular al cargar | Siempre al día, pero alarga la carga, que costó mucho bajar |
| C | La ciudad real vista de muy alto | Muy vistosa, pero es dibujarla dos veces en un GPU que ya va al tope |

**La guía.** Escogida [D]: el camino en el piso. Se descartó una sola flecha junto a Kino: menos clara en las esquinas.

**El sitio.** Arriba a la derecha. Se descartó abajo a la izquierda, como GTA V, porque ahí va el pulgar que mueve a Kino; y arriba a la
izquierda, debajo
de la salud, porque amontona.

## Lo que ya existe y se usa

- `places.mjs`: `workplaces()` da los sitios con `kind`, nombre, puerta y barrio; `whereIs` y `zoneAt`, la calle y el barrio de un punto. Las
  estaciones y portales están en los objetos del mapa (`station`, `portal`).
- `ways.mjs`: `wayBetween` da el camino a pie. Lo usan los vecinos; empieza y termina en un andén o sendero, y Kino puede estar en la calle.
  Corre de un tirón (hasta unos 40 ms en un celular): para la guía sirve `ask()`, que se reparte en varios cuadros.
- `lanes.mjs`: los carriles con su sentido (`nodes[i].next`). No hay un camino largo en carro: el de `emergency.mjs` llega a 90 celdas.
- `story.mjs`: `mission`, `target` y `goal`. `mission` es solo la que está en curso: hay que exponer también la que se ofrece, con su nombre y
  quién la da. `story-hud.mjs` pinta el objetivo y la flecha del borde.
- `gl.quad` antes de la primera sombra queda en el piso, bajo la gente (así van los billetes de `purse.mjs`). `gl.stamp` agrega un dibujo a la hoja.
  Pero ese dibujo no se mezcla: lo menos de medio transparente se borra y lo demás sale macizo. La banda suave pide otra cosa (`soft`, de
  `ground.mjs`, es
  fija). Si mezclarla cuesta fluidez, quedan solo las flechas.
- `ui-look.mjs`: dorado, vidrio y letras. Los letreros de las tiendas están en `city-art.mjs`.

Medido en este computador: un camino a pie de 708 m, 6 ms; uno en carro de 873 m, 21 ms sin optimizar. La imagen del mapa en WebP pesa
unos 94 KB a 6 píxeles por celda (2400x1632, 15,7 MB ya abierta) y 104 KB a 8 (3200x2176, 28 MB: se pasa del tope de memoria).

## Restricciones

- **Fluidez:** 58 cuadros o más y p95 bajo 20 ms en el Redmi, medido contra la 0.12.1 en la misma tanda, a pie, en carro y de noche. `#ui` se
  repinta entero cuando algo cambia, y ya lo hace en cada cuadro mientras el pulgar mueve la palanca. El minimapa no puede sumar otro repintado
  entero: en carro con teclado, o en el bus, hoy no lo hay.
- **Ningún cálculo de camino detiene un cuadro:** más de 4 ms en el Redmi se reparte en varios.
- **Los dibujos por cuadro tienen tope** (191, `main.js`, `free`): las flechas del piso usan pocos y cuentan en él.
- **Memoria:** la imagen del mapa, ya abierta, 16 MB como mucho. Se carga después de que la ciudad se vea: no alarga la carga.
- **Archivos:** Kino acepta 200 por juego y en `main` hay 199. Son unos 4 nuevos, y esperan a que `feat/sonidos-juntos` (176) llegue a `main`. También
  `feat/hud-dorado`, que cambia la esquina de la salud y los botones redondos.
- **Un solo código** para Kino y la web. Todo texto en español e inglés. Sin dependencias nuevas.
- En `main.js`, solo líneas sueltas: hay otras ramas vivas ahí. No se tocan `shopping.mjs`, `movies.mjs` ni `address-panel.mjs`.
- Las partes que se tocan miden al menos 44 px de pantalla en el celular. El mapa funciona en 640x360 y en 800x360.

## Cómo se comprueba

- **Datos:** ningún nombre sale dos veces en un barrio, salvo los negocios; todo sitio del mapa tiene letrero, nombre en los dos idiomas y camino
  a pie desde el comienzo del juego; todo sitio tiene camino en
  carro hasta un carril cercano. La imagen corresponde al mapa actual de la ciudad.
- **Caminos:** ninguno pasa por una celda prohibida, va en contravía ni usa el carril de los buses; desviarse, subirse, bajarse y llegar; un
  destino en el
  lago, en un techo y en el sitio donde ya está Kino.
- **Pantalla:** un toque en el minimapa abre el mapa y no mueve a Kino; con el mapa abierto la hora no avanza; cerrar no cambia el destino; las
  estrellas, la plata y la
  salud quedan libres; cada tecla hace lo suyo.
- **En el Redmi:** la fluidez de arriba, y el dueño llega a tres sitios que no conoce, uno en carro, sin ayuda.

## Queda en manos de quien construya

Los tonos exactos, el ancho y la separación de las flechas, su animación, los niveles de acercamiento, cuántos sitios por nivel, cuándo se considera
que se desvió, los sonidos (de los que ya hay) y cómo se reparte el código.
