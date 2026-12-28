import { describe, expect, it } from 'vitest';
import realTemplate from '../../../../aws/template.yaml?raw';
// @ts-expect-error plain .mjs script helper without types
import { keepLiveStagingValues, readTemplateParameters } from '../../../../scripts/lib/stagingParameterOverrides.mjs';

const template = `Parameters:
  BaseId:
    Type: String
  Blank:
    Type: String
  Subnets:
    Type: String
    Default: ""

  Token:
    Type: String
    NoEcho: true
  HookSecret:
    Type: String
    NoEcho: true

Resources:
  NotAParameter:
    Type: AWS::Serverless::Function
`;

const overrides = 'BaseId=app1 Blank= Retired=x Subnets=\\"a, b\\" Token=abc HookSecret=<see the deploy notes> NotAParameter=x';

describe('keepLiveStagingValues', () => {
  it('leaves out secrets, blanks, retired parameters and stray text', () => {
    const result = keepLiveStagingValues(overrides, template);
    expect(result.parameterOverrides).toBe('BaseId=app1 Subnets=\\"a, b\\"');
    expect(result.omitted).toEqual(['Blank', 'Retired', 'Token', 'HookSecret', 'NotAParameter']);
  });

  it('includes real secrets on request, but never placeholders', () => {
    const result = keepLiveStagingValues(`${overrides} HookSecret=your-hook-secret`, template, { withSecrets: true });
    expect(result.parameterOverrides).toBe('BaseId=app1 Subnets=\\"a, b\\" Token=abc');
  });

  it('gives the same result when run again', () => {
    const once = keepLiveStagingValues(overrides, template).parameterOverrides;
    expect(keepLiveStagingValues(once, template).parameterOverrides).toBe(once);
  });

  it('finds the secrets in the real template', () => {
    const { all, secret } = readTemplateParameters(realTemplate);
    expect(all.has('AppBaseUrl')).toBe(true);
    expect(secret.has('AppAuthTokenSecret')).toBe(true);
    expect(secret.has('AppBaseUrl')).toBe(false);
  });
});
