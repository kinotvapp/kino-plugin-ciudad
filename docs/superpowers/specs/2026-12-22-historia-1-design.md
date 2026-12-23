# La historia de Kino, primera entrega: "El rebusque"

Fecha: 2026-12-22. Estado: aprobado por el dueño el 2026-12-22. Rama: `feat/historia`.

Marcas: **[D]** lo dijo o lo aprobó el dueño. **[P]** propuesta de esta sesión, por confirmar al leer.

## Intención

La ciudad ya tiene vida; le falta una historia [D]. Kino es un programador al que la IA reemplazó: sin plata, sin novia, se mete en
problemas por dinero, y tras muchas misiones ayuda a acabar con la IA [D].

El secreto: la IA está conectada con las personas, por eso todos saben de todos y todos los policías conocen a Kino. Controla hasta el
día y la noche. Al final se apaga y la gente vuelve a ser normal y contesta distinto. ClaudIA sigue funcionando por detrás: solo se
va en el argumento [D].

Ella, la que Kino quiere, también está conectada y él no lo sabe. Al apagar la IA, él tiene que conquistarla de verdad [D].

## La historia completa [D]

1. **Reemplazado.** Pierde el trabajo, debe el arriendo, nadie lo contrata. Desconocidos lo saludan por su nombre.
2. **El rebusque.** Trabajos honestos que pagan poco, luego uno sin preguntas. La conoce a ella.
3. **En problemas.** Cobrar, robar, escapar. Toda la ciudad se entera de lo que hace.
4. **La conexión.** Descubre que la IA une a todos, también a ella.
5. **El apagón.** La apaga barrio por barrio, primero San Cristóbal y de último Chicó. Oscuridad, el primer amanecer de verdad, y ella
   pregunta: "¿Nos conocemos?". La ciudad sigue abierta.

## Las entregas, en orden [D]

1. **Esta**, en dos pasos, porque el dueño pidió tener primero el sistema:
   - **1a. El sistema de misiones:** el motor, las piezas `ir`, `hablar` y `entregar`, la flecha, el objetivo, la paga y el guardado.
     Se prueba con una sola misión completa, "El mandado" (la 3), jugable en el celular. El dueño la juega y da el visto bueno.
   - **1b. La historia:** las otras ocho misiones y las piezas que les faltan (`vender`, `cobrar`, `quitar`, `escapar`, `escena`), una
     por una sobre ese sistema.
2. Todos conectados: lo que saben vecinos y policías, y la IA moviendo la hora.
3. Robar carros y venderlos. Que Kino maneje lo hace la sesión "Habitantes de la ciudad" (Tarea 20 de su plan, `feat/fichas`); aquí va
   solo la venta en el taller y sus misiones.
4. La conexión, el apagón y el final (partes 4 y 5).

Cada una tendrá su propio diseño.

## Metas de esta entrega

- Nueve misiones que se juegan de principio a fin en unos 40 a 60 minutos.
- Agregar una misión es agregar datos, no código, salvo que pida una pieza nueva.
- Se puede dejar una misión a medias, pasear, cerrar el juego y seguir donde iba.
- Quien juega sospecha que algo raro pasa, sin que nadie se lo explique.

## Fuera de esta entrega

Manejar, robar carros, la revelación, el apagón, que la IA cambie la hora, un taller que compre cosas, voces, varios finales, misiones
inventadas por ClaudIA.

## Lo que no puede pasar

- Que la historia estorbe: la ciudad libre funciona igual con o sin misión.
- Que se delate el secreto. En esta entrega nadie dice "conectados" ni "la IA controla".
- Armas, sangre, drogas o matar por encargo [P]. El tono es de caricatura, como ya pide el plan de la policía.
- Que una misión quede imposible porque alguien se ahogó, está en el piso o no está en su sitio.

## El reparto

Son habitantes que ya existen en `homes.json`, con su nombre, casa y oficio. Se usan por id y no se les cambia nada: ese archivo está
congelado. Celdas en columna,fila.

