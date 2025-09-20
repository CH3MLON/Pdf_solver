import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { type TablesInsert } from '@/database.types'

// Placeholder for your AI logic
async function getAnswerFromAI(question: string, context: string): Promise<string> {
  console.log('Getting answer for:', question, 'with context:', context.substring(0, 100))
  return `This is the AI's answer to "${question}".`
}

export async function POST(request: Request) {
  try {
    // Align with client payload sent from app/page.tsx
    const {
      question,
      fileId: pdfId,
      text: context,
      sessionId: incomingSessionId,
      sessionTitle, // optional, unused now
    }: {
      question: string
      fileId: string
      text: string
      sessionId?: string
      sessionTitle?: string
    } = await request.json()

    if (!question || !pdfId || !context) {
      return new NextResponse('Missing question, pdfId, or context', { status: 400 })
    }

    const supabase = await createClient()

    let sessionId = (incomingSessionId ?? '').trim()
    if (!sessionId) {
      const insertSession: TablesInsert<'chat_sessions'> = { pdf_id: pdfId, title: sessionTitle ?? null }
      const { data: session, error: sErr } = await supabase
        .from('chat_sessions')
        .insert(insertSession as unknown as never)
        .select('*')
        .single()

      if (sErr || !session) {
        console.error('Error creating session:', sErr)
        return new NextResponse(sErr?.message ?? 'Could not create session', { status: 500 })
      }
      sessionId = (session as unknown as { id: string }).id
    }

    const answer = await getAnswerFromAI(question, context)

    // Insert messages
    const userMsg: TablesInsert<'chat_messages'> = {
      session_id: sessionId,
      role: 'user',
      content: question,
    }
    const assistantMsg: TablesInsert<'chat_messages'> = {
      session_id: sessionId,
      role: 'assistant',
      content: answer,
    }
    await supabase.from('chat_messages').insert([userMsg, assistantMsg] as unknown as never)

    return NextResponse.json({ answer, sessionId })
  } catch (e: unknown) {
    const error = e as Error
    return new NextResponse(error.message, { status: 500 })
  }
}
