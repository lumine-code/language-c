const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

describe("C++ modeline selection", () => {
  let grammar;

  beforeEach(async () => {
    const pkg = await lumine.packages.activatePackage("language-c");
    assert.equal(fs.realpathSync(pkg.path), path.resolve(__dirname, "../.."));
    grammar = lumine.grammars.grammarForScopeName("source.cpp");
  });

  it("selects extensionless files from Vim filetype, ft, and syntax modelines", () => {
    for (const key of ["filetype", "ft", "syntax"]) {
      const text = "// vim: set tabstop=4 set " + key + "=cpp:";
      assert.equal(lumine.grammars.selectGrammar("modeline", text).scopeName, "source.cpp");
    }
  });

  it("preserves token order and modelines on a later supplied prefix line", () => {
    assert.equal(grammar.firstLineRegex.test("vim: ft=cpp"), false);
    assert.equal(grammar.firstLineRegex.test("ft=cpp // vim: set tabstop=4"), false);
    assert.equal(grammar.firstLineRegex.test("preceding line\n// vim: set ft=cpp:"), true);
  });

  it("requires complete C++ modeline aliases", () => {
    for (const key of ["filetype", "ft", "syntax"]) {
      for (const name of ["cpp", "c++"])
        assert.equal(
          lumine.grammars.selectGrammar("modeline", "// vim: set " + key + "=" + name + ":")
            .scopeName,
          "source.cpp",
          name,
        );
      for (const name of ["cppish", "cpp-extra", "c++ish"])
        assert.notEqual(
          lumine.grammars.selectGrammar("modeline", "// vim: set " + key + "=" + name + ":")
            .scopeName,
          "source.cpp",
          name,
        );
    }
  });

  it("accepts complete aliases followed by LF or CRLF without a colon", () => {
    for (const ending of ["\n", "\r\n"])
      for (const key of ["filetype", "ft", "syntax"])
        for (const name of ["cpp", "c++"]) {
          const prefix = "// vim: set " + key + "=";
          assert.equal(
            lumine.grammars.selectGrammar(
              "modeline",
              prefix + name + ending + ending + "int value;",
            ).scopeName,
            "source.cpp",
            name + JSON.stringify(ending),
          );
          assert.notEqual(
            lumine.grammars.selectGrammar("modeline", prefix + name + "ish" + ending).scopeName,
            "source.cpp",
          );
        }
  });

  it("keeps failed modelines from revisiting Vim and set tokens", () => {
    assert.ok(grammar.firstLineRegex.source.includes("(?:(?!vim\\b).)*vim\\b"));
    assert.ok(grammar.firstLineRegex.source.includes("(?:(?!\\bset\\b).)*\\bset\\b"));
    for (const text of ["vim " + " set ".repeat(16000) + "x", "vim ".repeat(16000) + "x"]) {
      assert.equal(grammar.firstLineRegex.test(text), false);
      assert.notEqual(lumine.grammars.selectGrammar("modeline", text).scopeName, "source.cpp");
    }
  });
});