| Personaje | Id | Quién es hoy en la ciudad | En la historia [P] | Dónde se encuentra |
|---|---|---|---|---|
| **Angie Bohórquez Torres**, 28 | 4237 | Dueña de una librería, soltera, "buena para escuchar", sueña con conocer el mar | **Ella** | Librería, Carrera 15 # 12-08 (280,140) |
| **Dayana Sánchez Mendoza**, 31 | 1662 | Busca trabajo de ingeniera de sistemas | Excompañera de Kino, despedida el mismo día | Frente a su casa: `x, y` de `places.homeOf(1662)` |
| **Olga Lucía Mejía Murillo**, 40 | 2162 | Dueña de un taller de mecánica | Le arrienda una pieza a Kino. En la entrega 3, su taller compra los carros | Su puerta (228,71); taller (236,66) |
| **Carlos Arbeláez Rodríguez**, 56 | 2416 | Tendero | El primer trabajo honesto | Tienda (230,66) |
| **Ómar Camacho Rojas**, 52 | 1936 | Farmaceuta, desconfiado y orgulloso | **Don Ómar**, prestamista gota a gota | Droguería (288,61) |
| **Esperanza Peña Valencia**, 71 | 6257 | Vendedora de obleas en San Cristóbal | Recibe el primer mandado | Su puerta (377,129) |
| **Leonardo Riaño Zapata**, 59 | 2170 | Vende arepas. "Un cliente fijo siempre le paga mañana" | Deudor que paga | Su puesto (211,63) |
| **Adriana Bernal Moreno**, 53 | 616 | Vende helados. "Un desconocido la saludó por el nombre" | Deudora que ruega | Su puesto (234,54) |
| **Iván Sánchez Lozano**, 37 | 3397 | Vende helados en Restrepo | Deudor que pelea | Su puesto (310,100) |
| **Juan Sebastián Hernández**, 22 | 2245 | Vende frutas en San Cristóbal | Deudor que huye | Su puesto (343,84) |

Kino vive en la casa de Olga Lucía. No se agrega ninguna casa.

La puerta de Dayana no se fija por celda: el dueño aprobó rehacer las calles de La Candelaria (celdas 200-300 por 0-57) y puede cambiarle la
casa y la dirección. Al programar se lee de `places.homeOf(1662)`: sus `x, y` son la celda del andén donde se sale a la calle; `door` puede
quedar a dos celdas, donde no se llega a pie.

Las celdas de los puestos son donde se para quien vende, según `places.postOf(id)`; al programar se leen de ahí. Los cambios de mapa se le
piden a la sesión "Planificación de tipos de tiendas y negocios". Los carros robados se venden parando en el carril junto al taller
(columna 234, filas 64 a 69): no hace falta una bahía.

## Las misiones [P]

La deuda con Olga Lucía es de tres meses: **$ 600.000**, alcanzable con lo que pagan las misiones y unos tintos. Kino le abona
hablándole, lo que quiera y cuando quiera. No crece ni bloquea la historia; al llegar a cero, ella se lo agradece con una escena
corta. [D] Los montos son de partida y se ajustan jugando.

### Parte 1. Reemplazado

**1. El último día.** Escena corta en el Centro, donde hoy empieza el juego: "Gracias por todo, Kino. Desde mañana lo hace la IA." Va
a la puerta de Dayana, a quien también despidieron. Luego a su casa, donde Olga Lucía le cobra. *Enseña a seguir la flecha y hablar.*

**2. Hoja de vida.** Pide trabajo en tres sitios: un banco, una oficina y el cine. En los tres lo rechazan con **la misma frase,
palabra por palabra**: "Su perfil es muy interesante, Kino, pero ya tenemos quien lo haga." Él nunca dijo su nombre. *Primera pista.*

**3. El mandado.** Don Carlos le paga por llevar un mercado hasta San Cristóbal. Doña Esperanza abre antes de que toque: "Pase, Kino.
Lo del trabajo, qué pesar." Paga **$ 15.000**. *Muestra lo grande que es la ciudad.*

### Parte 2. El rebusque

**4. Tinto, a mil quinientos.** Vende tinto con un termo por el Centro: se acerca a la gente y ofrece. Unos compran y otros no. Meta: 8
tintos en tres horas de la ciudad (tres minutos de juego), a cualquier hora del día. Paga **$ 12.000**, y puede repetirlo cuando quiera.

**5. La librería.** El último tinto es para Angie. Ella ya sabe cómo le gusta el café y qué libro busca. Hablan, y ella le pide
llevarle un libro a una clienta. Al volver, él le cuenta un secreto: **"Nunca he visto el mar"**. *El jugador debe encariñarse, y la
frase vuelve al final.*

**6. Sin preguntas.** Don Ómar paga **$ 120.000** por llevar una caja a Chapinero. A mitad de camino la policía lo busca y hay que
perderla. *Sube la plata y sube el riesgo.*

