// The cinema's films on the web page (docs/web-api.md), from the page's own server: what is in cinemas now, then one query for
// the rest of each. A source for films.mjs, which checks and cuts all of it; [] when anything fails.
import { createAsk } from "./web-ai.mjs";

const ID = /^tt\d{5,10}$/;
const QUERY = "query KinoCiudad($ids: [ID!]!) { titles(ids: $ids) { id titleText { text } releaseYear { year } ratingsSummary { aggregateRating } plot { plotText { plainText } } titleGenres { genres(limit: 5) { genre { text } } } principalCreditsV2 { grouping { text } credits(limit: 1) { name { nameText { text } } } } } }";
const list = (v) => (Array.isArray(v) ? v : []);

export function createWebFilms(o) {
  const ask = createAsk(o);
  return async () => {
    try {
      const top = list(JSON.parse(await ask("/api/imdb/top-grossing?n=8"))).filter((x) => typeof x?.id === "string" && ID.test(x.id));
      if (!top.length) return [];
      let nodes = [];
      try {
        nodes = list(JSON.parse(await ask("/api/imdb/gql", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: QUERY, variables: { ids: top.map((x) => x.id) } }) })).data?.titles);
      } catch { /* title and year only: films.mjs asks again in a day */ }
      return top.map((x) => {
        const n = nodes.find((m) => m?.id === x.id);
        return {
          title: n?.titleText?.text ?? x.title,
          year: n?.releaseYear?.year ?? x.year,
          genres: list(n?.titleGenres?.genres).map((g) => g?.genre?.text),
          rating: n?.ratingsSummary?.aggregateRating,
          director: list(n?.principalCreditsV2).find((g) => String(g?.grouping?.text).startsWith("Direc"))?.credits?.[0]?.name?.nameText?.text,
          overview: n?.plot?.plotText?.plainText,
        };
      });
    } catch { return []; }
  };
}
