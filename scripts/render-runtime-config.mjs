import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PUBLIC_ENV_KEYS } from './public-env-keys.mjs';

const workspaceRoot = process.cwd();
const configuredRuntimeConfigPath = process.env.RUNTIME_CONFIG_PATH?.trim();
const publicConfigPath = configuredRuntimeConfigPath
  ? path.resolve(workspaceRoot, configuredRuntimeConfigPath)
  : path.join(workspaceRoot, 'public', 'runtime-config.json');
const distConfigPath = path.join(workspaceRoot, 'dist', 'runtime-config.json');

async function readBaseConfig() {
  try {
    const raw = await readFile(publicConfigPath, 'utf8');
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed ? parsed : {};
  } catch {
    return {};
  }
}

async function main() {
  const baseConfig = await readBaseConfig();
  const renderedConfig = { ...baseConfig };

  for (const key of PUBLIC_ENV_KEYS) {
    if (process.env[key] !== undefined) {
      renderedConfig[key] = process.env[key];
    }
  }

  await mkdir(path.dirname(distConfigPath), { recursive: true });
  await writeFile(distConfigPath, `${JSON.stringify(renderedConfig, null, 2)}\n`, 'utf8');
  console.log(`Using runtime config source ${publicConfigPath}`);
  console.log(`Wrote runtime config to ${distConfigPath}`);
}

await main();