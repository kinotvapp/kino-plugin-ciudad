// The story's people and missions, data only; story.mjs says what the shapes mean.
// CAST: who takes part, by their id in homes.json, the map cell where each stands and how the maps call them.
export const CAST = {
  carlos: { id: 2416, c: 230, r: 66, name: { es: "Don Carlos", en: "Don Carlos" } },
  esperanza: { id: 6257, c: 377, r: 129, name: { es: "Doña Esperanza", en: "Doña Esperanza" } },
};

// In the order they are offered. They are saved by id, so later ones can be put before these.
export const MISSIONS = [{
  id: "mandado",
  name: { es: "El mandado", en: "The errand" },
  giver: "carlos",
  thing: { es: "un mercado", en: "a bag of groceries" },
  offer: [
    { es: "Kino, justo a usted lo estaba esperando.", en: "Kino, just who I was waiting for." },
    { es: "Necesito llevar este mercado a San Cristóbal, donde doña Esperanza. Son $ 15.000. ¿Me hace el favor?", en: "I need these groceries taken to doña Esperanza, in San Cristóbal. It pays $ 15.000. Will you do it?" },
  ],
  accept: { text: { es: "De una.", en: "Sure." }, reply: { es: "Tenga cuidado con los huevos.", en: "Mind the eggs." } },
  decline: { text: { es: "Ahora no puedo.", en: "Not right now." }, reply: { es: "Bueno, aquí lo espero.", en: "All right, I'll be here." } },
  steps: [
    { kind: "ir", c: 377, r: 129, near: 24, goal: { es: "Lleve el mercado a San Cristóbal", en: "Take the groceries to San Cristóbal" } },
    {
      kind: "entregar", who: "esperanza",
      goal: { es: "Entréguele el mercado a doña Esperanza", en: "Give doña Esperanza the groceries" },
      lines: [
        { es: "Pase, Kino. Lo estaba esperando.", en: "Come in, Kino. I was expecting you." },
        { es: "Lo del trabajo, qué pesar. Tan bueno que era usted con los computadores.", en: "Such a shame about your job. You were so good with computers." },
        { es: "Tenga, lo que don Carlos le prometió.", en: "Here, what don Carlos promised you." },
      ],
    },
  ],
  pay: 15000,
}];
