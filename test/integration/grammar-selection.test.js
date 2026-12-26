const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
// The modeline is the usual way an extensionless or `.h` header declares that
// it is C++ and not C.

describe("C++ grammar selection", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-c");
  });

  it("prefers the Tree-sitter grammar for a C++ modeline", () => {
    const grammar = lumine.grammars.selectGrammar("shape.hh", "// -*- C++ -*-\nclass Shape {};\n");

    assert.equal(grammar.scopeName, "source.cpp");
    assert.equal(grammar.constructor.name, "TreeSitterGrammar");
  });

  it("prefers the Tree-sitter grammar for an ordinary C++ file", () => {
    const grammar = lumine.grammars.selectGrammar("shape.cpp", "class Shape {};\n");

    assert.equal(grammar.scopeName, "source.cpp");
    assert.equal(grammar.constructor.name, "TreeSitterGrammar");
  });
});
