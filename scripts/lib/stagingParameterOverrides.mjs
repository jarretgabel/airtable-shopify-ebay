/** Names of the template parameters marked NoEcho, plus every parameter name. */
export function readTemplateParameters(templateYaml) {
  const section = templateYaml.match(/^Parameters:\n((?:(?: .*)?\n)+)/m)?.[1] ?? '';
  const all = new Set();
  const secret = new Set();
  for (const block of section.split(/\n(?= {2}\w)/)) {
    const name = block.match(/^ {2}(\w+):/)?.[1];
    if (!name) continue;
    all.add(name);
    if (/^ {4}NoEcho: true\b/m.test(block)) secret.add(name);
  }
  return { all, secret };
}

function isRealValue(value) {
  return value !== '' && value !== '\\"\\"' && !/^your-|[<>]/i.test(value);
}

/**
 * Leaves out anything that could overwrite a good live staging value: secrets (the live ones can't be read back to compare),
 * blanks, placeholders, retired parameters and stray text. SAM keeps the live value of every parameter left out.
 */
export function keepLiveStagingValues(parameterOverrides, templateYaml, { withSecrets = false } = {}) {
  const { all, secret } = readTemplateParameters(templateYaml);
  if (all.size === 0) throw new Error('No parameters found in aws/template.yaml');
  const kept = [];
  const omitted = [];
  for (const token of parameterOverrides.match(/(?:\\"[^"\\]*\\"|\\.|[^\s\\])+/g) ?? []) {
    const separator = token.indexOf('=');
    if (separator < 1) continue;
    const name = token.slice(0, separator);
    const keep = all.has(name) && isRealValue(token.slice(separator + 1)) && (withSecrets || !secret.has(name));
    if (keep) kept.push(token);
    else omitted.push(name);
  }
  return { parameterOverrides: kept.join(' '), omitted };
}
