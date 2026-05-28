import type { Config } from "jest";

const config: Config = {
  preset: "ts-jest",
  testEnvironment: "node",
  testMatch: ["**/__tests__/**/*.test.ts"],
  // Remap .js imports → let Jest resolve the .ts source file.
  // Required because the API uses NodeNext module resolution (imports end in .js)
  // but Jest runs in CommonJS and resolves extensions itself.
  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
  transform: {
    "^.+\\.ts$": [
      "ts-jest",
      {
        tsconfig: {
          module: "CommonJS",
          moduleResolution: "Node",
        },
      },
    ],
  },
  collectCoverageFrom: ["src/lib/eval.ts", "src/routes/v1/traces.ts"],
  coverageThreshold: {
    global: {
      lines: 70,
      functions: 70,
      branches: 70,
      statements: 70,
    },
  },
};

export default config;
