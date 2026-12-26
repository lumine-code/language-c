const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("C++ upstream parser regressions", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-c");
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.cpp"));
  });

  afterEach(() => editor?.destroy());

  it("parses and highlights module, import and export declarations", async () => {
    editor.setText("export module demo;\nimport std;\nexport int value() { return 1; }\n");
    await editor.languageMode.ready;
    const root = editor.languageMode.tree.rootNode;
    assert.equal(root.hasError, false);
    assert.deepEqual(
      root.namedChildren.map((node) => node.type),
      ["module_declaration", "import_declaration", "export_declaration"],
    );
    for (const point of [
      [0, 0],
      [0, 7],
      [1, 0],
      [2, 0],
    ]) {
      assert.ok(
        editor
          .scopeDescriptorForBufferPosition(point)
          .getScopesArray()
          .includes("keyword.control.import.cpp"),
      );
    }
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, 14])
        .getScopesArray()
        .includes("entity.name.namespace.cpp"),
    );
  });

  it("parses consteval if branches and parenthesized array delete operands", async () => {
    editor.setText(
      [
        "void release(char *buffer) {",
        "  if consteval { return; }",
        "  else { delete[] (buffer); }",
        "}",
      ].join("\n"),
    );
    await editor.languageMode.ready;
    const root = editor.languageMode.tree.rootNode;
    assert.equal(root.hasError, false);
    const [branch] = root.descendantsOfType("if_statement");
    assert.equal(branch?.childForFieldName("consequence")?.type, "compound_statement");
    assert.equal(branch?.childForFieldName("alternative")?.type, "else_clause");
    const [deletion] = root.descendantsOfType("delete_expression");
    assert.equal(deletion?.firstNamedChild?.type, "parenthesized_expression");
  });

  it("parses multiple using declarations and pure virtual conversion operators", async () => {
    editor.setText(
      "using library::input, library::output;\nstruct Value { virtual operator int() = 0; };",
    );
    await editor.languageMode.ready;
    const root = editor.languageMode.tree.rootNode;
    assert.equal(root.hasError, false);
    const [declaration] = root.descendantsOfType("using_declaration");
    assert.deepEqual(
      declaration.namedChildren.map((node) => node.text),
      ["library::input", "library::output"],
    );
    const [conversion] = root.descendantsOfType("operator_cast");
    assert.equal(conversion.parent.descendantsOfType("pure_virtual_clause").length, 1);
  });
});
