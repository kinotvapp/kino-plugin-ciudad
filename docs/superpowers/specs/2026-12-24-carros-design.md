# Cada carro de su color, y ocho modelos nuevos

Pedido del dueño (24 de diciembre de 2026): "tenemos varios de diferentes colores, podríamos aplicar esta misma técnica para sacar más variados?".
Aprobó la muestra (`carros-propuesta.png`: "sí, haz eso") y entregó tres hojas de ocho modelos: cerrados, con la puerta abierta y chocados.

## Cómo se ve
- Todo lo que no es de servicio sale en la calle y parqueado con su propio color: sedán, camioneta, moto (y su casco), cabina del camión y los ocho nuevos.
- Taxi, patrulla, ambulancia, buseta y TransmiKino conservan el suyo.
- Un carro no cambia de color mientras exista: al abrir la puerta, al chocarse, al robarlo, al dejarlo parqueado y al volver a él.
- Muchos blancos, grises, plata y negros, como en Bogotá; los vivos, menos.

## Cómo se hace
- **En la hoja la pintura es verde.** Un punto de pintura se guarda como (s, s + w, s): w, cuánta pintura se ve con su luz; s, el brillo blanco
  encima. El juego lee w = g - max(r, b), se lo quita al verde y pone w * 1.7 del color. Nada de una segunda imagen. Solo lo hace con los dibujos
  marcados `paint: true`: la franja verde de la patrulla y las busetas no se tocan.
- **Modelos** (id, largo x ancho en unidades del mundo; ancho con espejos, 31 a lo sumo): hatchback 49, classic 57.2, pickup 57.6, sport 57,
  jeep 57.6, minivan 57.6 (ninguno más largo que el sedán: se meten en los buses y en el andén), crossover 56.7, convertible 57.6; el ancho, el que dé su dibujo. `sedan-red`, `sedan-blue` y `sedan-silver` pasan a ser uno,
  `sedan`; `suv-black` pasa a `suv`.
- **Peso en el tráfico**: taxi 4 y los demás de servicio como hoy (que el taxi siga siendo uno de cada cinco); sedan 3, hatchback 3, crossover 2, suv 1.5,
  minivan 1, pickup 1, classic 0.6, jeep 0.8, sport 0.3, convertible 0.3.
- **El color se saca del nombre del carro** (su uid, o el id del mapa), sin gastar números al azar del tráfico.
- **Los parqueados** del mapa (congelado) dicen `sedan-red`...: se traducen a `sedan` pintado de ese color, o de otro; nunca un modelo más largo que el del mapa.

## Límites
Un archivo nuevo en `game/` a lo sumo (`paint.mjs`). La hoja sigue de 1024 x 1024 si cabe. Ni un dibujo más por cuadro. Tiene que verse bien con números
de 16 bits en el sombreador (Adreno).
