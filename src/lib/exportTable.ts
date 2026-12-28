import { BRAND, drawLogo, toPng } from './brandLogo'
import { formatDate, formatTime } from './utils'

export type ExportFormat = 'pdf' | 'xlsx' | 'docx' | 'png'
export type ExportCell = string | number | Date | null

export interface ExportTable {
  title: string
  subtitle: string
  fileName: string
  columns: string[]
  rows: ExportCell[][]
}

/** Browsers refuse canvases much taller than 16,000 pixels. */
export const MAX_IMAGE_ROWS = 300

export function cellText(cell: ExportCell): string {
  if (cell === null) return '—'
  if (cell instanceof Date) return `${formatDate(cell.toISOString())}, ${formatTime(cell.toISOString())}`
  return String(cell)
}

/** The libraries are large, so each is only downloaded when that format is chosen. */
export async function exportTable(format: ExportFormat, table: ExportTable): Promise<void> {
  const blob = await BUILDERS[format](table)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${table.fileName}.${format}`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const BUILDERS: Record<ExportFormat, (table: ExportTable) => Promise<Blob>> = {
  pdf: toPdf,
  xlsx: toExcel,
  docx: toWord,
  png: toImage,
}

async function toPdf({ title, subtitle, columns, rows }: ExportTable): Promise<Blob> {
  const [logo, { default: pdfMake }, { default: fonts }] = await Promise.all([
    drawLogo(),
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ])
  pdfMake.addVirtualFileSystem(fonts)
  // Fill the page, giving each column room for its longest text.
  const shares = columns.map((_, i) => columnWidth(columns, rows, i))
  const total = shares.reduce((sum, share) => sum + share, 0)
  return pdfMake
    .createPdf({
      pageSize: 'A4',
      pageOrientation: 'landscape',
      pageMargins: [28, 28, 28, 36],
      defaultStyle: { fontSize: 8.5 },
      info: { title: `${BRAND.name} ${title}`, author: BRAND.name, creator: BRAND.name },
      footer: (page: number, pages: number) => ({
        columns: [
          { text: `${BRAND.name} · ${title}` },
          { text: `Page ${page} of ${pages}`, alignment: 'right' },
        ],
        margin: [28, 10, 28, 0],
        color: '#64748b',
        fontSize: 8,
      }),
      content: [
        { image: logo.canvas.toDataURL('image/png'), width: logo.width * 0.8 },
        {
          canvas: [{ type: 'line', x1: 0, y1: 0, x2: 841.89 - 56, y2: 0, lineWidth: 1.5, lineColor: BRAND.color }],
          margin: [0, 9, 0, 12],
        },
        { text: title, fontSize: 17, bold: true, color: '#0f172a' },
        { text: subtitle, color: '#64748b', margin: [0, 2, 0, 12] },
        {
          layout: {
            fillColor: (row: number) => (row === 0 ? BRAND.color : row % 2 === 0 ? '#f1f5f9' : null),
            hLineWidth: () => 0,
            vLineWidth: () => 0,
            paddingTop: () => 4,
            paddingBottom: () => 4,
            paddingLeft: () => 6,
            paddingRight: () => 6,
          },
          table: {
            headerRows: 1,
            dontBreakRows: true,
            widths: shares.map((share) => `${(share / total) * 100}%`),
            body: [columns.map((text) => ({ text, bold: true, color: '#ffffff' })), ...rows.map((row) => row.map(cellText))],
          },
        },
      ],
    })
    .getBlob()
}

async function toExcel({ title, subtitle, columns, rows }: ExportTable): Promise<Blob> {
  const [logo, { default: writeXlsxFile }] = await Promise.all([drawLogo(), import('write-excel-file/browser')])
  // The logo floats over the first row; the names and dates start below the heading.
  const heading = [
    [{ value: '', type: String, height: 42 }],
    [{ value: title, type: String, fontWeight: 'bold' as const, fontSize: 16, height: 26 }],
    [{ value: subtitle, type: String, textColor: '#64748b', height: 20 }],
    [],
  ]
  const header = columns.map((value) => ({
    value,
    type: String,
    fontWeight: 'bold' as const,
    textColor: '#ffffff',
    backgroundColor: BRAND.color,
    alignVertical: 'center' as const,
    height: 22,
  }))
  const body = rows.map((row) =>
    row.map((cell) => {
      if (cell === null) return null
      if (typeof cell === 'number') return { value: cell, type: Number, align: 'left' as const }
      if (cell instanceof Date) {
        // Excel dates have no time zone: store what the clock on the wall says.
        const local = new Date(cell.getTime() - cell.getTimezoneOffset() * 60_000)
        return { value: local, type: Date, format: 'yyyy-mm-dd hh:mm', align: 'left' as const }
      }
      // Typed as text, so a name starting with "=" is never run as a formula.
      return { value: cell, type: String }
    }),
  )
  return writeXlsxFile([...heading, header, ...body], {
    sheet: title.slice(0, 31),
    stickyRowsCount: heading.length + 1,
    orientation: 'landscape',
    images: [
      {
        content: await toPng(logo.canvas),
        contentType: 'image/png',
        width: logo.width,
        height: logo.height,
        dpi: 96,
        anchor: { row: 1, column: 1 },
        offsetX: 4,
        offsetY: 6,
        title: BRAND.name,
        description: `${BRAND.name} logo`,
      },
    ],
    columns: columns.map((_, i) => ({ width: columnWidth(columns, rows, i) })),
  }).toBlob()
}

const columnWidth = (columns: string[], rows: ExportCell[][], index: number) =>
  Math.min(40, rows.reduce((max, row) => Math.max(max, cellText(row[index]).length), columns[index].length) + 2)

async function toWord({ title, subtitle, columns, rows }: ExportTable): Promise<Blob> {
  const [logo, docx] = await Promise.all([drawLogo(), import('docx')])
  const { AlignmentType, BorderStyle, Document, Footer, HeadingLevel, ImageRun, Packer, PageNumber, PageOrientation } = docx
  const { Paragraph, Table, TableCell, TableRow, TextRun, WidthType } = docx
  const logoData = await (await toPng(logo.canvas)).arrayBuffer()
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }
  const row = (cells: string[], header = false, shaded = false) =>
    new TableRow({
      tableHeader: header,
      cantSplit: true,
      children: cells.map(
        (text) =>
          new TableCell({
            margins: { top: 50, bottom: 50, left: 80, right: 80 },
            shading: header ? { fill: BRAND.color.slice(1) } : shaded ? { fill: 'F1F5F9' } : undefined,
            children: [new Paragraph({ children: [new TextRun({ text, bold: header, size: 17, color: header ? 'FFFFFF' : undefined })] })],
          }),
      ),
    })
  return Packer.toBlob(
    new Document({
      title: `${BRAND.name} ${title}`,
      creator: BRAND.name,
      styles: { default: { document: { run: { font: 'Calibri' } } } },
      sections: [
        {
          properties: {
            page: {
              size: { orientation: PageOrientation.LANDSCAPE, width: 11906, height: 16838 },
              margin: { top: 720, bottom: 720, left: 720, right: 720 },
            },
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      size: 16,
                      color: '64748B',
                      children: [`${BRAND.name} · ${title} · Page `, PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES],
                    }),
                  ],
                }),
              ],
            }),
          },
          children: [
            new Paragraph({
              border: { bottom: { style: BorderStyle.SINGLE, size: 12, space: 8, color: BRAND.color.slice(1) } },
              spacing: { after: 200 },
              children: [
                new ImageRun({
                  type: 'png',
                  data: logoData,
                  transformation: { width: logo.width, height: logo.height },
                  altText: { name: BRAND.name, title: BRAND.name, description: `${BRAND.name} logo` },
                }),
              ],
            }),
            new Paragraph({
              heading: HeadingLevel.HEADING_1,
              children: [new TextRun({ text: title, bold: true, size: 34, color: '0F172A' })],
            }),
            new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: subtitle, size: 19, color: '64748B' })] }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
              rows: [row(columns, true), ...rows.map((cells, i) => row(cells.map(cellText), false, i % 2 === 1))],
            }),
          ],
        },
      ],
    }),
  )
}

async function toImage({ title, subtitle, columns, rows }: ExportTable): Promise<Blob> {
  if (rows.length > MAX_IMAGE_ROWS) {
    throw new Error(`An image fits up to ${MAX_IMAGE_ROWS} rows. Search for fewer, or choose PDF, Excel or Word.`)
  }
  const logo = await drawLogo()
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser could not create the image.')

  const font = '13px Inter, system-ui, sans-serif'
  const bold = `600 ${font}`
  const [pad, rowHeight, top, scale] = [28, 28, 156, 2]
  const text = rows.map((row) => row.map(cellText))
  context.font = bold
  const widths = columns.map((column, i) =>
    Math.ceil(Math.max(...[column, ...text.map((row) => row[i])].map((value) => context.measureText(value).width))) + 22,
  )
  context.font = font
  const width = Math.max(
    420,
    widths.reduce((sum, value) => sum + value, 0) + pad * 2,
    Math.ceil(context.measureText(subtitle).width) + pad * 2,
  )
  const height = top + rowHeight * (rows.length + 1) + pad + 22
  canvas.width = width * scale
  canvas.height = height * scale
  context.scale(scale, scale)
  context.textBaseline = 'middle'

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(logo.canvas, pad, 24, logo.width, logo.height)
  context.fillStyle = BRAND.color
  context.fillRect(pad, 78, width - pad * 2, 2)
  context.fillStyle = '#0f172a'
  context.font = '600 20px Inter, system-ui, sans-serif'
  context.fillText(title, pad, 104)
  context.fillStyle = '#64748b'
  context.font = font
  context.fillText(subtitle, pad, 130)

  const line = (cells: string[], index: number) => {
    const y = top + index * rowHeight
    if (index % 2 === 0) {
      context.fillStyle = index === 0 ? BRAND.color : '#f1f5f9'
      context.fillRect(pad, y, width - pad * 2, rowHeight)
    }
    context.fillStyle = index === 0 ? '#ffffff' : '#0f172a'
    context.font = index === 0 ? bold : font
    let x = pad + 10
    cells.forEach((value, i) => {
      context.fillText(value, x, y + rowHeight / 2)
      x += widths[i]
    })
  }
  line(columns, 0)
  text.forEach((cells, i) => line(cells, i + 1))

  context.fillStyle = '#64748b'
  context.font = '12px Inter, system-ui, sans-serif'
  context.fillText(`${BRAND.name} · ${BRAND.tagline}`, pad, height - pad / 2 - 6)
  return toPng(canvas)
}
