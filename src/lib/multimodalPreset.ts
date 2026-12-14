import type { ApiProfile, CustomProviderDefinition } from '../types'

// VibeLearning Pro(multimodal.vibelearning.top)内置模型预设。
// 图片接口模型(POST /v1/images/generations,同步返回):gpt 系 $0.15/张、grok 系 $0.04~$0.08/张
// 聊天接口模型(Gemini 原生 /v1beta/.../generateContent,candidates 里返回 inlineData):banana 系 $0.12~$0.15/张
// Midjourney 走异步任务 /v1/midjourney/tasks,一次返回 4 张图。
// 同一站不同分组用不同 Key(2026-12 实测,详见站点 /docs)
export const MULTIMODAL_BASE_URL = 'https://multimodal.vibelearning.top/v1'
export const MULTIMODAL_PROFILE_PREFIX = 'multimodal-'
export const MULTIMODAL_CHAT_PROVIDER_ID = 'multimodal-chat'
export const MULTIMODAL_MJ_PROVIDER_ID = 'multimodal-midjourney'

// 内置配置目录版本:目录新增模型时 +1,老安装据此补齐增量(见 ensureMultimodalProfiles)
export const MULTIMODAL_CATALOG_VERSION = 3

// 聊天式生图服务商(grok/banana 等不走图片接口的模型走这里)
// 路径为 Gemini 原生 generateContent(比例控制只有原生通道生效,见 callChatImageApi 注释)
export const MULTIMODAL_CHAT_PROVIDER: CustomProviderDefinition = {
  id: MULTIMODAL_CHAT_PROVIDER_ID,
  name: 'Multimodal 聊天生图',
  template: 'chat-image',
  submit: {
    path: 'v1beta/models/{model}:generateContent',
    method: 'POST',
    contentType: 'json',
    body: {},
  },
}

// Midjourney 只提供异步任务接口,提交后轮询,一次返回 4 张独立图 URL
export const MULTIMODAL_MJ_PROVIDER: CustomProviderDefinition = {
  id: MULTIMODAL_MJ_PROVIDER_ID,
  name: 'Midjourney 异步任务',
  template: 'http-image',
  submit: {
    path: 'midjourney/tasks',
    method: 'POST',
    contentType: 'json',
    body: {
      model: '$profile.model',
      prompt: '$prompt',
      size: '$params.size',
    },
    taskIdPath: 'task_id',
    result: {
      imageUrlPaths: ['response.data.*.url'],
    },
  },
  poll: {
    path: 'midjourney/tasks/{task_id}',
    method: 'GET',
    intervalSeconds: 8,
    statusPath: 'status',
    successValues: ['completed', 'succeeded', 'success'],
    failureValues: ['failed', 'error', 'cancelled'],
    errorPath: 'error.message',
    result: {
      imageUrlPaths: ['response.data.*.url', 'data.*.url'],
    },
  },
}

export type MultimodalChannel = 'images' | 'chat' | 'midjourney'
export type MultimodalSizeMode = 'pixels' | 'ratio' | 'adobe'
export type MultimodalOutputFormat = 'png' | 'jpeg' | 'webp'
export type MultimodalRefImages = 'inline' | 'multipart' | 'url' | 'none'

export interface MultimodalFamilyPreset {
  id: string
  name: string
  /** 中转站分组名,建 Key 时选这个分组 */
  group: string
  channel: MultimodalChannel
  defaultModel: string
  models: string[]
  sizeMode: MultimodalSizeMode
  qualities: string[]
  formats: MultimodalOutputFormat[]
  moderation: boolean
  compression: boolean
  mask: boolean
  refImages: MultimodalRefImages
  maxRefImages: number
  maxN: number
  /** 固定返回张数(Midjourney 一次 4 张) */
  fixedN?: number
  detailLevel?: boolean
  note?: string
}

export interface MultimodalModelPreset {
  id: string
  name: string
  model: string
  channel: MultimodalChannel
  family: string
}

const BANANA_MODELS = [
  'gemini-3.1-flash-image-preview',
  'gemini-3.1-flash-image',
  'gemini-3-pro-image-preview',
  'gemini-nano-banana-3',
  'gemini-nano-banana-2.1',
]
const IMAGE2_MODELS = [
  'gpt-image-2',
  'gpt-image-2.5-flare',
  'gpt-image-2.5-sunburst',
  'gpt-image-2.6-flare',
  'gpt-image-2.6-sunburst',
]
const ADOBE_2526_MODELS = [
  'gpt-image-2.5-flare-ad1',
  'gpt-image-2.5-sunburst-ad1',
  'gpt-image-2.6-flare-ad1',
  'gpt-image-2.6-sunburst-ad1',
]
const T_MODELS = [
  'gpt-image-2-t',
  'gpt-image-2.5-flare-t',
  'gpt-image-2.5-sunburst-t',
  'gpt-image-2.6-flare-t',
  'gpt-image-2.6-sunburst-t',
]
const LEO_MODELS = ['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst']
const MJ_MODELS = ['Midjourney v8.2', 'Midjourney v8.1', 'Midjourney v7', 'Midjourney v6.1', 'Midjourney v6', 'midjourney']

