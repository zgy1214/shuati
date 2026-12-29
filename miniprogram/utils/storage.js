const DEFAULT_BANK = 'anti-counterfeit-2026'
function storageKey(key) {
  const app = getApp()
  const bankId = app && app.globalData && app.globalData.bankId || DEFAULT_BANK
  // Existing keys remain the old bank's namespace: no copying or deletion on upgrade.
  return bankId === DEFAULT_BANK ? key : 'bank:' + (bankId === 'cfa-l1' ? 'cfa-l1-preview' : bankId) + ':' + key
}
function get(key, fallback) {
  const value = wx.getStorageSync(storageKey(key))
  return value === '' || value === undefined ? fallback : value
}
function set(key, value) { wx.setStorageSync(storageKey(key), value) }

// Keep existing notes in place. Bound each new storage entry even when every
// question has a 1,000-character note. All shipped question IDs end in digits.
const NOTE_BUCKETS = 16
function noteBucket(id) {
  const suffix = String(id).match(/\d+$/)
  return 'questionNotes:' + (suffix ? Number(suffix[0]) % NOTE_BUCKETS : 0)
}
function getNote(id) {
  return get(noteBucket(id), {})[id] || get('questionNotes', {})[id]
}
function getNotes() {
  const notes = get('questionNotes', {})
  for (let i = 0; i < NOTE_BUCKETS; i++) {
    Object.assign(notes, get('questionNotes:' + i, {}))
  }
  return notes
}
function saveNote(id, content) {
  const legacy = get('questionNotes', {})
  const key = legacy[id] ? 'questionNotes' : noteBucket(id)
  const notes = legacy[id] ? legacy : get(key, {})
  if (content) notes[id] = { content, updatedAt: Date.now() }
  else delete notes[id]
  set(key, notes)
}
module.exports = { get, set, getNote, getNotes, saveNote }
