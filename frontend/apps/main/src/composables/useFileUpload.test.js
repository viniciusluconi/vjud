import { beforeEach, describe, expect, it, vi } from 'vitest'

// Each upload resolves only when the test says so, to land files in any order.
const pending = new Map()
vi.mock('../api', () => ({
  default: {
    uploadMedia: vi.fn(
      ({ files }) =>
        new Promise((resolve, reject) => {
          pending.set(files, { resolve, reject })
        })
    )
  }
}))
vi.mock('./useEmitter', () => ({ useEmitter: () => ({ emit: vi.fn() }) }))

const { useFileUpload } = await import('./useFileUpload')

const file = (name) => ({ name, type: 'application/pdf', size: 10 })
const finish = async (picked, uuid) => {
  pending.get(picked).resolve({ data: { data: { uuid, filename: picked.name } } })
  // Let the landing chain run.
  for (let i = 0; i < 10; i++) await Promise.resolve()
}
const fail = async (picked) => {
  pending.get(picked).reject(new Error('upload failed'))
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

describe('useFileUpload', () => {
  beforeEach(() => pending.clear())

  it('adds a second batch to the files still uploading and lands all in picking order', async () => {
    const onFileUploadSuccess = vi.fn()
    const upload = useFileUpload({ onFileUploadSuccess })
    const a = file('a.pdf')
    const b = file('b.pdf')
    upload.uploadFiles([a])
    upload.uploadFiles([b])
    expect(upload.uploadingFiles.value).toEqual([a, b])

    // The later file finishes first, but waits for the earlier one.
    await finish(b, 'u-b')
    expect(upload.mediaFiles.value).toEqual([])
    await finish(a, 'u-a')
    expect(upload.mediaFiles.value.map((f) => f.uuid)).toEqual(['u-a', 'u-b'])
    expect(upload.uploadingFiles.value).toEqual([])
    expect(onFileUploadSuccess).toHaveBeenNthCalledWith(1, expect.objectContaining({ uuid: 'u-a' }), a)
    expect(onFileUploadSuccess).toHaveBeenNthCalledWith(2, expect.objectContaining({ uuid: 'u-b' }), b)
  })

  it('tells two files with the same name apart', async () => {
    const upload = useFileUpload()
    const first = file('boleto.pdf')
    const second = file('boleto.pdf')
    upload.uploadFiles([first, second])
    await finish(first, 'u-1')
    expect(upload.uploadingFiles.value).toEqual([second])
    await finish(second, 'u-2')
    expect(upload.mediaFiles.value.map((f) => f.uuid)).toEqual(['u-1', 'u-2'])
  })

  it('leaves out a file taken back while it uploads', async () => {
    const upload = useFileUpload()
    const kept = file('kept.pdf')
    const dropped = file('dropped.pdf')
    upload.uploadFiles([kept, dropped])
    upload.cancelUpload(dropped)
    expect(upload.uploadingFiles.value).toEqual([kept])
    await finish(dropped, 'u-dropped')
    await finish(kept, 'u-kept')
    expect(upload.mediaFiles.value.map((f) => f.uuid)).toEqual(['u-kept'])
  })

  it('takes every upload back at once', async () => {
    const upload = useFileUpload()
    const a = file('a.pdf')
    const b = file('b.pdf')
    upload.uploadFiles([a, b])
    upload.cancelUploads()
    expect(upload.uploadingFiles.value).toEqual([])
    await finish(a, 'u-a')
    await finish(b, 'u-b')
    expect(upload.mediaFiles.value).toEqual([])
  })

  it('hands over the files still uploading, each landing where its taker says', async () => {
    const upload = useFileUpload({ onUploadError: vi.fn() })
    const a = file('a.pdf')
    const b = file('b.pdf')
    upload.uploadFiles([a, b])
    const taken = upload.takeUploads()
    expect(taken.map((entry) => entry.file)).toEqual([a, b])
    expect(upload.uploadingFiles.value).toEqual([])

    // What is picked next does not wait for them.
    const next = file('next.pdf')
    upload.uploadFiles([next])
    await finish(next, 'u-next')
    expect(upload.mediaFiles.value.map((f) => f.uuid)).toEqual(['u-next'])
    await finish(a, 'u-a')
    await fail(b)
    expect(await taken[0].uploaded).toMatchObject({ uuid: 'u-a' })
    expect(await taken[1].uploaded).toBeNull()
    expect(upload.mediaFiles.value.map((f) => f.uuid)).toEqual(['u-next'])
  })

  it('drops a failed upload from the list and goes on with the rest', async () => {
    const upload = useFileUpload({ onUploadError: vi.fn() })
    const broken = file('broken.pdf')
    const fine = file('fine.pdf')
    upload.uploadFiles([broken, fine])
    await fail(broken)
    await finish(fine, 'u-fine')
    expect(upload.uploadingFiles.value).toEqual([])
    expect(upload.mediaFiles.value.map((f) => f.uuid)).toEqual(['u-fine'])
  })
})
