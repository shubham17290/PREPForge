// Types for api-proxy-target.mjs (plain ESM loaded by next.config.mjs).
export declare const LOCAL_API_PROXY_TARGET: string;

export declare function isPrivateOrLocalHost(hostname: string): boolean;

export interface ResolvedApiProxyTarget {
  readonly target: string;
  readonly usesProxy: boolean;
  readonly schemeAdded: boolean;
}

export declare function resolveApiProxyTarget(
  env: Record<string, string | undefined>,
): ResolvedApiProxyTarget;
