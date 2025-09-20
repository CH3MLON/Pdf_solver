declare module 'pdf-parse' {
  interface PDFParseOptions {
    max?: number
    version?: string
    pagerender?: (pageData: unknown) => Promise<string> | string
    // add more options only when needed
  }

  interface PDFParseResult {
    numpages: number
    numrender: number
    info: Record<string, unknown>
    metadata?: unknown
    text: string
    version: string
  }

  function pdf(dataBuffer: Buffer | Uint8Array | ArrayBuffer, options?: PDFParseOptions): Promise<PDFParseResult>
  export default pdf
}
