const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const { Point } = require("lumine");
const fs = require("fs");
const path = require("path");

const sharedHighlightsPath = path.join(__dirname, "../..", "grammars", "c-shared-highlights.scm");
const cppHighlightsPath = path.join(__dirname, "../..", "grammars", "cpp-highlights.scm");

describe("WASM Tree-sitter C grammar", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-c");
  });

  async function highlightCaptures(editor, options) {
    const capturesQuery = await editor.getGrammar().getQuery("highlightsQuery");
    const queryRoot = editor.getSyntaxNodeAtBufferPosition(
      [0, 0],
      (node) => !node.parent && node.startIndex === 0,
    );
    return capturesQuery.captures(queryRoot, options);
  }

  it("passes grammar tests", async () => {
    await runGrammarTests(path.join(__dirname, "../../spec/fixtures", "sample.c"), /\/\//);
    await runGrammarTests(path.join(__dirname, "../../spec/fixtures", "sample.cpp"), /\/\//);
  });

  it("keeps shared C and C++ parameter scopes with leaf-rooted queries", async () => {
    const querySource = fs.readFileSync(sharedHighlightsPath, "utf8");
    assert.ok(querySource.includes('(#is? test.typeAt "parent parameter_list")'));
    assert.doesNotMatch(querySource, /\(parameter_list\s+["(]/);
    assert.doesNotMatch(querySource, /\((?:string_literal|char_literal)\s+\(escape_sequence\)/);
    assert.doesNotMatch(querySource, /\(preproc_params\s+(?:\(identifier\)|"\.\.\.")/);
    assert.ok(querySource.includes('(#is? test.childOfType "string_literal char_literal")'));
    assert.ok(querySource.includes("(#is? test.childOfType preproc_params)"));
    assert.ok(!fs.readFileSync(cppHighlightsPath, "utf8").includes("(escape_sequence)"));

    for (const [scopeName, segment] of [
      ["source.c", "c"],
      ["source.cpp", "cpp"],
    ]) {
      const editor = await lumine.workspace.open();
      const text = 'const char *empty = "";\nint f(int first, int second) { return first; }';
      editor.setGrammar(lumine.grammars.grammarForScopeName(scopeName));
      editor.setText(text);
      await editor.languageMode.ready;

      const scopesAt = (index) =>
        editor
          .scopeDescriptorForBufferPosition(editor.getBuffer().positionForCharacterIndex(index))
          .getScopesArray();

      assert.ok(
        scopesAt(text.indexOf("f(") + 1).includes(
          `punctuation.definition.parameters.begin.bracket.round.${segment}`,
        ),
      );
      assert.ok(
        scopesAt(text.indexOf(") {")).includes(
          `punctuation.definition.parameters.end.bracket.round.${segment}`,
        ),
      );
      const emptyString = text.indexOf('""');
      assert.ok(scopesAt(emptyString).includes(`punctuation.definition.string.begin.${segment}`));
      assert.ok(!scopesAt(emptyString).includes(`punctuation.definition.string.end.${segment}`));
      assert.ok(scopesAt(emptyString + 1).includes(`punctuation.definition.string.end.${segment}`));
      assert.ok(
        !scopesAt(emptyString + 1).includes(`punctuation.definition.string.begin.${segment}`),
      );

      editor.setText(
        ["int many(", ...Array(6000).fill("int value,"), "int last", ") { return last; }"].join(
          "\r\n",
        ),
      );
      await editor.languageMode.atTransactionEnd();
      const closingRow = editor.getLastBufferRow();
      const captures = await highlightCaptures(editor, {
        startPosition: new Point(closingRow, 0),
        endPosition: new Point(closingRow, 1),
      });
      assert.equal(
        captures.some(
          ({ name, node }) =>
            name === `punctuation.definition.parameters.end.bracket.round.${segment}` &&
            node.startPosition.row === closingRow,
        ),
        true,
      );

      const middleCaptures = await highlightCaptures(editor, {
        startPosition: new Point(3000, 0),
        endPosition: new Point(3006, 0),
      });
      assert.ok(middleCaptures.length <= 150);
    }
  });

  it("keeps shared C and C++ raw captures bounded", async () => {
    for (const scopeName of ["source.c", "source.cpp"]) {
      const editor = await lumine.workspace.open();
      editor.setGrammar(lumine.grammars.grammarForScopeName(scopeName));
      editor.setText(
        Array.from(
          { length: 1000 },
          (_, index) => `int f${index}(int a, int b) { return call("x", a); } // generated`,
        ).join("\r\n"),
      );
      await editor.languageMode.ready;

      assert.ok((await highlightCaptures(editor)).length <= 40000);
      assert.ok(
        (
          await highlightCaptures(editor, {
            startPosition: new Point(400, 0),
            endPosition: new Point(406, 0),
          })
        ).length <= 240,
      );
    }
  });

  it("keeps large C++ template lists leaf-rooted with local tile captures", async () => {
    const editor = await lumine.workspace.open("templates.cpp");
    const lines = ["using Value = Template<"];
    for (let index = 0; index < 6000; index++) {
      lines.push(`  Type${index}${index < 5999 ? "," : ""}`);
    }
    lines.push(">;");
    editor.setText(lines.join("\r\n"));
    await editor.languageMode.ready;

    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, lines[0].indexOf("<")])
        .getScopesArray()
        .includes("punctuation.definition.parameters.begin.bracket.angle.cpp"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([6001, 0])
        .getScopesArray()
        .includes("punctuation.definition.parameters.end.bracket.angle.cpp"),
    );

    const captures = await highlightCaptures(editor, {
      startPosition: new Point(3000, 0),
      endPosition: new Point(3006, 0),
    });
    assert.ok(captures.length <= 36);
    assert.equal(
      captures.every(
        (capture) =>
          capture.node.startPosition.row >= 3000 && capture.node.startPosition.row < 3006,
      ),
      true,
    );

    const query = fs.readFileSync(cppHighlightsPath, "utf8");
    assert.ok(query.includes("(#is? test.childOfType template_argument_list)"));
    assert.ok(query.includes("(#is? test.childOfType template_parameter_list)"));
    assert.doesNotMatch(query, /\(template_(?:argument|parameter)_list\s+"<"/);
  });

  it("keeps macro parameters and multiline string escapes tile-local", async () => {
    for (const [scopeName, segment] of [
      ["source.c", "c"],
      ["source.cpp", "cpp"],
    ]) {
      const editor = await lumine.workspace.open();
      editor.setGrammar(lumine.grammars.grammarForScopeName(scopeName));
      const macroLines = ["#define MANY("];
      for (let index = 0; index < 6000; index++) macroLines.push(`  value_${index},`);
      macroLines.push("  ...) value_0", "");
      editor.setText(macroLines.join("\r\n"));
      await editor.languageMode.ready;

      assert.equal(
        editor.getSyntaxNodeAtBufferPosition(
          [0, 0],
          (node) => !node.parent && node.startIndex === 0,
        ).hasError,
        false,
      );
      const parameterCaptures = (
        await highlightCaptures(editor, {
          startPosition: new Point(3000, 0),
          endPosition: new Point(3006, 0),
        })
      ).filter(({ name }) => name === `variable.parameter.preprocessor.${segment}`);
      assert.equal(parameterCaptures.length, 6);
      assert.equal(
        parameterCaptures.every(
          ({ node }) => node.startPosition.row >= 3000 && node.startPosition.row < 3006,
        ),
        true,
      );
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition([3000, 2])
          .getScopesArray()
          .includes(`variable.parameter.preprocessor.${segment}`),
      );
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition([6001, 2])
          .getScopesArray()
          .includes(`keyword.operator.ellipsis.${segment}`),
      );

      const stringLines = ['const char *value = "\\'];
      for (let index = 1; index < 6000; index++) stringLines.push("\\");
      stringLines.push('";');
      editor.setText(stringLines.join("\r\n"));
      await editor.languageMode.atTransactionEnd();
      assert.equal(
        editor.getSyntaxNodeAtBufferPosition(
          [0, 0],
          (node) => !node.parent && node.startIndex === 0,
        ).hasError,
        false,
      );
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition([3000, 0])
          .getScopesArray()
          .includes(`constant.character.escape.${segment}`),
      );
      const escapeCaptures = (
        await highlightCaptures(editor, {
          startPosition: new Point(3000, 0),
          endPosition: new Point(3006, 0),
        })
      ).filter(({ name }) => name === `constant.character.escape.${segment}`);
      assert.equal(escapeCaptures.length, 6);
      assert.equal(
        escapeCaptures.every(
          ({ node }) => node.startPosition.row >= 3000 && node.startPosition.row < 3006,
        ),
        true,
      );
    }
  });

  it("does not treat a macro body's root identifier as a type", async () => {
    const editor = await lumine.workspace.open();
    const text = "#define FOO BAR";
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.c"));
    editor.setText(text);
    await editor.languageMode.ready;

    const point = editor.getBuffer().positionForCharacterIndex(text.indexOf("BAR"));
    const scopes = editor.scopeDescriptorForBufferPosition(point).getScopesArray();
    assert.ok(!scopes.includes("storage.type.c"));
  });
});
