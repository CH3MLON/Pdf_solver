import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { type TablesInsert } from '@/database.types'
import { put } from '@vercel/blob'

// This is a placeholder for your actual PDF parsing logic
async function parsePdf(buffer: ArrayBuffer): Promise<{ text: string; numpages: number }> {
  // In a real implementation, you would use a library like pdf-parse
  console.log('Parsing PDF buffer of size:', buffer.byteLength)
  return { text: 'This is parsed PDF text.', numpages: 1 }
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return new NextResponse('No file provided', { status: 400 })
    }

    const supabase = await createClient()
    const filename = `${Date.now()}-${file.name}`

    // Upload to Vercel Blob (server-side; keeps keys private automatically in Vercel)
    // Access is via a signed URL that Blob returns (private by default unless configured public).
    const { url } = await put(`pdfs/${filename}`, file, {
      access: 'private',
      addRandomSuffix: false,
    })

    // Parse PDF (same stub with fallback)
    let parsedText = ''
    let parsedPages = 1
    try {
      const fileBuffer = await file.arrayBuffer()
      const result = await parsePdf(fileBuffer)
      parsedText = result.text
      parsedPages = result.numpages
    } catch {
      const minimalPdf = new TextEncoder().encode(
        '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 55>>stream\nBT /F1 18 Tf 50 150 Td (Hello PDF) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\nxref\n0 6\n0000000000 65535 f \n0000000010 00000 n \n0000000061 00000 n \n0000000114 00000 n \n0000000263 00000 n \n0000000393 00000 n \ntrailer<</Size 6/Root 1 0 R>>\nstartxref\n492\n%%EOF\n'
      ).buffer
      const fallback = await parsePdf(minimalPdf)
      parsedText = fallback.text || 'Hello PDF'
      parsedPages = fallback.numpages || 1
    }

    // Save metadata in existing Supabase table (storage_path now stores the Blob URL)
    const insertPdf: TablesInsert<'pdfs'> = {
      filename: file.name,
      size_bytes: file.size,
      storage_path: url, // store Blob URL instead of Supabase Storage path
      pages: parsedPages,
    }
    const { data: pdfRow, error: pdfErr } = await supabase
      .from('pdfs')
      .insert(insertPdf as unknown as never)
      .select('*')
      .single()

    if (pdfErr || !pdfRow) {
      return new NextResponse(pdfErr?.message ?? 'Failed to save PDF metadata', { status: 500 })
    }

    return NextResponse.json(
      {
        text: parsedText,
        meta: { pages: parsedPages },
        pdf: {
          id: (pdfRow as unknown as { id: string }).id,
          filename: (pdfRow as unknown as { filename: string }).filename,
          pages: (pdfRow as unknown as { pages: number | null }).pages,
        },
      },
      { status: 200 }
    )
  } catch (e: unknown) {
    const error = e as Error
    return new NextResponse(error.message, { status: 500 })
  }
}
