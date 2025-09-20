import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { type TablesInsert } from '@/database.types'

type FlashcardPayload = Array<{ front: string; back: string }>

type Body = {
  fileId: string
  text?: string
  instructions?: string
  sessionId?: string
  flashcards?: Array<{ front: string; back: string }>
}

export async function POST(request: Request) {
  try {
    // The client sends JSON (not query params)
    const { fileId, sessionId, flashcards }: Body = await request.json()

    if (!fileId || !sessionId) {
      return new NextResponse('Missing pdfId or sessionId', { status: 400 })
    }
    if (!flashcards || flashcards.length === 0) {
      return new NextResponse('Missing flashcards payload', { status: 400 })
    }

    const supabase = await createClient()
    const rows: TablesInsert<'flashcards'>[] = flashcards.map((f) => ({
      pdf_id: fileId,
      session_id: sessionId,
      front: f.front,
      back: f.back,
    }))

    const { error } = await supabase.from('flashcards').insert(rows as unknown as never)

    if (error) {
      console.error('Error inserting flashcards:', error)
      return new NextResponse(error.message, { status: 500 })
    }
    return new NextResponse('ok', { status: 200 })
  } catch (e: unknown) {
    const error = e as Error
    return new NextResponse(error.message, { status: 500 })
  }
}
