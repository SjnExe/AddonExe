import { basename } from 'node:path';

const allowedExactStrings = new Set(['minecraft:', 'minecraft:script_unload']);
const unnecessaryCommandRegex =
  /^\/?(?:tp|teleport|tag|xp|effect|gamemode|setblock|fill|clear|kill|playsound|say|tell|w|msg|title|summon|time|weather|gamerule|scoreboard)\b/;
const camelCaseFileRegex = /^[a-z][a-zA-Z0-9]*(?:\.(?:test|d))?\.tsx?$/;

interface RuleNode {
  type: string;
  name?: string;
  value?: unknown;
  callee?: RuleNode;
  property?: RuleNode;
  arguments?: RuleNode[];
  quasis?: Array<{ value: { raw: string } }>;
  id?: RuleNode;
  parent?: RuleNode;
}

interface RuleContext {
  filename: string;
  report: (info: { node: RuleNode; message: string }) => void;
}

function normalizePath(p: string): string {
  return p.replaceAll('\\', '/').replace(/^\.\//, '');
}

function isCodeFile(filename: string): boolean {
  const norm = normalizePath(filename);
  if (norm.includes('__mocks__') || norm.includes('__tests__')) {
    return false;
  }
  return norm.includes('/src/') || norm.startsWith('src/') || norm.includes('/scripts/') || norm.startsWith('scripts/');
}

function isSrcFile(filename: string): boolean {
  const norm = normalizePath(filename);
  return norm.includes('/src/') || norm.startsWith('src/');
}

function isComponentLookupCall(node: RuleNode): boolean {
  let curr = node.parent;
  while (curr && (curr.type === 'LogicalExpression' || curr.type === 'ConditionalExpression')) {
    curr = curr.parent;
  }
  if (!curr || curr.type !== 'CallExpression' || !curr.callee) {
    return false;
  }
  const calleeName = curr.callee.type === 'MemberExpression' ? curr.callee.property?.name : curr.callee.name;
  return calleeName === 'getComponent' || calleeName === 'hasComponent';
}

function extractStaticString(node: RuleNode | undefined): string | undefined {
  if (!node) {
    return undefined;
  }
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (node.type === 'TemplateLiteral' && node.quasis && node.quasis.length > 0) {
    return node.quasis[0]?.value.raw;
  }
  return undefined;
}

/** Local `bun lint` plugin enforcing AddonExe Bedrock API safety and naming conventions. */
const minecraftPlugin = {
  meta: {
    name: 'minecraft',
    version: '1.0.0',
  },
  rules: {
    'camel-case-filename': {
      meta: {
        type: 'problem',
        docs: { description: 'Require camelCase filenames in src/ and scripts/.' },
        schema: [],
      },
      create(context: RuleContext) {
        const norm = normalizePath(context.filename);
        if (!(
          norm.includes('/src/') ||
          norm.startsWith('src/') ||
          norm.includes('/scripts/') ||
          norm.startsWith('scripts/')
        )) {
          return {};
        }
        const base = basename(context.filename);
        if (base === 'pre-commit.ts' || camelCaseFileRegex.test(base)) {
          return {};
        }
        return {
          Program(node: RuleNode) {
            context.report({
              node,
              message: `Filename '${base}' must be camelCase.`,
            });
          },
        };
      },
    },

    'no-snake-case-decl': {
      meta: {
        type: 'problem',
        docs: { description: 'Disallow snake_case or UPPER_SNAKE_CASE identifiers in top-level declarations.' },
        schema: [],
      },
      create(context: RuleContext) {
        if (!isCodeFile(context.filename)) {
          return {};
        }
        const checkId = (idNode: RuleNode | undefined) => {
          if (!idNode || idNode.type !== 'Identifier' || !idNode.name) {
            return;
          }
          if (idNode.name.includes('_') && !idNode.name.startsWith('_')) {
            context.report({
              node: idNode,
              message: `Identifier '${idNode.name}' uses snake_case/UPPER_SNAKE_CASE. Use camelCase or PascalCase.`,
            });
          }
        };
        return {
          VariableDeclarator(node: RuleNode) {
            if (node.parent?.parent?.type === 'Program' || node.parent?.parent?.type === 'ExportNamedDeclaration') {
              checkId(node.id);
            }
          },
          FunctionDeclaration(node: RuleNode) {
            checkId(node.id);
          },
          ClassDeclaration(node: RuleNode) {
            checkId(node.id);
          },
          TSInterfaceDeclaration(node: RuleNode) {
            checkId(node.id);
          },
          TSTypeAliasDeclaration(node: RuleNode) {
            checkId(node.id);
          },
          TSEnumDeclaration(node: RuleNode) {
            checkId(node.id);
          },
        };
      },
    },

    'no-run-command-async': {
      meta: {
        type: 'problem',
        docs: { description: 'Disallow deprecated runCommandAsync() calls in src/.' },
        schema: [],
      },
      create(context: RuleContext) {
        if (!isSrcFile(context.filename) || !isCodeFile(context.filename)) {
          return {};
        }
        return {
          CallExpression(node: RuleNode) {
            if (node.callee?.type === 'MemberExpression' && node.callee.property?.name === 'runCommandAsync') {
              context.report({
                node,
                message: 'runCommandAsync is deprecated. Use native @minecraft/server APIs.',
              });
            }
          },
        };
      },
    },

    'no-unnecessary-command': {
      meta: {
        type: 'problem',
        docs: { description: 'Avoid runCommand() calls that have native @minecraft/server API equivalents.' },
        schema: [],
      },
      create(context: RuleContext) {
        if (!isSrcFile(context.filename) || !isCodeFile(context.filename)) {
          return {};
        }
        return {
          CallExpression(node: RuleNode) {
            if (node.callee?.type !== 'MemberExpression' || node.callee.property?.name !== 'runCommand') {
              return;
            }
            const cmd = extractStaticString(node.arguments?.[0]);
            if (cmd && unnecessaryCommandRegex.test(cmd)) {
              context.report({
                node,
                message: 'Avoid unnecessary command in runCommand(). Use native @minecraft/server APIs instead.',
              });
            }
          },
        };
      },
    },

    'no-magic-minecraft-string': {
      meta: {
        type: 'problem',
        docs: { description: 'Disallow hardcoded minecraft:* string literals in src/.' },
        schema: [],
      },
      create(context: RuleContext) {
        if (!isSrcFile(context.filename) || !isCodeFile(context.filename)) {
          return {};
        }
        const checkString = (node: RuleNode, value: string | undefined) => {
          if (!value || !value.includes('minecraft:')) {
            return;
          }
          if (isComponentLookupCall(node)) {
            return;
          }
          for (const match of value.matchAll(/minecraft:[^\s'"`)]*/g)) {
            const str = match[0];
            if (str && !allowedExactStrings.has(str)) {
              context.report({
                node,
                message: `Magic string '${str}' detected. Use @minecraft/vanilla-data or @minecraft/server enums.`,
              });
            }
          }
        };
        return {
          Literal(node: RuleNode) {
            if (typeof node.value === 'string') {
              checkString(node, node.value);
            }
          },
          TemplateLiteral(node: RuleNode) {
            if (node.quasis) {
              for (const q of node.quasis) {
                checkString(node, q.value.raw);
              }
            }
          },
        };
      },
    },
  },
};

export default minecraftPlugin;
