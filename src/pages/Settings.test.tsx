import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { StoreProvider } from '../store'
import { flushSave } from '../test/helpers'
import { SettingsPage } from './Settings'

const setup = () =>
  render(
    <StoreProvider>
      <SettingsPage />
    </StoreProvider>,
  )

describe('SettingsPage theme', () => {
  it('shows all three choices at once, with System selected by default', () => {
    setup()
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked()
  })

  it('switches and persists the theme', async () => {
    setup()
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    await flushSave()
    expect(JSON.parse(localStorage.getItem('lesson-notes:v1')!).theme).toBe('dark')
  })

  it('supports arrow-key navigation', async () => {
    setup()
    screen.getByRole('radio', { name: 'System' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked()
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})

describe('SettingsPage backup', () => {
  const upload = (text: string) =>
    userEvent.upload(document.querySelector('input[type=file]') as HTMLInputElement, new File([text], 'backup.json', { type: 'application/json' }))

  it('explains how to recover from a file that is not a backup, without raw error text', async () => {
    setup()
    await upload('{"hello": 1}')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent("Couldn't import this file. Choose a .json file made with Export JSON."))
    expect(screen.getByRole('status')).not.toHaveTextContent('Not a Lesson Notes backup')
  })

  it('names the replace action in full', async () => {
    setup()
    await upload(JSON.stringify({ version: 2, students: [{ id: 's1', firstName: 'Riley', createdAt: 0 }], lessons: [] }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Replace all data' }))
    expect(screen.getByRole('status')).toHaveTextContent('Backup restored.')
  })
})
