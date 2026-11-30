import { NotImplementedError, type UsageProvider } from "./types";

export const modalProvider: UsageProvider = {
  name: "Modal",
  async pollUsage() {
    // TODO: implement against Modal's documented billing/usage interface.
    // Docs: https://modal.com/docs (workspace billing and usage reports).
    // Do not guess endpoints; confirm the API and auth model with Modal first.
    throw new NotImplementedError("Modal usage polling is not implemented");
  },
};
