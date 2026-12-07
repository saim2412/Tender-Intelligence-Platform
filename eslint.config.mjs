import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  globalIgnores([".next/**", ".next-production-check/**", ".next-agent-check/**", ".npm-cache/**", "work/npm-cache/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
