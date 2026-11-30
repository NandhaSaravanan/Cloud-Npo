import { modalProvider } from "./modal";
import { runpodProvider } from "./runpod";
import { togetherProvider } from "./together";
import type { UsageProvider } from "./types";

export const providers: Record<string, UsageProvider> = {
  Modal: modalProvider,
  Runpod: runpodProvider,
  "Together AI": togetherProvider,
};

export function providerFor(name: string): UsageProvider | null {
  return providers[name] ?? null;
}

export * from "./types";
