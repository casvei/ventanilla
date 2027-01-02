// The evidence a session keeps, and the bounds of what one result returns.
import type { ModelNode } from '@ventanilla/graph-schema';
import type { Cause, NodeStatus } from '../../ports/graph.ts';

const MAX_NODES = 20;
const MAX_CHARACTERS = 6000;

export interface Evidence {
  evidence_id: string;
  node_id: string;
  text: string;
  url: string;
  fallback_url?: string;
  last_verified: string | null;
  status: string;
  causes: Pick<Cause, 'status' | 'reason' | 'effective_date'>[];
  trust?: 'untrusted';
  informative_only?: boolean;
}

// The text of a node as evidence.
export const nodeText = (node: ModelNode): string =>
  [node.title, node.description, node.deadline_text, node.code]
    .filter((value) => typeof value === 'string' && value !== '')
    .join('\n');

export function createEvidenceStore() {
  const entries = new Map<string, Evidence>();

  // One per result: once a text is cut or left out, nothing else is added.
  function result() {
    const evidence: Evidence[] = [];
    let characters = MAX_CHARACTERS;
    let truncated = false;
    return {
      evidence,
      get truncated() {
        return truncated;
      },
      // `status` is asked only for what is added.
      async add(
        node: ModelNode,
        text: string,
        url: string,
        status: () => Promise<NodeStatus>,
        marks: Pick<Evidence, 'trust' | 'informative_only'> = {},
      ): Promise<void> {
        if (truncated) return;
        let kept = text;
        if (text.length > characters) {
          truncated = true;
          // Cut at the last line end that fits.
          const end = text.lastIndexOf('\n', characters);
          if (end <= 0) return;
          kept = text.slice(0, end);
        }
        if (evidence.length === MAX_NODES) {
          truncated = true;
          return;
        }
        const { effective, causes } = await status();
        const entry: Evidence = {
          evidence_id: `e${entries.size + 1}`,
          node_id: node.id,
          text: kept,
          url,
          ...(typeof node.fallback_url === 'string' ? { fallback_url: node.fallback_url } : {}),
          last_verified: typeof node.last_verified === 'string' ? node.last_verified : null,
          status: effective,
          causes: causes.map(({ status, reason, effective_date }) => ({
            status,
            reason,
            ...(effective_date ? { effective_date } : {}),
          })),
          ...marks,
        };
        characters -= kept.length;
        entries.set(entry.evidence_id, structuredClone(entry));
        evidence.push(entry);
      },
    };
  }

  return {
    result,
    get: (id: string): Evidence | undefined => structuredClone(entries.get(id)),
  };
}
