import { createHash, timingSafeEqual } from 'node:crypto';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';

export function readHeader(event: APIGatewayProxyEventV2, name: string): string {
  const lowerName = name.toLowerCase();
  const match = Object.entries(event.headers || {}).find(([key]) => key.toLowerCase() === lowerName);
  return match?.[1]?.trim() || '';
}

// Hash first so the comparison is constant-time regardless of length.
export function secretsMatch(provided: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(provided), digest(expected));
}

export function decodedBodyBytes(event: APIGatewayProxyEventV2): number {
  if (!event.body) return 0;
  return event.isBase64Encoded ? Buffer.from(event.body, 'base64').byteLength : Buffer.byteLength(event.body);
}

// Behind CloudFront, the viewer's address comes from CloudFront-Viewer-Address ("ip:port"),
// which the origin request policy must forward. X-Forwarded-For and the source IP are fallbacks.
export function readClientIp(event: APIGatewayProxyEventV2): string {
  const viewerAddress = readHeader(event, 'cloudfront-viewer-address');
  if (viewerAddress) {
    const portSeparator = viewerAddress.lastIndexOf(':');
    return portSeparator > 0 ? viewerAddress.slice(0, portSeparator) : viewerAddress;
  }

  const forwardedFor = readHeader(event, 'x-forwarded-for').split(',')[0]?.trim();
  return forwardedFor || event.requestContext?.http?.sourceIp || 'unknown';
}