### Parte 3. En problemas

**7. Los cobros.** Cuatro vendedores le deben a Don Ómar, $ 60.000 cada uno, en el orden que quiera:

| Vendedor | Qué hace | Qué puede hacer Kino |
|---|---|---|
| Leonardo | Paga con billetes chiquitos | Recibir |
| Adriana | Ruega: es la plata del arriendo | Cobrarle, o poner él los $ 60.000 |
| Iván | Pelea hasta el final | Ganarle |
| Juan Sebastián | Sale corriendo | Alcanzarlo |

Kino gana **$ 80.000**. Lo que haga con Adriana se guarda, porque importará en el final.

**8. Lo ajeno.** Alguien en Chicó le quedó mal a Don Ómar: hay que quitarle un maletín (lo suelta si cae o si sale corriendo) y volver al Centro con la policía detrás. Paga
**$ 250.000**. Dentro hay **piezas de antena**, iguales a lo que llevaba la caja. Kino no entiende para qué son. *Pista: ha estado
ayudando a crecer a la IA. Se revela en la entrega 4.*

**9. Nunca he visto el mar.** Kino va a dejar el trabajo. Don Ómar no se sorprende y le dice: "Usted que nunca ha visto el mar, Kino,
¿a dónde se va a ir?". **Solo se lo había contado a Angie.** Va corriendo a la librería, y está cerrada. Fin de la entrega:
"Continuará". La ciudad sigue libre.

## Cómo se ve jugando

```
[cara][batería]  $ 20.000                    ┌──────────────────────┐
                                             │ Lleva el mercado     │
                                             │ a San Cristóbal      │
                                             └──────────────────────┘
                       Kino                                      ➤
   (palanca)                                                 (puño)
```

- **El objetivo**, una frase corta arriba a la derecha.
- **Una flecha** en el borde que apunta al sitio. Cuando el sitio está en pantalla, una marca sobre la persona o el lugar.
- **Quien tiene una misión** lleva una marca sobre la cabeza. Se empieza hablándole.
- **Los diálogos** usan la caja de charlas que ya existe (`talking.mjs`, rama `fic-t7b`).
- **Al terminar:** el nombre de la misión, lo ganado y un sonido.
- **En el menú del juego:** la misión actual y la deuda. No hay pantalla de pausa nueva ni "dejar misión": basta con irse a pasear.
- Nada tapa la batería, la plata, la palanca ni el puño.

## Las formas de construirlo

| | Forma | A favor y en contra |
|---|---|---|
| **A, escogida [D]** | Una lista de pasos con piezas repetibles | Agregar misiones es fácil. Pueden parecerse si no se cuidan los diálogos |
| B | Cada misión programada aparte | Momentos únicos, pero cada una cuesta mucho y falla más fácil |
| C | ClaudIA las inventa | No se acaban, pero la historia se contradice y sin internet no hay misiones |

Los momentos importantes se escriben a mano. Los diálogos de la historia **no** pasan por ClaudIA; las charlas libres siguen como
están [D].

## Las piezas

| Pieza | Termina cuando | La usan |
|---|---|---|
| `ir` | Kino llega al sitio | Todas |
| `hablar` | Se acaba el diálogo; puede tener opciones que se guardan | Todas |
| `entregar` | Llega con la cosa y habla | 3, 5, 6, 8 |
| `vender` | Vende N antes de una hora | 4 |
| `cobrar` | Recibe la plata: paga, ruega, pelea o huye | 7 |
| `quitar` | La persona cae o huye, suelta la cosa y Kino la recoge | 8 |
| `escapar` | La policía lo pierde de vista una vez, o acepta un soborno | 6, 8 |
| `escena` | Termina una secuencia corta de texto e imagen | 1, 9 |

- `game/story-data.mjs`: el reparto, las misiones y los textos. Solo datos.
- `game/story.mjs`: en qué misión y paso va, qué se cumplió, qué se guarda. Sin pantalla ni dibujo, para poder probarlo con `node --test`.
- `game/story-hud.mjs`: objetivo, flecha, marcas y aviso final.
- `main.js` solo los conecta, como a los demás módulos.

## Reglas

