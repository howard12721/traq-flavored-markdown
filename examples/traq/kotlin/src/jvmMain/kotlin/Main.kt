fun main(args: Array<String>) {
    val examples =
        mapOf(
            "00_parse" to ::parse,
            "01_process" to ::process,
            "03_grammar" to ::compareGrammars,
            "04_syntax" to ::inspectSyntax,
            "06_edit_ast" to ::editAst,
        )

    for (name in args.toList().ifEmpty { examples.keys }) {
        val example =
            requireNotNull(examples[name]) {
                "Unknown example '$name'. Choose from ${examples.keys.joinToString()}."
            }
        println("== $name ==")
        example()
    }
}
