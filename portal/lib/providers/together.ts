import { NotImplementedError, type UsageProvider } from "./types";

export const togetherProvider: UsageProvider = {
  name: "Together AI",
  async pollUsage() {
    // TODO: implement against Together AI's documented usage/billing API.
    // Docs: https://docs.together.ai (API reference).
    // Do not guess endpoints; confirm with Together AI first.
    throw new NotImplementedError("Together AI usage polling is not implemented");
  },
};
