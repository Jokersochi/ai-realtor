import { fileURLToPath } from "node:url";

export default {
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./apps/web", import.meta.url)),
      "@ai-realtor/shared": fileURLToPath(new URL("./packages/shared/src/index.ts", import.meta.url)),
      "@ai-realtor/shared/": fileURLToPath(new URL("./packages/shared/src/", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["packages/shared/src/**/*.test.ts", "tests/**/*.test.ts"],
  },
};