export const MULTIMODAL_FAMILIES: MultimodalFamilyPreset[] = [
  {
    id: 'banana',
    name: 'Banana(Gemini)',
    group: 'banana',
    channel: 'chat',
    defaultModel: 'gemini-3.1-flash-image-preview',
    models: BANANA_MODELS,
    sizeMode: 'pixels',
    qualities: [],
    formats: ['png'],
    moderation: false,
    compression: false,
    mask: false,
    refImages: 'inline',
    maxRefImages: 6,
    maxN: 1,
    note: '走 Gemini 原生 generateContent;比例与 1K/2K/4K 档位在原生通道生效。',
  },
  {
    id: 'image2-plus',
    name: 'Image2 Plus(web-image2)',
    group: 'image2-plus',
    channel: 'images',
    defaultModel: 'gpt-image-2',
    models: IMAGE2_MODELS,
    sizeMode: 'pixels',
    qualities: ['auto', 'low', 'medium', 'high'],
    formats: ['png', 'jpeg', 'webp'],
    moderation: true,
    compression: true,
    mask: true,
    refImages: 'multipart',
    maxRefImages: 6,
    maxN: 10,
  },
  {
    id: 'adobe-image2',
    name: 'Adobe Image2(原生 4K)',
    group: 'adobe-image2-high',
    channel: 'images',
    defaultModel: 'gpt-image-2',
    models: ['gpt-image-2'],
    sizeMode: 'adobe',
    qualities: ['auto', 'low', 'medium', 'high'],
    formats: ['png', 'jpeg', 'webp'],
    moderation: false,
    compression: false,
    mask: false,
    refImages: 'multipart',
    maxRefImages: 6,
    maxN: 4,
    note: '必须使用 Adobe 尺寸表里的 widthxheight,不支持 mask。',
  },
  {
    id: 'adobe-2526',
    name: 'Adobe 2.5/2.6(高线)',
    group: 'adobe-2526-高线-1',
    channel: 'images',
    defaultModel: 'gpt-image-2.6-flare-ad1',
    models: ADOBE_2526_MODELS,
    sizeMode: 'adobe',
    qualities: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
    formats: ['png', 'jpeg', 'webp'],
    moderation: false,
    compression: false,
    mask: false,
    refImages: 'multipart',
    maxRefImages: 6,
    maxN: 4,
    detailLevel: true,
    note: '2.5/2.6 全参数,quality 按 low/medium/high 计费;detail_level 1-5 会覆盖 quality。',
  },
  {
    id: 'oai-image-volume',
    name: 'OAI 按量(oai-image-按量)',
    group: 'oai-image-按量',
    channel: 'images',
    defaultModel: 'gpt-image-2-t',
    models: T_MODELS,
    sizeMode: 'pixels',
    qualities: ['auto', 'low', 'medium', 'high'],
    formats: ['png', 'jpeg', 'webp'],
    moderation: true,
    compression: true,
    mask: true,
    refImages: 'url',
    maxRefImages: 6,
    maxN: 10,
    note: 'OpenAI 官转渠道,文生图与 multipart/URL 图生图均已验证。',
  },
  {
    id: 'oai-image',
    name: 'OAI 特价(oai-image)',
    group: 'oai-image',
    channel: 'images',
    defaultModel: 'gpt-image-2-t',
    models: T_MODELS,
    sizeMode: 'pixels',
    qualities: ['auto', 'low', 'medium', 'high'],
    formats: ['png', 'jpeg', 'webp'],
    moderation: true,
    compression: true,
    mask: true,
    refImages: 'url',
    maxRefImages: 6,
    maxN: 10,
  },
  {
    id: 'az-image',
    name: 'Azure 4K(az-image)',
    group: 'az-image',
    channel: 'images',
    defaultModel: 'gpt-image-2',
    models: IMAGE2_MODELS,
    sizeMode: 'adobe',
    qualities: ['auto', 'low', 'medium', 'high'],
    formats: ['png', 'jpeg', 'webp'],
    moderation: true,
    compression: true,
    mask: false,
    refImages: 'multipart',
    maxRefImages: 6,
    maxN: 4,
    note: 'Azure 直出原生 4K,带 c2pa 水印,不支持 xhigh/max。',
  },
  {
    id: 'openai-image-stable',
    name: 'OpenAI 稳定(openai-image-stable)',
    group: 'openai-image-stable',
    channel: 'images',
    defaultModel: 'gpt-image-2-t',
    models: T_MODELS,
    sizeMode: 'pixels',
    qualities: ['auto', 'low', 'medium', 'high'],
    formats: ['png', 'jpeg', 'webp'],
    moderation: true,
    compression: true,
    mask: true,
    refImages: 'url',
    maxRefImages: 6,
    maxN: 10,
  },
  {
    id: 'image-spe',
    name: 'Image SPE(web-image2)',
    group: 'image-spe',
    channel: 'images',
    defaultModel: 'gpt-image-2',
    models: IMAGE2_MODELS,
    sizeMode: 'pixels',
    qualities: ['auto', 'low', 'medium', 'high'],
    formats: ['png', 'jpeg', 'webp'],
    moderation: true,
    compression: true,
    mask: true,
    refImages: 'multipart',
    maxRefImages: 6,
    maxN: 10,
  },
  {
    id: 'leo-image2.5',
    name: 'Leo Image2.5',
    group: 'leo-image2.5',
    channel: 'images',
    defaultModel: 'gpt-image-2.5-flare',
    models: LEO_MODELS,
    sizeMode: 'pixels',
    qualities: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
    formats: ['jpeg'],
    moderation: false,
    compression: true,
    mask: false,
    refImages: 'multipart',
    maxRefImages: 6,
    maxN: 4,
    note: '只输出 JPG,只能按 Leo 规定的尺寸出图,最多 6 张参考图。',
  },
  {
    id: 'midjourney',
    name: 'Midjourney',
    group: 'Midjourney',
    channel: 'midjourney',
    defaultModel: 'Midjourney v8.2',
    models: MJ_MODELS,
    sizeMode: 'ratio',
    qualities: [],
    formats: [],
    moderation: false,
    compression: false,
    mask: false,
    refImages: 'none',
    maxRefImages: 0,
    maxN: 4,
    fixedN: 4,
    note: '异步任务,一次固定返回 4 张图;画幅用比例表示(如 3:4)。',
  },
]

