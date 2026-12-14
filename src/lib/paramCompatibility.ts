import { DEFAULT_PARAMS, type AppSettings, type TaskParams } from '../types'
import { getActiveApiProfile } from './apiProfiles'
import { getMultimodalFamily } from './multimodalPreset'
import { aspectRatioForGemini, normalizeImageSize, snapToAdobeSize, toPixelSize } from './size'

export const DEFAULT_FAL_IMAGE_SIZE = '1360x1024'
export const MAX_FAL_OUTPUT_IMAGES = 4
export const MAX_OPENAI_OUTPUT_IMAGES = 10

export function getOutputImageLimitForSettings(settings: AppSettings) {
  const family = getMultimodalFamily(getActiveApiProfile(settings))
  if (family) return family.fixedN ?? family.maxN
  return getActiveApiProfile(settings).provider === 'fal' ? MAX_FAL_OUTPUT_IMAGES : MAX_OPENAI_OUTPUT_IMAGES
}

export function normalizeParamsForSettings(
  params: TaskParams,
  settings: AppSettings,
  options: { hasInputImages?: boolean } = {},
): TaskParams {
  const activeProfile = getActiveApiProfile(settings)
  const family = getMultimodalFamily(activeProfile)
  const outputImageLimit = getOutputImageLimitForSettings(settings)
  const nextParams: TaskParams = {
    ...params,
    size: normalizeImageSize(params.size) || DEFAULT_PARAMS.size,
    n: Math.min(outputImageLimit, Math.max(1, params.n || DEFAULT_PARAMS.n)),
    detail_level: params.detail_level == null
      ? null
      : Math.min(5, Math.max(1, Math.trunc(params.detail_level))),
  }

  if (activeProfile.provider === 'openai' && activeProfile.codexCli) {
    nextParams.quality = DEFAULT_PARAMS.quality
  }

  if (activeProfile.provider === 'fal') {
    if (!options.hasInputImages && nextParams.size === 'auto') nextParams.size = DEFAULT_FAL_IMAGE_SIZE
    if (nextParams.quality === 'auto') nextParams.quality = 'high'
    nextParams.moderation = DEFAULT_PARAMS.moderation
    nextParams.output_compression = DEFAULT_PARAMS.output_compression
  }

  if (family) {
    // 从比例画幅(Midjourney)切到图片接口家族时,把 1:1/3:4 转回像素尺寸
    if (family.sizeMode !== 'ratio' && nextParams.size !== 'auto') {
      const pixelSize = toPixelSize(nextParams.size)
      nextParams.size = family.sizeMode === 'adobe' ? snapToAdobeSize(pixelSize) : pixelSize
    }
    // Midjourney 的画幅是比例字符串(3:4),不接受像素尺寸
    if (family.channel === 'midjourney' && nextParams.size !== 'auto') {
      nextParams.size = aspectRatioForGemini(nextParams.size) ?? nextParams.size
    }
    if (family.fixedN) nextParams.n = family.fixedN
    if (!family.qualities.length) {
      nextParams.quality = 'auto'
    } else if (!family.qualities.includes(nextParams.quality)) {
      nextParams.quality = family.qualities.includes('auto') ? 'auto' : family.qualities[0] as TaskParams['quality']
    }
    if (!family.formats.length) {
      nextParams.output_format = 'png'
    } else if (!family.formats.includes(nextParams.output_format)) {
      nextParams.output_format = family.formats[0]
    }
    if (!family.moderation) nextParams.moderation = 'auto'
    if (!family.compression) nextParams.output_compression = null
    if (!family.detailLevel) nextParams.detail_level = null
  }

  // grok 系模型不接受 size:auto(实测报 invalid image size: auto),替换为具体尺寸
  if (activeProfile.provider === 'openai' && activeProfile.model.startsWith('grok-') && nextParams.size === 'auto') {
    nextParams.size = '1024x1024'
  }

  if (nextParams.output_format === 'png') {
    nextParams.output_compression = DEFAULT_PARAMS.output_compression
  }

  return nextParams
}

export function getChangedParams(current: TaskParams, next: TaskParams): Partial<TaskParams> {
  const patch: Partial<TaskParams> = {}
  for (const key of Object.keys(next) as Array<keyof TaskParams>) {
    if (current[key] !== next[key]) {
      ;(patch as Record<keyof TaskParams, TaskParams[keyof TaskParams]>)[key] = next[key]
    }
  }
  return patch
}
