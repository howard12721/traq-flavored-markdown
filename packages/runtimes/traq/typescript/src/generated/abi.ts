// Generated from the Rust processing ABI. Do not edit.

export const operations = Object.freeze({
  configureExtractor: {
    name: 'configureExtractor',
    export: 'configure_extractor',
    input: 'json',
    params: [],
    result: 'configuration',
    configuration: true,
    requestSchema: 'ExtractorOptions'
  },
  configureRenderer: {
    name: 'configureRenderer',
    export: 'configure_renderer',
    input: 'json',
    params: [],
    result: 'configuration',
    configuration: true,
    requestSchema: 'PlainTextOptions'
  },
  extract: {
    name: 'extract',
    export: 'extract',
    input: 'document',
    params: [],
    result: 'extraction',
    configuration: false,
    responseSchema: 'Extraction'
  },
  projectDocument: {
    name: 'projectDocument',
    export: 'project_document',
    input: 'json',
    params: ['i32'],
    result: 'processing',
    configuration: false,
    requestSchema: 'DocumentProjections',
    projectionResponses: {
      extract: 'Extraction',
      plainText: 'Text',
      planReferenceEmbedding: 'ReferenceEmbeddingPlan',
      unembedReferences: 'Text'
    }
  },
  render: {
    name: 'render',
    export: 'render',
    input: 'document',
    params: [],
    result: 'text',
    configuration: false
  }
} as const)

export const processingExtension = Object.freeze({
  name: 'traq.processing',
  id: '59c81a32245e256b6e629c66c866d8013bca9bf58c23c1f4b8c612cace580a93',
  exports: {
    configure_extractor: { params: [], results: ['i32'] },
    configure_renderer: { params: [], results: ['i32'] },
    extract: { params: [], results: ['i32'] },
    project_document: { params: ['i32'], results: ['i32'] },
    render: { params: [], results: ['i32'] }
  }
} as const)