- **Una misión a la vez**, en orden. Vender tinto se repite aparte.
- **Fallar no castiga de más:** si Kino se apaga o pasa la noche en la estación, repite el paso, no la misión. Lo que llevaba no se
  pierde. Si se acaba el tiempo de vender, vuelve a
  empezar cuando quiera. En la estación rigen las reglas de siempre de la ciudad.
- **El personaje siempre está:** mientras un paso lo necesita, se le trae a su sitio y se queda ahí, fuera de su rutina. Se hace como
  la policía con sus agentes (`arrive`, `hold`, `release` en `fic-t9`), y aparece fuera de la vista.
- **El reparto no se pierde:** sus diez personas no se pueden ahogar: salen del agua. Si en una partida vieja alguna ya se había
  ahogado, vuelve al empezar la historia y se borra ese duelo. Los demás ahogados siguen como hoy. Si está en el piso, el
  paso espera a que se levante. Si está bravo con Kino, igual habla de la misión.
- **Los horarios no bloquean:** los sitios de la historia atienden a cualquier hora, salvo la librería al final de la misión 9.
- **La plata** pasa por `money.wallet` (`earn` y `pay`), para que la pantalla muestre lo que entra y sale.
- **La policía** de las misiones 6 y 8 es la misma de la ciudad. No se crea otra: se le agrega que la historia pueda dar un aviso sin
  víctima ni testigo.
- **Se guarda** en `kino.storage`, clave `ciudad.story`: versión, misión, paso, decisiones y deuda. Lo dañado empieza de cero; si no
  se pudo leer, no se escribe encima. Así lo hacen `clock.mjs` y `money.mjs`.
- **Quien ya jugaba** conserva todo y la historia empieza la próxima vez que entre.
- **Dos idiomas:** todo texto en español e inglés. Kino y los vecinos se tratan de usted.
- **Rendimiento:** nada nuevo se calcula por cuadro para toda la ciudad, y no se crean objetos en cada cuadro.
- **Dibujos:** ninguno nuevo es obligatorio. La flecha, las marcas y la caja se hacen por código. Si luego se quieren retratos para los
  diálogos, van juntos a `docs/arte/pendientes.md`.

## De qué depende

Las ramas de otras sesiones no se tocan. Cuando estén en `main`, la historia les hace ampliaciones pequeñas en vez de duplicarlas.

| Rama | Aporta | Lo que hay que ampliarle | La necesita |
|---|---|---|---|
| `fic-t7b` | La caja de charlas (`talking.mjs`) | Un diálogo escrito con opciones que avise qué se escogió; hablar con alguien retenido por la historia, aunque esté bravo o asustado | 1a |
| `fic-t9` | `arrive` y `skipTo`; la policía (`police.mjs`), que aún no está conectada en `main.js` | El aviso de la historia. Conectarla le toca a esa sesión | 1a (`arrive`), misiones 6 y 8 |
| `fic-next` | Los vendedores en sus puestos | Nada | Misión 7 |
| `fic-live` | Las rutinas | Que respeten a quien la historia tiene retenido | Al unirse |

En `fight.mjs`, la historia puede fijar que alguien pelee hasta el final: hoy Iván huiría al primer golpe.

`story.mjs` y `story-data.mjs` pueden empezar antes, porque no dependen de ninguna.

## Decisiones de esta sesión tras la revisión

Un revisor comparó el diseño con el código. De ahí salieron: vender por tiempo y no antes del mediodía (esperar la mañana podía tomar
20 minutos), el reparto que no se ahoga, el soborno como escape válido, el maletín que se suelta al huir, y quitar la pausa y "dejar
misión".

## Cómo se comprueba

- **Datos:** todo id del reparto existe; todo sitio es alcanzable a pie desde el comienzo; todo texto está en los dos idiomas y cabe
  en su caja; ninguna misión tiene un paso sin salida.
- **Motor:** se simulan las nueve misiones completas; guardar y cargar en cada paso; apagarse, ir a la estación y ahogar a un
  personaje en cada paso; las dos decisiones con Adriana; datos guardados rotos.
- **En el Redmi:** las nueve jugadas de principio a fin, y los cuadros por segundo iguales a los de antes.
- **La prueba que importa:** alguien que no conoce la historia juega y, al terminar, pregunta cómo supo Don Ómar lo del mar.

## Queda en manos de quien construya

La redacción final de los diálogos dentro de este tono, los montos, los segundos, la forma de la flecha, qué banco, oficina y cine
se usan, y quién es la clienta de Angie y el dueño del maletín, siempre que vivan en la ciudad.
