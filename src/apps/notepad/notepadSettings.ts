import {
  getStoredValue,
  notifyStoredValueChanged,
  persistStoredValue,
} from '../../storage/indexedDb'

export interface NotepadSettings {
  autoSave: boolean
  wordWrap: boolean
  showStatusBar: boolean
  fontSize: number
  tabSize: number
  lineNumbers: boolean
}

export const DEFAULT_NOTEPAD_SETTINGS: NotepadSettings = {
  autoSave: false,
  wordWrap: true,
  showStatusBar: true,
  fontSize: 13,
  tabSize: 2,
  lineNumbers: false,
}

export const NOTEPAD_SETTINGS_KEY = 'nexos:notepad-settings'

export async function loadNotepadSettings(): Promise<NotepadSettings> {
  const stored = await getStoredValue<Partial<NotepadSettings>>(NOTEPAD_SETTINGS_KEY)
  return { ...DEFAULT_NOTEPAD_SETTINGS, ...stored }
}

export function saveNotepadSettings(settings: NotepadSettings): void {
  persistStoredValue(NOTEPAD_SETTINGS_KEY, settings, () =>
    notifyStoredValueChanged(NOTEPAD_SETTINGS_KEY),
  )
}

