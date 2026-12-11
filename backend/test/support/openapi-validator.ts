import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020, { ValidateFunction } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

type Json = Record<string, any>;

const CONTRACT_PATH = resolve(__dirname, '../../../docs/api/openapi.yaml');
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const doc: Json = parse(readFileSync(CONTRACT_PATH, 'utf8'));

function collectAllOfRefTargets(node: unknown, targets: Set<string>): void {
  if (Array.isArray(node)) {
    node.forEach((n) => collectAllOfRefTargets(n, targets));
    return;
  }
  if (!node || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'allOf' && Array.isArray(value)) {
      for (const member of value) {
        if (typeof member?.$ref === 'string') targets.add(member.$ref);
      }
    }
    collectAllOfRefTargets(value, targets);
  }
}

// Members of an allOf must stay open: unevaluatedProperties on the schema
// that owns the allOf is what rejects extras across the whole composition.
function makeStrict(node: unknown, skip: Set<unknown>): void {
  if (Array.isArray(node)) {
    node.forEach((n) => makeStrict(n, skip));
    return;
  }
  if (!node || typeof node !== 'object') return;
  const obj = node as Json;
  const isObjectSchema =
    (obj.properties && typeof obj.properties === 'object') ||
    Array.isArray(obj.allOf);
  if (
    isObjectSchema &&
    !skip.has(obj) &&
    obj.additionalProperties === undefined &&
    obj.unevaluatedProperties === undefined
  ) {
    obj.unevaluatedProperties = false;
  }
  for (const [key, value] of Object.entries(obj)) {
    if (key === 'example' || key === 'examples') continue;
    makeStrict(value, skip);
  }
}

function buildStrictDoc(): Json {
  const clone: Json = structuredClone(doc);
  const targets = new Set<string>();
  collectAllOfRefTargets(clone, targets);

  const skip = new Set<unknown>();
  const schemas: Json = clone.components?.schemas ?? {};
  for (const ref of targets) {
    const name = ref.replace('#/components/schemas/', '');
    if (schemas[name]) skip.add(schemas[name]);
  }
  const collectInlineMembers = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(collectInlineMembers);
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'allOf' && Array.isArray(value)) {
        value.forEach((m) => skip.add(m));
      }
      collectInlineMembers(value);
    }
  };
  collectInlineMembers(clone);

  makeStrict(clone, skip);
  return clone;
}

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema(buildStrictDoc(), 'openapi');

const validators = new Map<string, ValidateFunction>();

function pointerToken(token: string): string {
  return encodeURIComponent(token.replace(/~/g, '~0').replace(/\//g, '~1'));
}

function resolveResponse(
  response: Json,
): { json: Json; pointer: string } | null {
  const ref: string | undefined = response.$ref;
  if (!ref) return null;
  const prefix = '#/components/responses/';
  if (!ref.startsWith(prefix)) {
    throw new Error(`Unsupported response $ref: ${ref}`);
  }
  const name = ref.slice(prefix.length);
  const target = doc.components?.responses?.[name];
  if (!target) throw new Error(`Unresolved response $ref: ${ref}`);
  return {
    json: target,
    pointer: `/components/responses/${pointerToken(name)}`,
  };
}

function getValidator(
  method: string,
  pathTemplate: string,
  status: number,
): ValidateFunction | null {
  const lower = method.toLowerCase();
  const cacheKey = `${lower} ${pathTemplate} ${status}`;
  const cached = validators.get(cacheKey);
  if (cached) return cached;

  const operation = HTTP_METHODS.includes(lower)
    ? doc.paths?.[pathTemplate]?.[lower]
    : undefined;
  if (!operation) {
    throw new Error(
      `Operation ${method.toUpperCase()} ${pathTemplate} is not documented in openapi.yaml`,
    );
  }
  const response = operation.responses?.[String(status)];
  if (!response) {
    throw new Error(
      `Response ${status} for ${method.toUpperCase()} ${pathTemplate} is not documented (documented: ${Object.keys(operation.responses ?? {}).join(', ')})`,
    );
  }

  const opPointer = `/paths/${pointerToken(pathTemplate)}/${lower}`;
  const resolved = resolveResponse(response);
  const content = (resolved?.json ?? response).content;
  const base = resolved ? resolved.pointer : `${opPointer}/responses/${status}`;

  const schema = content?.['application/json']?.schema;
  if (!schema) return null;

  const validate = ajv.compile({
    $ref: `openapi#${base}/content/application~1json/schema`,
  });
  validators.set(cacheKey, validate);
  return validate;
}

export function expectResponseToMatchContract(
  res: { status: number; body: unknown },
  method: string,
  pathTemplate: string,
): void {
  const validate = getValidator(method, pathTemplate, res.status);
  if (!validate) {
    const empty =
      res.body === undefined ||
      res.body === null ||
      (typeof res.body === 'object' &&
        Object.keys(res.body as object).length === 0);
    if (!empty) {
      throw new Error(
        `${method.toUpperCase()} ${pathTemplate} ${res.status} documents no JSON body but one was returned: ${JSON.stringify(res.body).slice(0, 500)}`,
      );
    }
    return;
  }
  if (!validate(res.body)) {
    throw new Error(
      [
        `Response does not match contract: ${method.toUpperCase()} ${pathTemplate} -> ${res.status}`,
        ajv.errorsText(validate.errors, { separator: '\n  ', dataVar: 'body' }),
        `Body: ${JSON.stringify(res.body, null, 2).slice(0, 1500)}`,
      ].join('\n'),
    );
  }
}
