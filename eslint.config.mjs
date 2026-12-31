import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
export default [
 {ignores:["**/node_modules/**","**/.next/**","**/dist/**","**/test-results/**","**/.local/**","**/.reference/**","**/.tmp/**","**/.npm-cache/**","**/next-env.d.ts"]},
 {files:["**/*.ts","**/*.tsx"],languageOptions:{parser:tseslint.parser,parserOptions:{ecmaVersion:"latest",sourceType:"module",ecmaFeatures:{jsx:true}}},plugins:{"@typescript-eslint":tseslint.plugin,"react-hooks":reactHooks},rules:{"no-debugger":"error","no-dupe-keys":"error","no-unreachable":"error","no-fallthrough":"error","no-constant-condition":["error",{"checkLoops":false}],"@typescript-eslint/no-unused-vars":["warn",{"argsIgnorePattern":"^_","varsIgnorePattern":"^_"}],"@typescript-eslint/no-explicit-any":"warn","react-hooks/rules-of-hooks":"error","react-hooks/exhaustive-deps":"warn"}}
];
