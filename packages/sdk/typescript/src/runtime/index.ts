import type {
  DocumentSchema,
  NodeVariant,
  ReadonlyDocument
} from '@traq-flavored-markdown/core'
import { fields, object, string } from '@traq-flavored-markdown/core/validation'

import { abiExports, operations } from '../generated/abi.js'
import { GrammarBuilder } from '../generated/grammar.js'
import type {
  GrammarBase,
  GrammarConfiguration
} from '../generated/protocol.js'
import {
  ParsedDocumentBuilder,
  type ParserSession
} from './document-builder.js'
import { MarkdownError } from './errors.js'
import { checkConfiguration, createRequestEncoder } from './operation-codecs.js'
import { bindSyntax } from './syntax.js'
import { createTransport } from './transport.js'
import type {
  GrammarSource,
  Parser,
  Runtime,
  RuntimeOptions,
  WasmExports,
  WasmExtension,
  WasmOperation,
  WasmSession
} from './types.js'
import { WasmInstance } from './wasm-instance.js'

function grammarBase(source: GrammarSource): GrammarBase {
  return typeof source === 'object' && source !== null && 'before' in source
    ? { type: 'recipe', recipe: source }
    : { type: 'composition', composition: source }
}

/** Compile once; each configured session owns an independent Wasm instance. */
export async function createRuntime<V extends NodeVariant>(
  bytes: Uint8Array | WebAssembly.Module,
  schema: DocumentSchema<V>,
  options: RuntimeOptions = {}
): Promise<Runtime<V>> {
  const compiled =
    bytes instanceof WebAssembly.Module ? bytes : await compileRuntime(bytes)
  let module: WebAssembly.Module | undefined = compiled

  const instances = new Set<WasmSession>()
  const extensions = new Map<string, { id: string; exports: WasmExports }>()
  let metadata: WasmInstance['metadata']

  try {
    const probe = new WasmInstance(compiled)
    metadata = probe.metadata
    const names = new Set<string>()

    for (const extension of options.extensions ?? []) {
      if (!extension.name || !extension.id || names.has(extension.name)) {
        throw new MarkdownError({
          code: 'invalid_request',
          message: 'Invalid or duplicate Wasm extension: ' + extension.name
        })
      }

      names.add(extension.name)
      if (metadata.extensions.get(extension.name) !== extension.id) continue

      const exports = structuredClone(extension.exports)
      probe.addExports(exports)
      extensions.set(extension.name, { id: extension.id, exports })
    }
  } catch (cause) {
    if (cause instanceof MarkdownError) throw cause

    throw new MarkdownError(
      { code: 'transport_error', message: 'Unable to inspect Wasm runtime' },
      undefined,
      cause
    )
  }

  const parserExports: WasmExports = Object.fromEntries([
    ...Object.entries(abiExports),
    ...[...extensions.values()].flatMap(({ exports }) =>
      Object.entries(exports)
    )
  ])

  const encode = createRequestEncoder(schema)
  const decodeConfiguration = (value: unknown) =>
    checkConfiguration(value, metadata.contractId)

  const runtime: Runtime<V> = {
    schema,
    getGrammarCatalog: () => structuredClone(metadata.catalog),
    supportsExtension: extension =>
      findExtensionExports(extension) !== undefined,

    openExtension(extension, configure, options) {
      return instantiate(
        assertOpen(configure.name),
        configure,
        options,
        requireExtensionExport(extension, configure)
      )
    },

    createParser(source) {
      return parser({ base: grammarBase(source), edits: [] })
    },

    grammar(source) {
      return new GrammarBuilder(
        source === undefined ? { type: 'empty' } : grammarBase(source),
        parser
      )
    },

    dispose() {
      module = undefined
      for (const instance of instances) instance.dispose()
    }
  }

  return Object.freeze(runtime)

  function findExtensionExports({
    name,
    id
  }: Pick<WasmExtension, 'name' | 'id'>): WasmExports | undefined {
    const registered = extensions.get(name)
    return registered && registered.id === id ? registered.exports : undefined
  }

  function requireExtensionExport(
    extension: Pick<WasmExtension, 'name' | 'id'>,
    operation: WasmOperation
  ): WasmExports {
    const exports = findExtensionExports(extension)
    if (!exports) {
      throw new MarkdownError(
        {
          code: 'contract_mismatch',
          message: 'Wasm extension is unavailable: ' + extension.name
        },
        operation.name
      )
    }

    if (!Object.hasOwn(exports, operation.export)) {
      throw new MarkdownError(
        {
          code: 'invalid_request',
          message:
            'Wasm export is outside the extension contract: ' + operation.export
        },
        operation.name
      )
    }

    return exports
  }

  function parser(configuration: GrammarConfiguration): Parser<V> {
    const instance = instantiate(
      assertOpen(operations.configureGrammar.name),
      operations.configureGrammar,
      configuration,
      parserExports
    )

    const session: ParserSession<V> = {
      parse(source, mode) {
        return instance.call(operations.parse, source, decodeDocument, mode)
      },
      project({ extension, operation }, request, decode, mode) {
        requireExtensionExport(extension, operation)
        return instance.call(operation, request, decode, mode)
      },
      decodeDocument
    }

    return Object.freeze({
      parse: (source: string) => new ParsedDocumentBuilder(session, source, 0),
      parseInline: (source: string) =>
        new ParsedDocumentBuilder(session, source, 1),
      parseWithSyntax: (source: string) =>
        instance.call(operations.parseWithSyntax, source, decodeSyntax, 0),
      parseInlineWithSyntax: (source: string) =>
        instance.call(operations.parseWithSyntax, source, decodeSyntax, 1),
      dispose: instance.dispose
    })
  }

  function decodeDocument(value: unknown) {
    if (!isDocument(value)) throw new TypeError('Malformed Wasm document')
    return schema.createDocument(value)
  }

  function decodeSyntax(value: unknown) {
    if (!fields(value, { document: isDocument, syntax: object })) {
      throw new TypeError('Malformed Wasm syntax result')
    }

    return bindSyntax(schema.createDocument(value.document), value.syntax)
  }

  function assertOpen(operation: string): WebAssembly.Module {
    if (!module) {
      throw new MarkdownError(
        { code: 'disposed', message: 'Runtime is disposed' },
        operation
      )
    }

    return module
  }

  function instantiate(
    module: WebAssembly.Module,
    operation: WasmOperation<'json'> & { readonly params: readonly [] },
    options: unknown,
    exports: WasmExports
  ): WasmSession {
    const instance = createTransport(
      module,
      encode,
      metadata,
      exports,
      closed => instances.delete(closed)
    )

    try {
      instance.call(operation, options, decodeConfiguration)
    } catch (error) {
      instance.dispose()
      throw error
    }

    instances.add(instance)
    return instance
  }
}

function isDocument(value: unknown): value is ReadonlyDocument {
  return fields(value, { source: string, children: Array.isArray })
}

export async function compileRuntime(
  bytes: Uint8Array
): Promise<WebAssembly.Module> {
  try {
    return await WebAssembly.compile(new Uint8Array(bytes).buffer)
  } catch (cause) {
    throw new MarkdownError(
      { code: 'transport_error', message: 'Unable to compile Wasm' },
      undefined,
      cause
    )
  }
}
