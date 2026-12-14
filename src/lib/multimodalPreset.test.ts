import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PARAMS } from '../types'
import { callImageApi } from './api'
import { ensureMultimodalProfiles, normalizeSettings } from './apiProfiles'
import { normalizeParamsForSettings } from './paramCompatibility'
import { snapToAdobeSize } from './size'
import {
  createMultimodalProfiles,
  getMultimodalFamily,
  isDefaultMultimodalProfile,
  MULTIMODAL_BASE_URL,
  MULTIMODAL_CATALOG_VERSION,
  MULTIMODAL_CHAT_PROVIDER,
  MULTIMODAL_DEFAULT_PROFILE_ID,
  MULTIMODAL_FAMILIES,
  MULTIMODAL_MJ_PROVIDER,
} from './multimodalPreset'

const createSettings = (familyId: string) => {
  const profiles = createMultimodalProfiles(600).map((profile) => ({ ...profile, apiKey: 'test-key' }))
  const activeProfileId = `multimodal-${familyId}`
  return normalizeSettings({
    customProviders: [MULTIMODAL_CHAT_PROVIDER, MULTIMODAL_MJ_PROVIDER],
    profiles,
    activeProfileId,
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Multimodal Pro 预设', () => {
  it('为每个中转站家族内置一条配置,Key 留空待填', () => {
    const profiles = createMultimodalProfiles(600)

    expect(profiles).toHaveLength(MULTIMODAL_FAMILIES.length)
    expect(new Set(profiles.map((profile) => profile.id)).size).toBe(MULTIMODAL_FAMILIES.length)
    expect(profiles.every((profile) => profile.baseUrl === MULTIMODAL_BASE_URL && profile.apiKey === '')).toBe(true)
    expect(profiles.every((profile) => profile.model === MULTIMODAL_FAMILIES.find((family) => `multimodal-${family.id}` === profile.id)?.defaultModel)).toBe(true)
  })

  it('Midjourney 配置使用异步任务服务商', () => {
    const profile = createMultimodalProfiles(600).find((item) => item.id === 'multimodal-midjourney')
    expect(profile?.provider).toBe(MULTIMODAL_MJ_PROVIDER.id)
    expect(profile?.model).toBe('Midjourney v8.2')
  })

  it('走标准 OpenAI images 接口并带上尺寸与质量', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ b64_json: 'aW1hZ2U=' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))

    const result = await callImageApi({
      settings: createSettings('image2-plus'),
      prompt: 'a red apple',
      params: { ...DEFAULT_PARAMS, size: '2048x2048', quality: 'high' },
      inputImageDataUrls: [],
    })

    expect(fetchMock.mock.calls[0][0]).toBe(`${MULTIMODAL_BASE_URL}/images/generations`)
    const submit = fetchMock.mock.calls[0][1] as RequestInit
    expect(JSON.parse(String(submit.body))).toMatchObject({
      model: 'gpt-image-2',
      size: '2048x2048',
      quality: 'high',
    })
    expect(result.images).toEqual(['data:image/png;base64,aW1hZ2U='])
  })

  it('isDefaultMultimodalProfile 只认未填 Key 的出厂配置', () => {
    const [first, ...rest] = createMultimodalProfiles(600)

    expect(isDefaultMultimodalProfile(first)).toBe(true)
    expect(isDefaultMultimodalProfile({ ...first, apiKey: 'sk-xxx' })).toBe(false)
    expect(isDefaultMultimodalProfile({ ...first, baseUrl: 'https://api.openai.com/v1' })).toBe(false)
    expect(isDefaultMultimodalProfile({ ...first, id: 'other-profile' })).toBe(false)
    expect(rest.every((profile) => isDefaultMultimodalProfile(profile))).toBe(true)
  })
})

