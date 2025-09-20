'use client'

import { useMemo, useRef, useState } from 'react'

type LocalFile = {
  id: string
  name: string
  size: number
  createdAt: number
  text?: string // extracted text from server
  status?: 'idle' | 'parsing' | 'ready' | 'error'
  error?: string
  pdfId?: string // Supabase row id
}

type Message = {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  createdAt: number
}

export default function Home() {
  const [files, setFiles] = useState<LocalFile[]>([])
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loadingAnswer, setLoadingAnswer] = useState<boolean>(false)
  const [flashcards, setFlashcards] = useState<Array<{ front: string; back: string }>>([])
  const [input, setInput] = useState<string>('')
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const selectedFile = useMemo(
    () => files.find(f => f.id === selectedFileId) ?? null,
    [files, selectedFileId]
  )

  const onUploadClick = () => {
    fileInputRef.current?.click()
  }

  const onFileSelect: React.ChangeEventHandler<HTMLInputElement> = async (e) => {
    const list = e.target.files
    if (!list || list.length === 0) return
    const baseFiles = Array.from(list).map<LocalFile>((f) => ({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: f.name,
      size: f.size,
      createdAt: Date.now(),
      status: 'parsing',
    }))
    // optimistic add and select first
    setFiles((prev) => {
      const merged = [...baseFiles, ...prev]
      if (!selectedFileId && merged.length > 0) {
        setSelectedFileId(merged[0].id)
      }
      return merged
    })

    // send parsing requests sequentially to keep it simple
    for (let i = 0; i < list.length; i++) {
      const f = list[i]
      const localId = baseFiles[i].id
      try {
        const form = new FormData()
        form.append('file', f)
        const res = await fetch('/api/parse-pdf', {
          method: 'POST',
          body: form,
        })
        if (!res.ok) {
          const errText = await res.text().catch(() => 'Failed to parse PDF')
          throw new Error(errText || 'Failed to parse PDF')
        }
        const data: { text: string; meta?: { pages?: number }; pdf?: { id: string } } = await res.json()
        setFiles((prev) =>
          prev.map((pf) =>
            pf.id === localId
              ? { ...pf, status: 'ready', text: data.text, pdfId: data.pdf?.id }
              : pf
          )
        )
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unknown error parsing PDF'
        setFiles((prev) =>
          prev.map((pf) =>
            pf.id === localId ? { ...pf, status: 'error', error: msg } : pf
          )
        )
      }
    }

    // reset input
    e.target.value = ''
  }

  const onRemoveFile = (id: string) => {
    setFiles((prev) => prev.filter(f => f.id !== id))
    setMessages((prev) => prev) // keep chat; could clear if desired
    if (selectedFileId === id) {
      const remaining = files.filter(f => f.id !== id)
      setSelectedFileId(remaining[0]?.id ?? null)
    }
    setFlashcards((prev) => prev) // keep current flashcards; optional to clear
  }

  const onAsk = async () => {
    const trimmed = input.trim()
    if (!trimmed) return
    if (!selectedFile || !selectedFile.text) {
      // No selected file or text to query
      return
    }
    const newMsg: Message = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      role: 'user',
      content: trimmed,
      createdAt: Date.now(),
    }
    setMessages((prev) => [...prev, newMsg])
    setInput('')
    setLoadingAnswer(true)
    try {
      const res = await fetch('/api/qna', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileId: selectedFile.pdfId ?? selectedFile.id,
          question: trimmed,
          text: selectedFile.text,
          sessionId: currentSessionId || undefined,
          sessionTitle: selectedFile.name,
        }),
      })
      if (!res.ok) {
        const errText = await res.text().catch(() => 'Failed to get answer')
        throw new Error(errText || 'Failed to get answer')
      }
      const data: { answer: string; sessionId?: string } = await res.json()
      if (data.sessionId && !currentSessionId) {
        setCurrentSessionId(data.sessionId)
      }
      const assistantMsg: Message = {
        id: `${Date.now() + 1}_${Math.random().toString(36).slice(2, 8)}`,
        role: 'assistant',
        content: data.answer,
        createdAt: Date.now() + 1,
      }
      setMessages((prev) => [...prev, assistantMsg])
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : 'Unknown error'
      const assistantMsg: Message = {
        id: `${Date.now() + 1}_${Math.random().toString(36).slice(2, 8)}`,
        role: 'assistant',
        content: `Error: ${errMsg}`,
        createdAt: Date.now() + 1,
      }
      setMessages((prev) => [...prev, assistantMsg])
    } finally {
      setLoadingAnswer(false)
    }
  }

  const onKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      onAsk()
    }
  }

  return (
    <div className="min-h-screen">
      <TopNav />
      <div className="mx-auto max-w-7xl grid grid-cols-12 gap-6 p-6">
        <aside className="col-span-12 lg:col-span-4 xl:col-span-3 space-y-4">
          <div className="glass rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-lg">Your Documents</h2>
              <button
                onClick={onUploadClick}
                className="btn-primary px-3 py-2 rounded-lg text-sm"
                aria-label="Upload PDF"
              >
                Upload PDF
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                multiple
                className="hidden"
                onChange={onFileSelect}
              />
            </div>
            {files.length === 0 ? (
              <EmptyFiles />
            ) : (
              <ul className="space-y-2">
                {files.map((f) => (
                  <li key={f.id}>
                    <button
                      onClick={() => setSelectedFileId(f.id)}
                      className={`w-full text-left group rounded-lg border p-3 transition ${
                        selectedFileId === f.id
                          ? 'border-indigo-500/60 bg-indigo-50/50 dark:bg-indigo-500/10'
                          : 'border-[rgb(var(--border))] hover:bg-black/5 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{f.name}</p>
                          <p className="text-xs opacity-70">
                            {(f.size / 1024).toFixed(1)} KB • {new Date(f.createdAt).toLocaleDateString()}
                          </p>
                          {f.status === 'parsing' && (
                            <p className="text-xs opacity-80 mt-1">Parsing...</p>
                          )}
                          {f.status === 'error' && (
                            <p className="text-xs text-red-500 mt-1 truncate">
                              {f.error ?? 'Parse error'}
                            </p>
                          )}
                          {f.status === 'ready' && (
                            <p className="text-xs text-emerald-600 mt-1">Text extracted</p>
                          )}
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            onRemoveFile(f.id)
                          }}
                          className="ml-3 text-sm opacity-70 hover:opacity-100 hover:text-red-500"
                          aria-label={`Remove ${f.name}`}
                        >
                          Remove
                        </button>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="glass rounded-xl p-4">
            <h3 className="font-semibold mb-2">Quick Actions</h3>
            <div className="grid grid-cols-2 gap-3">
              <ActionCard label="Summarize" />
              <ActionCard label="Key Points" />
              <ActionCard
                label="Generate Flashcards"
                onClick={async () => {
                  if (!selectedFile?.text) return
                  try {
                    const res = await fetch('/api/flashcards', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        fileId: selectedFile.pdfId ?? selectedFile.id,
                        text: selectedFile.text,
                        instructions: 'Create 8 concise Q/A flashcards.',
                        sessionId: currentSessionId || undefined,
                      }),
                    })
                    if (!res.ok) {
                      const errText = await res.text().catch(() => 'Failed to generate')
                      throw new Error(errText || 'Failed to generate flashcards')
                    }
                    const data: { flashcards: Array<{ front: string; back: string }> } = await res.json()
                    setFlashcards(data.flashcards)
                  } catch (e: unknown) {
                    // Surface a chat message with the error
                    const errMsg = e instanceof Error ? e.message : 'Unknown error generating flashcards'
                    setMessages((prev) => [
                      ...prev,
                      {
                        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                        role: 'assistant',
                        content: `Flashcard generation failed: ${errMsg}`,
                        createdAt: Date.now(),
                      },
                    ])
                  }
                }}
              />
              <ActionCard label="Find Definitions" />
            </div>
            <p className="text-xs mt-3 opacity-70">
              Actions will use AI and your PDF in later steps.
            </p>
          </div>
        </aside>

        <main className="col-span-12 lg:col-span-8 xl:col-span-9 space-y-4">
          <div className="glass rounded-xl p-5 min-h-[420px] flex flex-col">
            <header className="flex items-center justify-between pb-4 border-b border-[rgb(var(--border))]">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-indigo-500/10 flex items-center justify-center">
                  <span className="accent font-semibold">TL</span>
                </div>
                <div>
                  <h2 className="font-semibold leading-tight">
                    {selectedFile ? selectedFile.name : 'No document selected'}
                  </h2>
                  <p className="text-sm opacity-70">
                    Ask questions about your uploaded PDF
                  </p>
                </div>
              </div>
              <ThemeHint />
            </header>

            <section className="flex-1 overflow-auto py-4 space-y-3">
              {messages.length === 0 ? (
                <ChatEmptyState />
              ) : (
                messages.map((m) => (
                  <ChatBubble key={m.id} role={m.role} content={m.content} />
                ))
              )}
              {flashcards.length > 0 && (
                <div className="mt-4 space-y-2">
                  <h4 className="font-semibold">Flashcards</h4>
                  <ul className="grid md:grid-cols-2 gap-3">
                    {flashcards.map((fc, idx) => (
                      <li key={`${idx}_${fc.front.slice(0, 16)}`} className="rounded-lg border border-[rgb(var(--border))] p-3 bg-[rgb(var(--card))]">
                        <p className="text-xs opacity-70 mb-1">Q:</p>
                        <p className="font-medium mb-2">{fc.front}</p>
                        <p className="text-xs opacity-70 mb-1">A:</p>
                        <p>{fc.back}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <footer className="pt-3 border-t border-[rgb(var(--border))]">
              <div className="flex items-center gap-2">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKeyDown}
                  placeholder={selectedFile ? 'Ask a question about this PDF...' : 'Upload a PDF to start asking questions'}
                  className="input w-full rounded-lg px-4 py-3 outline-none"
                  aria-label="Chat input"
                />
                <button
                  onClick={onAsk}
                  className="btn-primary px-4 py-3 rounded-lg disabled:opacity-50"
                  disabled={!input.trim() || !selectedFile || loadingAnswer}
                >
                  {loadingAnswer ? 'Thinking...' : 'Ask'}
                </button>
              </div>
              <p className="text-xs opacity-70 mt-2">
                Press Enter to send. Shift+Enter for a new line.
              </p>
            </footer>
          </div>
        </main>
      </div>
      <Footer />
    </div>
  )
}

function TopNav() {
  return (
    <div className="sticky top-0 z-20">
      <div className="mx-auto max-w-7xl px-3 sm:px-6">
        <div className="glass rounded-b-2xl px-3 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="h-9 w-9 rounded-lg bg-indigo-500/20 flex items-center justify-center shrink-0">
              <span className="font-bold accent">TL</span>
            </div>
            <span className="font-semibold truncate">Project_pdf</span>
            <span className="hidden xs:inline text-sm opacity-70">Docs Q&A & Flashcards</span>
          </div>
          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
            <div className="hidden md:flex items-center gap-3">
              <a className="text-sm opacity-80 hover:opacity-100" href="#">
                Docs
              </a>
              <a className="text-sm opacity-80 hover:opacity-100" href="#">
                Changelog
              </a>
            </div>
            <button className="btn-primary px-3 py-2 rounded-lg text-sm shrink-0">
              Get Started
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Footer() {
  return (
    <div className="mx-auto max-w-7xl px-6 pb-8">
      <div className="mt-6 text-xs opacity-70">
        Built with Next.js and Tailwind. This is a UI-only step; functionality will be added later.
      </div>
    </div>
  )
}

function EmptyFiles() {
  return (
    <div className="rounded-lg border border-dashed border-[rgb(var(--border))] p-6 text-center">
      <p className="font-medium mb-1">No PDFs yet</p>
      <p className="text-sm opacity-70">
        Upload one or more PDFs to start asking questions and generating flashcards.
      </p>
    </div>
  )
}

function ActionCard({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <button
      className="rounded-lg border border-[rgb(var(--border))] px-3 py-3 text-sm hover:bg-black/5 dark:hover:bg-white/5 transition"
      type="button"
      onClick={onClick}
    >
      {label}
    </button>
  )
}

function ChatEmptyState() {
  return (
    <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center">
      <div className="h-16 w-16 rounded-2xl bg-indigo-500/10 flex items-center justify-center mb-4">
        <span className="accent font-bold text-lg">TL</span>
      </div>
      <h3 className="font-semibold mb-1">Ask about your document</h3>
      <p className="text-sm opacity-70 max-w-md">
        Upload a PDF, select it, and ask any question. We'll add parsing, AI responses, and flashcards in the next steps.
      </p>
    </div>
  )
}

function ChatBubble({ role, content }: { role: 'user' | 'assistant' | 'system'; content: string }) {
  const isUser = role === 'user'
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
          isUser
            ? 'bg-indigo-600 text-white'
            : 'bg-[rgb(var(--card))] border border-[rgb(var(--border))]'
        }`}
      >
        {content}
      </div>
    </div>
  )
}

function ThemeHint() {
  return (
    <div className="hidden sm:flex items-center gap-2 text-xs opacity-70">
      Use your system or devtools to toggle dark mode (class: dark)
      <span className="h-2 w-2 rounded-full bg-indigo-500/70" />
    </div>
  )
}
