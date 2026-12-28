declare module 'pdfmake/build/pdfmake' {
  const pdfMake: {
    addVirtualFileSystem(fonts: unknown): void
    createPdf(definition: Record<string, unknown>): { getBlob(): Promise<Blob> }
  }
  export default pdfMake
}

declare module 'pdfmake/build/vfs_fonts' {
  const fonts: unknown
  export default fonts
}
