import type { FrameDataResponse } from "../../shared/types.ts";

/**
 * Where the data comes from. Set VITE_API_URL at build time to the deployed
 * endpoint (Terraform output api_url; the release pipeline does this). Unset,
 * it is the same-origin path the dev server proxies, which also works in
 * production if the site routes /api/frame-data to the API.
 */
export const API_URL: string = import.meta.env.VITE_API_URL || "/api/frame-data";

export class LoadError extends Error {}

export async function fetchFrameData(signal?: AbortSignal): Promise<FrameDataResponse> {
  let res: Response;
  try {
    res = await fetch(API_URL, { signal, headers: { accept: "application/json" } });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new LoadError("Couldn't reach the frame data server. Check your connection and try again.");
  }
  if (!res.ok) {
    let message = `The frame data server answered ${res.status}.`;
    try {
      const body = (await res.json()) as { error?: unknown };
      if (typeof body.error === "string") message = body.error;
    } catch {
      // Not JSON (a gateway error page, say): keep the status message.
    }
    throw new LoadError(message);
  }
  const body = (await res.json()) as Partial<FrameDataResponse>;
  if (!Array.isArray(body.items)) throw new LoadError("The frame data server sent something unexpected.");
  return { items: body.items, generatedAt: typeof body.generatedAt === "string" ? body.generatedAt : "" };
}
