import type { GraphPort } from '../../ports/graph.ts';
import { checkLimit, type SearchHit, type SearchPort } from '../../ports/search.ts';
import type { MemoryState } from './graph.ts';

// The stop words of the PostgreSQL spanish configuration, from its spanish.stop file. Words
// matching them are dropped from the query, as PostgreSQL drops them.
const STOP_WORDS = new Set(`
  de la que el en y a los del se las por un para con no una su al lo como más pero sus le ya o
  este sí porque esta entre cuando muy sin sobre también me hasta hay donde quien desde todo
  nos durante todos uno les ni contra otros ese eso ante ellos e esto mí antes algunos qué unos
  yo otro otras otra él tanto esa estos mucho quienes nada muchos cual poco ella estar estas
  algunas algo nosotros mi mis tú te ti tu tus ellas nosotras vosostros vosostras os mío mía
  míos mías tuyo tuya tuyos tuyas suyo suya suyos suyas nuestro nuestra nuestros nuestras
  vuestro vuestra vuestros vuestras esos esas estoy estás está estamos estáis están esté
  estés estemos estéis estén estaré estarás estará estaremos estaréis estarán estaría
  estarías estaríamos estaríais estarían estaba estabas estábamos estabais estaban estuve
  estuviste estuvo estuvimos estuvisteis estuvieron estuviera estuvieras estuviéramos
  estuvierais estuvieran estuviese estuvieses estuviésemos estuvieseis estuviesen estando estado
  estada estados estadas estad he has ha hemos habéis han haya hayas hayamos hayáis hayan
  habré habrás habrá habremos habréis habrán habría habrías habríamos habríais habrían
  había habías habíamos habíais habían hube hubiste hubo hubimos hubisteis hubieron hubiera
  hubieras hubiéramos hubierais hubieran hubiese hubieses hubiésemos hubieseis hubiesen
  habiendo habido habida habidos habidas soy eres es somos sois son sea seas seamos seáis sean
  seré serás será seremos seréis serán sería serías seríamos seríais serían era eras
  éramos erais eran fui fuiste fue fuimos fuisteis fueron fuera fueras fuéramos fuerais fueran
  fuese fueses fuésemos fueseis fuesen sintiendo sentido sentida sentidos sentidas siente sentid
  tengo tienes tiene tenemos tenéis tienen tenga tengas tengamos tengáis tengan tendré
  tendrás tendrá tendremos tendréis tendrán tendría tendrías tendríamos tendríais
  tendrían tenía tenías teníamos teníais tenían tuve tuviste tuvo tuvimos tuvisteis
  tuvieron tuviera tuvieras tuviéramos tuvierais tuvieran tuviese tuvieses tuviésemos tuvieseis
  tuviesen teniendo tenido tenida tenidos tenidas tened
`.split(/\s+/).filter(Boolean));

// As the PostgreSQL adapter does, '@' reads as 'a'. Words are runs of letters and digits, so
// the operators and punctuation of a query are plain text.
const words = (text: string): string[] =>
  text.replaceAll('@', 'a').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

// The title weighs more than the description, as the index of the PostgreSQL adapter does.
const TITLE_WEIGHT = 1;
const DESCRIPTION_WEIGHT = 0.4;

// Matches the words as written, without stemming: a word finds only itself.
export function createMemorySearch(graph: GraphPort & { state: MemoryState }): SearchPort {
  return {
    async search(query, { types, scope, limit }) {
      checkLimit(limit);
      const terms = [...new Set(words(query))].filter((word) => !STOP_WORDS.has(word));
      const scored: { id: string; score: number }[] = [];
      for (const node of graph.state.graph.nodes) {
        if (node.status === 'withdrawn') continue;
        if (types && !types.includes(node.type)) continue;
        if (scope !== undefined && node.scope !== scope) continue;
        const title = new Set(words(textOf(node.title)));
        const description = new Set(words(textOf(node.description)));
        const score = terms.reduce(
          (sum, term) =>
            sum +
            (title.has(term) ? TITLE_WEIGHT : 0) +
            (description.has(term) ? DESCRIPTION_WEIGHT : 0),
          0,
        );
        if (score > 0) scored.push({ id: node.id, score });
      }
      scored.sort((p, q) => q.score - p.score || (p.id < q.id ? -1 : 1));
      const hits: SearchHit[] = [];
      for (const { id, score } of scored.slice(0, limit)) {
        hits.push({ node: (await graph.getNode(id))!, score });
      }
      return hits;
    },
  };
}