describe('ensureMultimodalProfiles', () => {
  it('Pro 构建首次运行时为旧数据机器补齐内置配置,不动原有配置', () => {
    const legacy = [{ ...createMultimodalProfiles(600)[0], id: 'legacy-profile', name: '旧配置', apiKey: 'sk-kept' }]
    const merged = ensureMultimodalProfiles(legacy, { enabled: true, version: 0 })

    expect(merged).toHaveLength(1 + MULTIMODAL_FAMILIES.length)
    expect(merged[0].apiKey).toBe('sk-kept')
    expect(merged.slice(1).every((profile) => profile.apiKey === '')).toBe(true)
  })

  it('已注入到当前目录版本或未开启 Pro 构建时不做任何改动', () => {
    const profiles = createMultimodalProfiles(600)

    expect(ensureMultimodalProfiles(profiles, { enabled: true, version: MULTIMODAL_CATALOG_VERSION })).toBe(profiles)
    expect(ensureMultimodalProfiles(profiles, { enabled: false, version: 0 })).toBe(profiles)
  })

  it('升级目录时清掉未填 Key 的旧版出厂配置,保留用户填过 Key 的', () => {
    const oldFactory = { ...createMultimodalProfiles(600)[0], id: 'multimodal-grok-imagine-image', model: 'grok-imagine-image' }
    const oldKeyed = { ...oldFactory, id: 'multimodal-gpt-image-2.5-flare', apiKey: 'sk-kept' }
    const merged = ensureMultimodalProfiles([oldFactory, oldKeyed], { enabled: true, version: 2 })

    expect(merged.some((profile) => profile.id === 'multimodal-grok-imagine-image')).toBe(false)
    expect(merged.some((profile) => profile.id === 'multimodal-gpt-image-2.5-flare' && profile.apiKey === 'sk-kept')).toBe(true)
    expect(merged).toHaveLength(1 + MULTIMODAL_FAMILIES.length)
  })

  it('升级目录时把旧模型配置的 Key 迁到归属唯一的家族', () => {
    const oldAdobe = {
      ...createMultimodalProfiles(600)[0],
      id: 'multimodal-gpt-image-2.6-flare-ad1',
      model: 'gpt-image-2.6-flare-ad1',
      apiKey: 'sk-migrated',
    }
    const merged = ensureMultimodalProfiles([oldAdobe], { enabled: true, version: 2 })
    const family = merged.find((profile) => profile.id === 'multimodal-adobe-2526')

    expect(family?.apiKey).toBe('sk-migrated')
    expect(merged.some((profile) => profile.id === 'multimodal-gpt-image-2.6-flare-ad1')).toBe(false)
  })

  it('多分组共用的模型不迁移 Key,避免迁到错误分组', () => {
    const oldImage2 = {
      ...createMultimodalProfiles(600)[0],
      id: 'multimodal-gpt-image-2.5-flare',
      model: 'gpt-image-2.5-flare',
      apiKey: 'sk-ambiguous',
    }
    const merged = ensureMultimodalProfiles([oldImage2], { enabled: true, version: 2 })

    expect(merged.find((profile) => profile.id === 'multimodal-image2-plus')?.apiKey).toBe('')
    expect(merged.some((profile) => profile.id === 'multimodal-gpt-image-2.5-flare' && profile.apiKey === 'sk-ambiguous')).toBe(true)
  })

  it('已存在的同 id 配置不重复添加', () => {
    const partial = createMultimodalProfiles(600).slice(0, 2)
    const merged = ensureMultimodalProfiles(partial, { enabled: true, version: 0 })

    expect(merged).toHaveLength(MULTIMODAL_FAMILIES.length)
    expect(new Set(merged.map((profile) => profile.id)).size).toBe(MULTIMODAL_FAMILIES.length)
  })
})

