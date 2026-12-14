import swc from '@swc/core';
import fs from 'node:fs';
import path from 'node:path';

const HEX_COLOR_REGEX = /#[0-9A-Fa-f]{3,8}\b/;

async function validateComponent(filePath) {
  if (!filePath) {
    console.error('Usage: node scripts/validate.js <path-to-component>');
    process.exit(1);
  }
  try {
    const code = fs.readFileSync(filePath, 'utf-8');
    const filename = path.basename(filePath);
    const ast = await swc.parse(code, { syntax: 'typescript', tsx: true });
    let hasInterface = false;
    const tailwindIssues = [];

    const scanClassName = (node) => {
      if (!node || typeof node !== 'object') return;
      const text =
        node.type === 'StringLiteral'
          ? node.value
          : node.type === 'TemplateElement'
            ? (node.cooked ?? node.raw)
            : null;
      if (typeof text === 'string' && HEX_COLOR_REGEX.test(text)) {
        tailwindIssues.push(text);
      }
      for (const key in node) {
        if (key !== 'span' && node[key] && typeof node[key] === 'object') {
          scanClassName(node[key]);
        }
      }
    };

    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
        return;
      }
      if (
        (node.type === 'TsInterfaceDeclaration' || node.type === 'TsTypeAliasDeclaration') &&
        node.id?.value?.endsWith('Props')
      ) {
        hasInterface = true;
      }
      if (
        node.type === 'JSXAttribute' &&
        (node.name?.value === 'className' || node.name?.name === 'className')
      ) {
        scanClassName(node.value);
      }
      for (const key in node) {
        if (key === 'span') continue;
        if (node[key] && typeof node[key] === 'object') walk(node[key]);
      }
    };
    walk(ast);

    console.log(`--- Validation for: ${filename} ---`);
    if (hasInterface) {
      console.log('PASS: Props declaration found.');
    } else {
      console.error("FAIL: Missing Props interface (must end in 'Props').");
    }

    if (tailwindIssues.length === 0) {
      console.log('PASS: No hardcoded hex values in className.');
    } else {
      console.error(`FAIL: Found ${tailwindIssues.length} hardcoded hex codes in className.`);
      tailwindIssues.forEach((hex) => console.error(`   - ${hex}`));
    }

    if (hasInterface && tailwindIssues.length === 0) {
      process.exit(0);
    } else {
      process.exit(1);
    }
  } catch (err) {
    console.error('ERROR:', err.message);
    process.exit(1);
  }
}

validateComponent(process.argv[2]);
