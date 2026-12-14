import { Check, Copy, Eye, EyeOff, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { uid } from '../lib/ids'
import type { Student, StudentLogin } from '../types'
import { Button, ConfirmDialog, Dialog, EmptyState, Field, Input } from './ui'

type Draft = Omit<StudentLogin, 'id'>

function LoginForm({ initial, onSubmit }: { initial?: Draft; onSubmit: (v: Draft) => void }) {
  const [v, setV] = useState<Draft>(initial ?? { site: '', username: '', password: '' })
  const set = (k: keyof Draft) => (e: ChangeEvent<HTMLInputElement>) => setV((d) => ({ ...d, [k]: e.target.value }))
  const ok = v.site.trim() || v.username.trim() || v.password
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onSubmit({ site: v.site.trim(), username: v.username.trim(), password: v.password })
      }}
    >
      <Field label="Site or app">
        <Input autoFocus value={v.site} placeholder="e.g. Scratch, code.org" onChange={set('site')} />
      </Field>
      <Field label="Username or email">
        <Input value={v.username} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={set('username')} />
      </Field>
      <Field label="Password">
        {/* Plain text on purpose: it is typed in to be read back later, and autofill must not offer the instructor's own. */}
        <Input value={v.password} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={set('password')} />
      </Field>
      <Button type="submit" variant="primary" className="w-full" disabled={!ok}>Save login</Button>
    </form>
  )
}

function CopyButton({ value, label, onCopied }: { value: string; label: string; onCopied: (what: string) => void }) {
  const [done, setDone] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      aria-label={done ? `${label} copied` : `Copy ${label}`}
      className="grid size-11 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg md:size-8"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setDone(true)
          onCopied(`${label[0].toUpperCase()}${label.slice(1)} copied`)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => setDone(false), 1600)
        } catch {
          onCopied('Copy was blocked by the browser. Show the value and copy it by hand.')
        }
      }}
    >
      {done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
    </button>
  )
}

function LoginRow({
  login, name, onEdit, onDelete, onCopied,
}: { login: StudentLogin; name: string; onEdit: () => void; onDelete: () => void; onCopied: (what: string) => void }) {
  const [show, setShow] = useState(false)
  return (
    <li className="rounded-lg border border-line bg-surface p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="min-w-0 font-semibold [overflow-wrap:anywhere]">{login.site || 'Untitled login'}</p>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" className="px-2.5" aria-label={`Edit ${name}`} onClick={onEdit}><Pencil size={16} /></Button>
          <Button variant="ghost" className="px-2.5 text-danger" aria-label={`Delete ${name}`} onClick={onDelete}><Trash2 size={16} /></Button>
        </div>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 text-sm">
        <dt className="text-muted">Username</dt>
        <dd className="flex min-w-0 items-center gap-1">
          <span className="min-w-0 font-mono [overflow-wrap:anywhere]">{login.username || '—'}</span>
          {login.username && <CopyButton value={login.username} label={`${name} username`} onCopied={onCopied} />}
        </dd>
        <dt className="text-muted">Password</dt>
        <dd className="flex min-w-0 items-center gap-1">
          <span className="min-w-0 font-mono [overflow-wrap:anywhere]">
            {login.password ? (show ? login.password : '••••••••') : '—'}
          </span>
          {login.password && (
            <>
              <button
                type="button"
                aria-label={show ? `Hide ${name} password` : `Show ${name} password`}
                aria-pressed={show}
                className="grid size-11 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg md:size-8"
                onClick={() => setShow((s) => !s)}
              >
                {show ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
              </button>
              <CopyButton value={login.password} label={`${name} password`} onCopied={onCopied} />
            </>
          )}
        </dd>
      </dl>
    </li>
  )
}

/** A student's saved logins, for when they forget theirs or the instructor needs into their account. */
export function Logins({ student, onChange }: { student: Student; onChange: (logins: StudentLogin[]) => void }) {
  const [editing, setEditing] = useState<{ login?: StudentLogin } | null>(null)
  const [toDelete, setToDelete] = useState<StudentLogin | null>(null)
  const [announce, setAnnounce] = useState('')
  const logins = student.logins
  // Each row's buttons need a name that tells it apart: the site, else the username, else its place in the list.
  const nameOf = (l: StudentLogin) => l.site.trim() || l.username.trim() || `login ${logins.indexOf(l) + 1}`

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Button onClick={() => setEditing({})}><Plus size={16} />Add login</Button>
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <Lock size={14} aria-hidden /> Only in this browser and your backups, not encrypted. Never in a note.
        </p>
      </div>
      {logins.length === 0 ? (
        <EmptyState title="No logins saved" body={`Optional. Save ${student.firstName}’s username and password for a site in case they forget it.`} />
      ) : (
        <ul className="space-y-2">
          {logins.map((l) => (
            <LoginRow key={l.id} login={l} name={nameOf(l)} onEdit={() => setEditing({ login: l })} onDelete={() => setToDelete(l)} onCopied={setAnnounce} />
          ))}
        </ul>
      )}
      {/* Always mounted, so the outcome of a Copy button is announced. */}
      <p role="status" className="sr-only">{announce}</p>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} title={editing?.login ? 'Edit login' : 'Add login'}>
        {editing && (
          <LoginForm
            initial={editing.login}
            onSubmit={(v) => {
              const edit = editing.login
              onChange(edit ? logins.map((l) => (l.id === edit.id ? { ...l, ...v } : l)) : [...logins, { id: uid(), ...v }])
              setEditing(null)
            }}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete ? nameOf(toDelete) : 'this login'}?`}
        description="The username and password are removed. This can’t be undone."
        confirmLabel="Delete login"
        onConfirm={() => toDelete && onChange(logins.filter((l) => l.id !== toDelete.id))}
      />
    </>
  )
}