describe('聊天式生图(banana 通道)', () => {
  it('banana 配置走原生 generateContent,并带 aspectRatio 与 imageSize', async () => {
    const bananaProfile = createMultimodalProfiles(600).find((profile) => profile.id === 'multimodal-banana')
    if (!bananaProfile) throw new Error('banana preset missing')

    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        candidates: [{ content: { parts: [
          { text: '好的,这是图' },
          { inlineData: { mimeType: 'image/png', data: 'aW1hZ2U=' } },
        ] } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))

    const result = await callImageApi({
      settings: createSettings('banana'),
      prompt: '画一只熊猫',
      params: { ...DEFAULT_PARAMS, size: '1024x1536' },
      inputImageDataUrls: [],
    })

    expect(fetchMock.mock.calls[0][0]).toBe('https://multimodal.vibelearning.top/v1beta/models/gemini-3.1-flash-image-preview:generateContent')
    const submit = fetchMock.mock.calls[0][1] as RequestInit
    expect(JSON.parse(String(submit.body))).toMatchObject({
      contents: [{ role: 'user', parts: [{ text: '画一只熊猫' }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '2:3', imageSize: '1K' } },
    })
    expect(result.images).toEqual(['data:image/png;base64,aW1hZ2U='])
  })

  it('size 为 auto 时不传 imageConfig,参考图转 inline_data part', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ inline_data: { mime_type: 'image/jpeg', data: 'aW1hZ2U=' } }] } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))

    const result = await callImageApi({
      settings: createSettings('banana'),
      prompt: '画一只熊猫',
      params: { ...DEFAULT_PARAMS, size: 'auto' },
      inputImageDataUrls: ['data:image/png;base64,aW1hZ2U='],
    })

    const submit = fetchMock.mock.calls[0][1] as RequestInit
    expect(JSON.parse(String(submit.body))).toMatchObject({
      contents: [{ role: 'user', parts: [
        { text: '画一只熊猫' },
        { inline_data: { mime_type: 'image/png', data: 'aW1hZ2U=' } },
      ] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    })
    expect(JSON.parse(String(submit.body)).generationConfig.imageConfig).toBeUndefined()
    expect(result.images).toEqual(['data:image/jpeg;base64,aW1hZ2U='])
  })
})

describe('家族参数兼容', () => {
  it('Adobe 家族把任意尺寸吸附到固定尺寸表', () => {
    expect(snapToAdobeSize('1024x1024')).toBe('1024x1024')
    expect(snapToAdobeSize('3200x2400')).toBe('3264x2448')
    expect(snapToAdobeSize('1920x1080')).toBe('2560x1440')
  })

  it('Midjourney 画幅转成比例字符串并固定 4 张', () => {
    const settings = createSettings('midjourney')
    const params = normalizeParamsForSettings({ ...DEFAULT_PARAMS, size: '1024x1024', n: 1 }, settings)

    expect(params.size).toBe('1:1')
    expect(params.n).toBe(4)
  })

  it('从比例画幅切到图片接口家族时转回像素尺寸', () => {
    const settings = createSettings('openai-image-stable')
    const params = normalizeParamsForSettings({ ...DEFAULT_PARAMS, size: '1:1' }, settings)

    expect(params.size).toBe('1024x1024')
  })

  it('不支持质量的家族回落到 auto', () => {
    const settings = createSettings('banana')
    const params = normalizeParamsForSettings({ ...DEFAULT_PARAMS, quality: 'high' }, settings)

    expect(params.quality).toBe('auto')
  })

  it('能按模型名识别家族', () => {
    const adobe = createMultimodalProfiles(600).find((profile) => profile.id === 'multimodal-image2-plus')
    if (!adobe) throw new Error('image2-plus preset missing')
    expect(getMultimodalFamily({ ...adobe, id: 'custom', model: 'gpt-image-2.6-flare-ad1' })?.id).toBe('adobe-2526')
    expect(getMultimodalFamily({ ...adobe, id: 'custom', model: 'gpt-image-2-t' })?.id).toBe('oai-image-volume')
    expect(getMultimodalFamily({ ...adobe, id: 'custom', baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-2' })).toBeNull()
  })
})