export const MULTIMODAL_MODELS: MultimodalModelPreset[] = MULTIMODAL_FAMILIES.flatMap((family) =>
  family.models.map((model) => ({
    id: model,
    name: model,
    model,
    channel: family.channel,
    family: family.id,
  })),
)

export const MULTIMODAL_DEFAULT_PROFILE_ID = `${MULTIMODAL_PROFILE_PREFIX}${MULTIMODAL_FAMILIES[0].id}`

export function createMultimodalProfiles(timeout: number): ApiProfile[] {
  return MULTIMODAL_FAMILIES.map((family) => ({
    id: `${MULTIMODAL_PROFILE_PREFIX}${family.id}`,
    name: family.name,
    provider: family.channel === 'chat'
      ? MULTIMODAL_CHAT_PROVIDER_ID
      : family.channel === 'midjourney'
        ? MULTIMODAL_MJ_PROVIDER_ID
        : 'openai',
    baseUrl: MULTIMODAL_BASE_URL,
    apiKey: '',
    model: family.defaultModel,
    timeout,
    apiMode: 'images',
    codexCli: false,
    apiProxy: false,
    responseFormatB64Json: false,
    streamImages: false,
    streamPartialImages: 1,
  }))
}

// 判断是否为未填 Key 的出厂 multimodal 配置,用于导入配置时的"全新未动过"判定
export function isDefaultMultimodalProfile(profile: ApiProfile): boolean {
  const family = MULTIMODAL_FAMILIES.find((item) => `${MULTIMODAL_PROFILE_PREFIX}${item.id}` === profile.id)
  if (!family) return false
  const expectedProvider = family.channel === 'chat'
    ? MULTIMODAL_CHAT_PROVIDER_ID
    : family.channel === 'midjourney'
      ? MULTIMODAL_MJ_PROVIDER_ID
      : 'openai'
  return profile.provider === expectedProvider &&
    profile.baseUrl === MULTIMODAL_BASE_URL &&
    profile.apiKey === '' &&
    profile.model === family.defaultModel
}

// 当前配置对应的内置家族;非 VibeLearning 中转配置返回 null
export function getMultimodalFamily(profile: ApiProfile): MultimodalFamilyPreset | null {
  const byId = MULTIMODAL_FAMILIES.find((family) => `${MULTIMODAL_PROFILE_PREFIX}${family.id}` === profile.id)
  if (byId) return byId
  if (profile.provider === MULTIMODAL_CHAT_PROVIDER_ID) {
    return MULTIMODAL_FAMILIES.find((family) => family.id === 'banana') ?? null
  }
  if (profile.provider === MULTIMODAL_MJ_PROVIDER_ID) {
    return MULTIMODAL_FAMILIES.find((family) => family.id === 'midjourney') ?? null
  }
  if (profile.provider !== 'openai' || !profile.baseUrl.includes('vibelearning.top')) return null

  if (profile.model.startsWith('gemini-')) return MULTIMODAL_FAMILIES.find((family) => family.id === 'banana') ?? null
  if (profile.model.startsWith('Midjourney') || profile.model === 'midjourney') {
    return MULTIMODAL_FAMILIES.find((family) => family.id === 'midjourney') ?? null
  }
  if (profile.model.endsWith('-ad1')) return MULTIMODAL_FAMILIES.find((family) => family.id === 'adobe-2526') ?? null
  if (profile.model.endsWith('-t')) return MULTIMODAL_FAMILIES.find((family) => family.id === 'oai-image-volume') ?? null
  return MULTIMODAL_FAMILIES.find((family) => family.id === 'image2-plus') ?? null
}

export function getMultimodalModelSuggestions(profile: ApiProfile): string[] {
  const family = getMultimodalFamily(profile)
  return family ? family.models : MULTIMODAL_MODELS.map((preset) => preset.model)
}
