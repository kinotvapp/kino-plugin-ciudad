# Iglesias, supermercados y bancos que sirven para algo

Pedido del dueño (24 de diciembre de 2026): dos o tres iglesias y tres o cuatro supermercados, "o al menos uno por cada sección de la
ciudad", con los logos que él pasó (`tools/signs/iglesia.png` y `tools/signs/super.png`), "y démosles uso a estos". Para los bancos, el
logo lo inventamos.

## Qué hay hoy

Ningún supermercado. Una iglesia, la Catedral, y 8 bancos: los vecinos van, pero Kino no puede hacer nada en ellos.

## Dónde

El mapa y `homes.json` siguen congelados: nadie pierde su casa ni su empleo. Se ponen al cargar, en fachadas libres, como las entradas
de las tiendas (`entrances.mjs`). Los sitios son fijos, escritos en una lista, y una prueba revisa que sigan siendo buenos.

| | Chapinero | Centro | Fontibón | Restrepo |
|---|---|---|---|---|
| Supermercado | sí | sí | sí | sí, en el primer piso de una casa |
| Iglesia | sí | | sí | sí, en el primer piso de una casa |

La Candelaria ya tiene la Catedral. En el Chicó y San Cristóbal todo son casas: quedan para después si hacen falta.

## Para qué sirven

- **Supermercado:** Kino compra comida, bebidas, curitas y ropa, más barato que en la tienda del barrio. Los vecinos hacen mercado ahí.
- **Iglesia:** la gente va al culto a sus horas. Kino puede entrar a descansar: recupera batería, gratis, una vez al día.
- **Banco:** Kino guarda plata y la saca. Lo guardado no se lo quitan cuando lo atrapan.

La iglesia se trata con respeto: ni robos, ni burlas en lo que dice la gente.

## Logos

Cada uno es una imagen suelta: cambiarlo es cambiar un archivo y volver a empacar.

## Queda para después

Robar el banco, cajeros con nombre propio en los supermercados (hay que agregarlos al registro) y sucursales en más barrios.
