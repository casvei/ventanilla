import { present, recorded, type Tracked } from '../../app/observations.ts';
import type { Observation, ObservationsPort } from '../../ports/observations.ts';
import type { createMemoryGraph } from './graph.ts';

const sameAs =
  ({ node, pointer, cause }: Pick<Observation, 'node' | 'pointer' | 'cause'>) =>
  (other: Tracked): boolean =>
    other.node === node &&
    other.cause === cause &&
    other.pointer.url === pointer.url &&
    other.pointer.locator === pointer.locator;

export function createMemoryObservations({
  state,
}: ReturnType<typeof createMemoryGraph>): ObservationsPort {
  return {
    async record(observation) {
      const stored = state.observations.find(sameAs(observation));
      const next = recorded(stored, observation, state.graph, state.directions);
      state.observations = stored
        ? state.observations.map((other) => (other === stored ? next : other))
        : [...state.observations, next];
    },

    async list() {
      return state.observations.map((observation) =>
        structuredClone(present({ ...observation, derived: undefined })),
      );
    },

    async lift(observation) {
      const lifted = sameAs(observation);
      state.observations = state.observations.filter((other) => !lifted(other));
    },
  };
}
