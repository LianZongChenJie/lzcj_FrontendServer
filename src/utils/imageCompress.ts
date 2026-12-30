import { dataURLtoBlob } from '@/utils/filt'

/**
 * 图片压缩工具（浏览器端，上传前压缩，Canvas 实现）
 *
 * 目的：减小管理端上传图片的存储体积，同时直接降低展示端图片的下载体积
 * 规则：
 * - 仅处理 jpeg / png：jpeg 按 quality 重编码；png 保持 png 格式（仅缩放，兼容透明与清晰度）
 * - 其它格式（gif 动图、webp、bmp 等）返回 null，调用方按原图上传（避免破坏动图与浏览器兼容性问题）
 * - 等比缩放：最长边不超过 maxEdge，小于上限不会放大
 */
export interface ImageCompressOptions {
  /** 最长边像素上限，默认 1920；小于等于 0 时不缩放 */
  maxEdge?: number
  /** jpeg 重编码质量（0~1），默认 0.85；对 png 不生效 */
  quality?: number
}

/** 是否支持压缩的图片类型 */
export const isCompressibleImage = (type: string): boolean =>
  type === 'image/jpeg' || type === 'image/jpg' || type === 'image/pjpeg' || type === 'image/png'

/**
 * 压缩图片，返回 Blob。不支持的格式或环境返回 null，异常时 reject。
 */
export const compressImage = (file: File, options: ImageCompressOptions = {}): Promise<Blob | null> => {
  const { maxEdge = 1920, quality = 0.85 } = options
  return new Promise((resolve, reject) => {
    if (!isCompressibleImage(file.type)) return resolve(null)
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const naturalWidth = img.naturalWidth
      const naturalHeight = img.naturalHeight
      if (!naturalWidth || !naturalHeight) return reject(new Error('图片尺寸读取失败'))
      const scale = maxEdge > 0 ? Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight)) : 1
      const width = Math.max(1, Math.round(naturalWidth * scale))
      const height = Math.max(1, Math.round(naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('canvas 不可用'))
      ctx.drawImage(img, 0, 0, width, height)
      // png 保持 png（仅缩放）；jpeg 走质量压缩
      const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
      const onBlob = (blob: Blob | null) =>
        blob ? resolve(blob) : reject(new Error('图片压缩失败'))
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(onBlob, mime, quality)
      } else {
        try {
          onBlob(dataURLtoBlob(canvas.toDataURL(mime, quality)))
        } catch (e) {
          reject(e)
        }
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('图片加载失败'))
    }
    img.src = url
  })
}

/**
 * 压缩并包装为 File（保留原文件名与 uid，用于 element-plus before-upload 返回新文件）
 * @param file 原文件（UploadRawFile）
 * @param options 压缩参数；可携带 uid 保持组件内文件标识
 * @returns 压缩后更小的 File；不可压缩 / 压缩后更大 / 失败时返回 null（调用方应使用原文件）
 */
export const compressImageToFile = async (
  file: File,
  options: ImageCompressOptions & { uid?: number } = {}
): Promise<File | null> => {
  const { uid, ...compressOptions } = options
  try {
    const blob = await compressImage(file, compressOptions)
    if (!blob || blob.size >= file.size) return null
    const compressed = new File([blob], file.name, {
      type: blob.type || file.type,
      lastModified: Date.now()
    }) as File & { uid?: number }
    if (uid !== undefined) compressed.uid = uid
    return compressed
  } catch (e) {
    console.warn('[imageCompress][压缩失败，使用原图上传]', e)
    return null
  }
}
