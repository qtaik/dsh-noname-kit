/** Accept one redundant media-directory prefix; validation still checks the result. */
export function normalizeMediaTarget(value, kind) {
  const target = String(value || '').replace(/\\/g, '/')
  return target.replace(kind === 'image' ? /^image\//i : /^audio\//i, '')
}
