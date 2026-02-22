const fs = require("fs");
const path = require("path");
const parser = require(path.join(process.cwd(), "frontend", "node_modules", "@babel", "parser"));
const code = fs.readFileSync(path.join(process.cwd(), "frontend/src/pages/Accounting.js"), "utf8");
try {
  parser.parse(code, {
    sourceType: "module",
    plugins: ["jsx", "flow", "classProperties", "classPrivateMethods", "classPrivateProperties", "optionalChaining", "nullishCoalescingOperator", "objectRestSpread", "typescript"],
  });
  console.log("ok");
} catch (e) {
  console.log("ERROR", e.message);
  if (e.loc) {
    console.log("line", e.loc.line, "col", e.loc.column);
  }
}