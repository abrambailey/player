/**
 * Selection → chunk: find the top-level pattern statement at a doc position
 * and break it into the pieces the UI layers act on (head fn, mini-notation
 * string, method chain with arg ranges).
 *
 * Strudel programs are plain JS: `$: s("bd")` is a LabeledStatement,
 * bare patterns are ExpressionStatements.
 */
import { parse } from 'acorn';
import { classifyChunk, type ChunkType } from './classify';

// acorn's types are minimal; we walk untyped nodes deliberately
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface ChainArg {
  raw: string;
  numeric: number | null;
  /** absolute doc offsets of the argument expression */
  range: [number, number];
}

export interface ChainCall {
  name: string;
  args: ChainArg[];
  /**
   * For member calls: [dot, callEnd] — deleting this range removes the call.
   * For the head call: the full call expression.
   */
  range: [number, number];
}

export interface ChunkInfo {
  statementRange: [number, number];
  /** exact source of the statement when detected — used to verify freshness */
  statementText: string;
  /** the pattern expression, excluding any `$:` label — append `.fx()` at its end */
  exprRange: [number, number];
  label: string | null;
  headFn: string | null;
  /** contents of the head call's first string literal, quotes excluded */
  miniRange: [number, number] | null;
  miniString: string | null;
  /** calls in source order, head first */
  chain: ChainCall[];
  type: ChunkType;
}

/**
 * A chunk's ranges are only valid against the exact doc it was detected from.
 * Writes MUST check this — stale offsets corrupt unrelated code.
 */
export function isChunkFresh(doc: string, chunk: ChunkInfo): boolean {
  return doc.slice(chunk.statementRange[0], chunk.statementRange[1]) === chunk.statementText;
}

/** Distinguishes "no statement at pos" from "the document doesn't parse". */
export function docParses(doc: string): boolean {
  return parseTopLevel(doc) !== null;
}

/** Is `pos` inside a string literal of the statement at `pos` (mini string or any string arg)? */
export function insideStringLiteral(doc: string, pos: number): boolean {
  const chunk = detectChunk(doc, pos);
  if (!chunk) return false;
  if (chunk.miniRange && pos >= chunk.miniRange[0] && pos <= chunk.miniRange[1]) return true;
  return chunk.chain.some((call) =>
    call.args.some(
      (arg) => /^["'`]/.test(arg.raw) && pos > arg.range[0] && pos < arg.range[1],
    ),
  );
}

export function detectChunk(doc: string, pos: number): ChunkInfo | null {
  const statements = parseTopLevel(doc);
  if (!statements) return null;
  for (const node of statements) {
    if (pos >= node.start && pos <= node.end) {
      return buildChunk(doc, node);
    }
  }
  return null;
}

export function detectAllChunks(doc: string): ChunkInfo[] {
  const statements = parseTopLevel(doc);
  if (!statements) return [];
  return statements.map((node) => buildChunk(doc, node)).filter((c): c is ChunkInfo => c !== null);
}

function parseTopLevel(doc: string): any[] | null {
  try {
    const program = parse(doc, {
      ecmaVersion: 'latest',
      allowAwaitOutsideFunction: true,
    }) as any;
    return program.body;
  } catch {
    return null; // mid-keystroke syntax error; caller keeps last good chunk
  }
}

function buildChunk(doc: string, node: any): ChunkInfo | null {
  let label: string | null = null;
  let body = node;
  if (node.type === 'LabeledStatement') {
    label = node.label.name;
    body = node.body;
  }
  if (body.type !== 'ExpressionStatement') return null;
  const expr = body.expression;

  const chain = collectChain(doc, expr);
  const head = chain.length > 0 ? chain[0] : null;
  const headFn = head?.name ?? null;

  let miniRange: [number, number] | null = null;
  let miniString: string | null = null;
  const headNode = (expr as any).__headNode;
  if (headNode) {
    const firstString = headNode.arguments.find(
      (a: any) => (a.type === 'Literal' && typeof a.value === 'string') || a.type === 'TemplateLiteral',
    );
    if (firstString) {
      miniRange = [firstString.start + 1, firstString.end - 1];
      miniString = doc.slice(firstString.start + 1, firstString.end - 1);
    }
  }

  const info: ChunkInfo = {
    statementRange: [node.start, node.end],
    statementText: doc.slice(node.start, node.end),
    exprRange: [expr.start, expr.end],
    label,
    headFn,
    miniRange,
    miniString,
    chain,
    type: 'unknown',
  };
  info.type = classifyChunk(info);
  return info;
}

/**
 * Walk the callee spine of a chained expression, e.g.
 * `s("bd").bank("x").gain(0.6)` → [s, bank, gain] in source order.
 * Stashes the innermost (head) call node on the expression as __headNode.
 */
function collectChain(doc: string, expr: any): ChainCall[] {
  const calls: ChainCall[] = [];
  let node = expr;
  while (node) {
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') {
        const dot = doc.lastIndexOf('.', callee.property.start);
        calls.push({
          name: callee.property.name,
          args: node.arguments.map((a: any) => toArg(doc, a)),
          range: [dot, node.end],
        });
        node = callee.object;
        continue;
      }
      if (callee.type === 'Identifier') {
        calls.push({
          name: callee.name,
          args: node.arguments.map((a: any) => toArg(doc, a)),
          range: [node.start, node.end],
        });
        expr.__headNode = node;
      }
    }
    break;
  }
  return calls.reverse();
}

function toArg(doc: string, node: any): ChainArg {
  let numeric: number | null = null;
  if (node.type === 'Literal' && typeof node.value === 'number') {
    numeric = node.value;
  } else if (
    node.type === 'UnaryExpression' &&
    node.operator === '-' &&
    node.argument.type === 'Literal' &&
    typeof node.argument.value === 'number'
  ) {
    numeric = -node.argument.value;
  }
  return {
    raw: doc.slice(node.start, node.end),
    numeric,
    range: [node.start, node.end],
  };
}
