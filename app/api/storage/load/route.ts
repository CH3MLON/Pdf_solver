import { NextResponse } from 'next/server'
import { createClient as createSbServer } from '@/lib/supabase/server'
import { type TablesInsert } from '@/database.types'

// Node runtime to use Node fetch and keep API key server-side
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type QnaBody = {
  fileId: string
  question: string
  text: string
  sessionId?: string
  sessionTitle?: string
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as QnaBody
    const { fileId: pdfId, question, text } = body
    if (!question || !text) {
      return new NextResponse('Missing question or text', { status: 400 })
    }

    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) {
      return new NextResponse('OPENAI_API_KEY not configured', { status: 500 })
    }

    // Using OpenAI Chat Completions endpoint (compatible schema)
    // We send a concise prompt grounded in the provided document text.
    const systemPrompt =
      'You are a helpful assistant. Answer based only on the provided document excerpt. If unsure, say you do not know.'
    const userPrompt = [
      'Document excerpt:',
      text.slice(0, 12000), // limit to avoid very large payloads; adjust as needed
      '',
      `Question: ${question}`,
    ].join('\n')

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.2,
      }),
    })

    if (!res.ok) {
      const errText = await res.text()
      return new NextResponse(`OpenAI error: ${errText}`, { status: 502 })
    }

    const data: {
      choices?: Array<{ message?: { content?: string } }>
    } = await res.json()

    const answer =
      data.choices?.[0]?.message?.content?.trim() ||
      'Sorry, I could not generate an answer.'

    // Persist chat: ensure a session, insert user and assistant messages
    const supabase = await createSbServer()
    let sessionId = (body.sessionId ?? '').trim()
    if (!sessionId) {
      const insertSession: TablesInsert<'chat_sessions'> = { pdf_id: pdfId }
      const { data: session, error: sErr } = await supabase
        .from('chat_sessions')
        .insert(insertSession as unknown as never)
        .select('*')
        .single()
      if (sErr || !session) {
        // If session creation fails, still return answer
        return NextResponse.json({ answer })
      }
      sessionId = (session as unknown as { id: string }).id
    }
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
    const message = e instanceof Error ? e.message : 'Server error'
    return new NextResponse(message, { status: 500 })
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const pdfId = searchParams.get('pdfId')

    if (!pdfId) {
      return new NextResponse('Missing pdfId', { status: 400 })
    }

    const supabase = await createSbServer()

    // Get the most recent session for this PDF
    const { data: sessions, error: sErr } = await supabase
      .from('chat_sessions')
      .select('id')
      .eq('pdf_id', pdfId)
      .order('created_at', { ascending: false })
      .limit(1)

    if (sErr) {
      console.error('Error fetching session:', sErr)
      return new NextResponse(sErr.message, { status: 500 })
    }

    const session = sessions?.[0]
    if (!session) {
      return NextResponse.json({ sessionId: null, messages: [], flashcards: [] })
    }

    const sessionId = (session as unknown as { id: string }).id

    const [{ data: messages }, { data: flashcards }] = await Promise.all([
      supabase.from('chat_messages').select('*').eq('session_id', sessionId).order('created_at'),
      supabase.from('flashcards').select('*').eq('session_id', sessionId).order('created_at'),
    ])

    return NextResponse.json({ sessionId, messages: messages ?? [], flashcards: flashcards ?? [] })
  } catch (e: unknown) {
    const error = e as Error
    return new NextResponse(error.message, { status: 500 })
  }
}
