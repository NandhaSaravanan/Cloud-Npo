import { NotImplementedError, type UsageProvider } from "./types";

export const runpodProvider: UsageProvider = {
  name: "Runpod",
  async pollUsage() {
    // TODO: implement against Runpod's documented API for billing/usage.
    // Docs: https://docs.runpod.io (API reference).
    // Do not guess endpoints; confirm the billing query and auth with Runpod first.
    throw new NotImplementedError("Runpod usage polling is not implemented");
  },
};
