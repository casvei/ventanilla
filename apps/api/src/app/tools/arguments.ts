// The parameters of each tool, as docs/tools/tools-1.0.0.json declares them.
type Check = (value: unknown) => boolean;

interface Parameters {
  required: Record<string, Check>;
  optional?: Record<string, Check>;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const string: Check = (value) => typeof value === 'string';
const strings: Check = (value) => Array.isArray(value) && value.every(string);
const answers: Check = (value) =>
  isRecord(value) &&
  Object.values(value).every((answer) => typeof answer === 'boolean' || string(answer));
// The upper bound is that of the search port.
const limit: Check = (value) => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 20;
const direction: Check = (value) => value === 'out' || value === 'in';

export const PARAMETERS = {
  search_nodes: { required: { query: string }, optional: { types: strings, scope: string, limit } },
  get_node: { required: { id: string } },
  neighbors: { required: { id: string }, optional: { relation: string, direction } },
  procedure_path: { required: { procedure_id: string, answers } },
  read_source: { required: { node_id: string } },
} satisfies Record<string, Parameters>;

export type ToolName = keyof typeof PARAMETERS;

export function fits(name: ToolName, args: unknown): args is Record<string, unknown> {
  const { required, optional = {} }: Parameters = PARAMETERS[name];
  const checks = new Map(Object.entries({ ...required, ...optional }));
  return (
    isRecord(args) &&
    Object.keys(required).every((key) => Object.hasOwn(args, key)) &&
    Object.entries(args).every(([key, value]) => checks.get(key)?.(value) === true)
  );
}
