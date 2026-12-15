import { enumName } from '../../../../tools/contracts/emitters/go-names.ts'
import {
  emitGoDeclarations,
  goFile,
  goFragment,
  mergeGo
} from '../../../../tools/contracts/emitters/go.ts'
import {
  block,
  lines,
  sections,
  sourceFile
} from '../../../../tools/contracts/emitters/source.ts'
import { emitContractValidators } from '../../../../tools/contracts/emitters/typescript-validators.ts'
import { emitTypeScriptDeclarations } from '../../../../tools/contracts/emitters/typescript.ts'
import { normalizeContracts } from '../../../../tools/contracts/model/ir.ts'
import {
  type ParserManifest,
  wasmPageBytes
} from '../../../../tools/contracts/model/manifest.ts'
import { parserProtocolId } from '../contract-identity.ts'

const hostLimits = {
  maxMessageBytes: 1_048_576,
  maxWasmMemoryPages: 512
}

export function abiFiles(manifest: ParserManifest) {
  const protocolId = parserProtocolId(manifest)
  const operations = Object.fromEntries(
    Object.entries(manifest.abi.operations).map(([name, operation]) => [
      name,
      { name, ...operation }
    ])
  )
  const { exports } = manifest.abi
  const error = { ...manifest.abi.error, title: 'WireError' }
  const contracts = normalizeContracts([error], { WireError: 'response' })
  const codes = contracts.definitions.get('ErrorCode')?.shape
  if (codes?.kind !== 'enum') {
    throw new Error('ABI must define ErrorCode as a string enum')
  }

  const phases = contracts.definitions.get('ParsePhase')?.shape
  if (phases?.kind !== 'enum') {
    throw new Error('ABI must define ParsePhase as a string enum')
  }

  const files = new Map<string, string>()

  files.set(
    'typescript/src/generated/abi.ts',
    sourceFile(
      lines(
        '// Generated from the Rust ABI contract. Do not edit.',
        sections([...emitTypeScriptDeclarations(contracts).values()])
      ),
      emitContractValidators(
        contracts,
        '@traq-flavored-markdown/core/validation'
      ),
      'export const isWireError = (value: unknown): value is WireError => validateWireError(value)',
      `export const operations = Object.freeze(${JSON.stringify(operations)} as const)`,
      `export const abiExports = Object.freeze(${JSON.stringify(exports)} as const)`
    )
  )

  const hostConstants = Object.entries({ ...hostLimits, wasmPageBytes })

  files.set(
    'typescript/src/generated/artifact.ts',
    sourceFile(
      '// Generated from the Rust ABI contract and SDK host limits. Do not edit.',
      lines(
        `export const protocolId = ${JSON.stringify(protocolId)}`,
        hostConstants.map(([name, value]) => `export const ${name} = ${value}`)
      )
    )
  )

  const strings = (values: string[]) =>
    `[]string{${values.map(value => JSON.stringify(value)).join(',')}}`

  files.set(
    'go/generated_artifact.go',
    sourceFile(
      '// Code generated from the Rust ABI contract and SDK host limits. DO NOT EDIT.',
      'package markdown',
      'import "github.com/traPtitech/traq-flavored-markdown/packages/core/go/binding"',
      lines(
        `const protocolID = ${JSON.stringify(protocolId)}`,
        block(
          'const (',
          hostConstants.map(([name, value]) => `${name} = ${value}`),
          ')'
        ),
        Object.entries(operations).map(
          ([name, operation]) =>
            `var operation${name[0].toUpperCase() + name.slice(1)} = binding.Operation{Name:${JSON.stringify(name)}, Export:${JSON.stringify(operation.export)}, Input:${JSON.stringify(operation.input)}, Params:${strings(operation.params)}, Result:${JSON.stringify(operation.result)}, Configuration:${operation.configuration}}`
        )
      ),
      block(
        'var abiExports = map[string]binding.Signature{',
        Object.entries(exports).map(
          ([name, signature]) =>
            `${JSON.stringify(name)}: {Params:${strings(signature.params)}, Results:${strings(signature.results)}},`
        )
      )
    )
  )

  files.set(
    'go/generated_errors.go',
    goFile(
      'markdown',
      mergeGo(
        emitGoDeclarations(contracts, [], {
          privateNames: new Set(contracts.definitions.keys()),
          collapseNullable: true
        }),
        goFragment(errorAliases(codes.values, phases.values), ['binding']),
        goFragment(wireErrorDecoder(), ['json', 'binding', 'ast'])
      )
    )
  )

  return files
}

function errorAliases(codes: string[], phases: string[]) {
  return sections(
    lines(
      '// ErrorCode identifies a native or host-side Markdown failure.',
      'type ErrorCode = binding.ErrorCode'
    ),
    lines(
      '// ParsePhase identifies the parser stage that raised an error.',
      'type ParsePhase = binding.ParsePhase'
    ),
    block(
      'const (',
      [
        ...codes.map(
          code =>
            `ErrorCode${enumName(code)} = ErrorCode(${JSON.stringify(code)})`
        ),
        ...[
          'Disposed',
          'TransportError',
          'ContractMismatch',
          'Canceled',
          'DeadlineExceeded'
        ].map(name => `ErrorCode${name} = binding.ErrorCode${name}`),
        ...phases.map(
          phase =>
            `ParsePhase${enumName(phase)} = ParsePhase(${JSON.stringify(phase)})`
        )
      ],
      ')'
    )
  )
}

function wireErrorDecoder() {
  const strings = ['Resource', 'Path', 'Rule', 'PayloadType'] as const

  return block(
    'func decodeWireError(raw json.RawMessage) (*binding.Error, error) {',
    sections(
      lines(
        'var value wireError',
        block(
          'if err := json.Unmarshal(raw, &value); err != nil {',
          'return nil, err'
        )
      ),
      'result := &binding.Error{Code:ErrorCode(value.Code), Message:value.Message, Offset:value.Offset}',
      strings.map(name =>
        block(`if value.${name} != nil {`, `result.${name} = *value.${name}`)
      ),
      block(
        'if value.Phase != nil {',
        'result.Phase = ParsePhase(*value.Phase)'
      ),
      block(
        'if value.Span != nil {',
        'result.Span = &ast.Span{Start:value.Span.Start, End:value.Span.End}'
      ),
      'return result, nil'
    )
  )
}
